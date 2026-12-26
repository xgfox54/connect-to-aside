#!/usr/bin/env node
import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { AdminServer, adminToken } from "./admin/server.js";
import { AsideAdapter } from "./adapters/aside/adapter.js";
import { appDataDir, dataPath } from "./core/appdata.js";
import { ConfigStore, PRESETS } from "./core/config.js";
import { Core, VERSION } from "./core/core.js";
import { migrateLegacyData } from "./core/migrate.js";
import { readJson, writeJsonAtomic } from "./core/store.js";
import { buildMcpServer } from "./mcp/tools.js";
import { LocalApprovalOAuth } from "./security/oauth.js";
import { HttpBridge } from "./transports/http.js";
import { publishUpstream, relaySettings, waitForRelay } from "./transports/relay.js";
import { findCloudflared, QuickTunnel } from "./transports/tunnel.js";
import { readUpdateState, runUpdate, setAutoUpdate } from "./update/autoUpdate.js";
import { acquireCoreLease } from "./core/processLease.js";
import { bridgeLog, errorDetail } from "./core/bridgeLog.js";

const argv = process.argv.slice(2);
const flag = (name: string): string | undefined => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
};
const has = (name: string): boolean => argv.includes(name);
function permissionFlag<T extends string>(name: string, values: readonly T[]): T | undefined {
  if (!has(name)) return undefined;
  const value = flag(name);
  const accepted = values.find((candidate) => candidate === value);
  if (accepted === undefined) throw new Error(`INVALID_ARGUMENT: ${name} must be one of ${values.join(", ")}`);
  return accepted;
}
const log = (msg: string): void => {
  process.stderr.write(msg + "\n");
};

interface Runtime {
  pid: number;
  mode: string;
  mcpUrl: string;
  port: number;
  adminPort: number;
  startedAt: string;
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch { // iron-laws: ignore[IL-301] signal 0 throws when the process does not exist; that is the answer
    return false;
  }
}

function openBrowser(url: string): void {
  spawn("cmd.exe", ["/d", "/c", "start", '""', url], { windowsHide: true, detached: true, stdio: "ignore", windowsVerbatimArguments: true }).unref();
}

async function startCore(mode: string): Promise<{ core: Core; oauth: LocalApprovalOAuth; admin: AdminServer; shutdown: (reason?: string) => Promise<void> }> {
  await acquireCoreLease(mode);
  recordProcessEvents(mode);
  const core = new Core();
  const oauth = new LocalApprovalOAuth(dataPath("oauth.json"));
  const admin = new AdminServer(core, oauth, core.config.get().http.adminPort);
  await admin.start();
  let stopping: Promise<void> | null = null;
  const shutdown = (reason = "requested"): Promise<void> => stopping ??= (async () => {
    bridgeLog("shutdown", { mode, reason });
    // A stuck cleanup step must not keep the data-directory lease forever.
    setTimeout(() => process.exit(0), 10_000).unref();
    try {
      await core.runner.cancelAll();
      await core.aside.close();
      await admin.stop();
    } finally {
      process.exit(0);
    }
  })();
  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  bridgeLog("start", { mode, node: process.version });
  return { core, oauth, admin, shutdown };
}

/**
 * Records why the bridge process ends. Under Secure Tunnel, tunnel-client exits together with the bridge, so an
 * unrecorded bridge exit showed up only as "Connection timed out" and then "Session terminated" in ChatGPT.
 */
function recordProcessEvents(mode: string): void {
  process.on("uncaughtException", (error) => {
    bridgeLog("uncaught_exception", { mode, ...errorDetail(error) });
    log(`오류: 처리되지 않은 예외로 브리지를 종료합니다 (${error.message})`);
    process.exit(1);
  });
  // By default Node ends the process on an unhandled promise rejection. One failed background promise should not
  // end every ChatGPT session on this bridge, so it is recorded and the bridge keeps serving.
  process.on("unhandledRejection", (reason) => {
    bridgeLog("unhandled_rejection", { mode, ...errorDetail(reason) });
  });
  process.on("exit", (code) => bridgeLog("exit", { mode, code }));
}

async function serve(): Promise<void> {
  const tunnelMode = flag("--tunnel") ?? "quick";
  const { core, oauth, admin } = await startCore("serve");
  const port = core.config.get().http.port;
  const http = new HttpBridge(core, oauth, port);
  await http.start();
  core.connection = { mode: "http-loopback", publicUrl: null, tunnel: "none" };
  const startedAt = new Date().toISOString();
  const writeRuntime = () => writeJsonAtomic(dataPath("runtime.json"), { pid: process.pid, mode: core.connection.mode, mcpUrl: http.mcpUrl, port, adminPort: admin.port, startedAt } satisfies Runtime);
  let tunnel: QuickTunnel | null = null;
  let failures = 0;
  const openTunnel = async (): Promise<void> => {
    const next = new QuickTunnel();
    const url = await next.start(port);
    tunnel = next;
    failures = 0;
    const tunnelHost = new URL(url).host;
    http.tunnelHost = tunnelHost;
    const relay = relaySettings(core.config.get());
    if (relay) {
      http.setPublicUrl(new URL(relay.url), [tunnelHost]);
      await publishUpstream(relay, url);
      core.connection = { mode: "https-oauth-relay", publicUrl: relay.url, tunnel: "cloudflared quick tunnel via fixed relay" };
      void waitForRelay(relay, tunnelHost).then((ok) => {
        if (!ok) log("[relay] 고정 주소가 아직 새 터널에 닿지 않습니다. 잠시 뒤 다시 확인하세요.");
      });
    } else {
      http.setPublicUrl(new URL(url));
      core.connection = { mode: "https-oauth", publicUrl: url, tunnel: "cloudflared quick tunnel" };
    }
    writeRuntime();
    next.onDown = () => {
      core.connection = { mode: "https-oauth", publicUrl: null, tunnel: "reconnecting" };
      log("[tunnel] cloudflared 연결이 끊겨 다시 여는 중입니다...");
      scheduleReopen();
    };
  };
  const scheduleReopen = () => {
    const delay = Math.min(60_000, 3000 * 2 ** failures);
    setTimeout(() => {
      openTunnel()
        .then(() =>
          console.log(
            relaySettings(core.config.get())
              ? `[tunnel] 다시 연결되었습니다. 고정 주소는 그대로입니다: ${http.mcpUrl}`
              : `[tunnel] 다시 연결되었습니다. 주소가 바뀌었으니 ChatGPT 앱의 URL을 새 주소로 바꾸세요: ${http.mcpUrl}`,
          ),
        )
        .catch((err: Error) => {
          failures++;
          log(`[tunnel] 다시 열기 실패 (${err.message}); ${Math.min(60, 3 * 2 ** failures)}초 뒤 재시도`);
          scheduleReopen();
        });
    }, delay);
  };
  if (tunnelMode === "quick") {
    await openTunnel();
    process.on("exit", () => tunnel?.stop());
  }
  writeRuntime();
  const launch = admin.launchUrl();
  console.log("");
  console.log(`Connect to Aside ${VERSION} 실행 중 (웹 ChatGPT 직접 실행 모드)`);
  console.log(`  ChatGPT 커넥터 URL : ${http.mcpUrl}`);
  console.log(`  관리창            : ${has("--no-open") ? "시작 메뉴 'Connect to Aside 관리창' 또는 connect-to-aside admin" : "브라우저에서 자동으로 열립니다 (다시 열기: 시작 메뉴 'Connect to Aside 관리창')"}`);
  console.log("  이 창을 닫으면 ChatGPT 연결이 끊깁니다.");
  if (tunnelMode === "quick" && core.connection.mode === "https-oauth-relay") console.log("  고정 주소 사용 중: 다시 시작해도 ChatGPT 앱 설정을 바꿀 필요가 없습니다.");
  else if (tunnelMode === "quick") console.log("  주의: Quick Tunnel 주소는 다시 시작할 때마다 바뀝니다. 바뀌면 ChatGPT 앱의 URL을 새 주소로 다시 등록하세요.");
  console.log("  종료: 이 창에서 Ctrl+C");
  if (!has("--no-open")) openBrowser(launch);
}

async function stdio(): Promise<void> {
  const { core, admin, shutdown } = await startCore("stdio");
  core.connection = { mode: "stdio", publicUrl: null, tunnel: "Secure MCP Tunnel (tunnel-client)" };
  writeJsonAtomic(dataPath("runtime.json"), { pid: process.pid, mode: "stdio", mcpUrl: "secure-mcp-tunnel", port: 0, adminPort: admin.port, startedAt: new Date().toISOString() } satisfies Runtime);
  const server = buildMcpServer(core);
  await server.connect(new StdioServerTransport());
  // tunnel-client owns this pipe. When it exits, stop so the next tunnel can take the lease.
  process.stdin.once("end", () => void shutdown("stdin_end"));
  process.stdin.once("close", () => void shutdown("stdin_close"));
  // A broken pipe to tunnel-client must end the bridge cleanly and leave a record.
  process.stdout.on("error", (error) => {
    bridgeLog("stdout_error", { ...errorDetail(error) });
    void shutdown("stdout_error");
  });
  log("Connect to Aside stdio 모드 실행 중");
}

function runtime(): Runtime {
  const r = readJson<Runtime | null>(dataPath("runtime.json"), null);
  if (!r || !alive(r.pid)) {
    log("Connect to Aside가 실행 중이 아닙니다. 먼저 'connect-to-aside serve'를 실행하세요.");
    process.exit(3);
  }
  return r;
}

async function adminApi<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const port = readJson<Runtime | null>(dataPath("runtime.json"), null)?.adminPort ?? new ConfigStore().get().http.adminPort;
  const res = await fetch(`http://127.0.0.1:${port}/api/${path}`, { method, headers: { "X-CTA-Admin": adminToken(), ...(body ? { "Content-Type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const json = (await res.json()) as T & { message?: string };
  if (!res.ok) throw new Error(json.message ?? String(res.status));
  return json;
}

function projectCmd(sub: string | undefined): void {
  const cfg = new ConfigStore();
  if (sub === "add") {
    const root = argv[2];
    if (!root) throw new Error("사용법: connect-to-aside project add <폴더> [--name 이름] [--preset full-access]");
    const preset = permissionFlag("--preset", Object.keys(PRESETS));
    const p = cfg.addProject(root, flag("--name"), preset ?? "full-access");
    console.log(JSON.stringify(p, null, 2));
  } else if (sub === "remove") {
    const id = argv[2] ?? "";
    cfg.project(id);
    cfg.update((c) => {
      c.projects = c.projects.filter((p) => p.id !== id);
    });
    console.log(`removed ${id} (폴더와 파일은 그대로입니다)`);
  } else if (sub === "set") {
    const id = argv[2] ?? "";
    const preset = permissionFlag("--preset", Object.keys(PRESETS));
    const files = permissionFlag("--files", ["off", "read", "write"] as const);
    const commands = permissionFlag("--commands", ["off", "approve", "full"] as const);
    const sens = permissionFlag("--sensitive", ["allow", "block"] as const);
    cfg.project(id);
    cfg.update((c) => {
      const p = c.projects.find((x) => x.id === id);
      if (!p) return;
      if (preset && PRESETS[preset]) p.permissions = { ...PRESETS[preset] };
      if (files) p.permissions.files = files;
      if (commands) {
        p.permissions.commands = commands;
        p.permissions.commandsFullUntil = null;
      }
      if (sens) p.permissions.allowSensitiveFiles = sens === "allow";
    });
    console.log(JSON.stringify(cfg.project(id), null, 2));
  } else {
    console.log(JSON.stringify(cfg.get().projects, null, 2));
  }
}

async function browserCmd(sub: string | undefined): Promise<void> {
  const cfg = new ConfigStore();
  if (sub === "accept-schema") {
    const adapter = new AsideAdapter(() => cfg.get());
    await adapter.repl("connect-to-aside: schema check", "console.log('ok')").catch(() => undefined);
    await adapter.close();
    const hash = adapter.state.replSchemaHash;
    if (!hash) throw new Error(`Aside repl 도구를 찾지 못했습니다: ${adapter.state.detail}`);
    cfg.update((c) => {
      c.browser.acceptedReplSchemaHash = hash;
    });
    console.log(`accepted repl schema ${hash}`);
    return;
  }
  if (sub === "set") {
    const access = permissionFlag("--access", ["off", "observe", "control", "full"] as const);
    cfg.update((c) => {
      if (access) c.browser.access = access;
      const origins = flag("--origins");
      if (origins) c.browser.allowedOrigins = origins.split(",").map((s) => s.trim()).filter(Boolean);
      const ports = flag("--loopback-ports");
      if (ports !== undefined) c.browser.allowedLoopbackPorts = ports.split(",").map(Number).filter((n) => n > 0);
      const account = flag("--account");
      if (account) {
        if (account !== "default" && !/^u\d{1,3}(:[A-Za-z0-9._-]{1,128})?$/.test(account)) throw new Error("--account must be default, u0 or u0:<profile-id>");
        c.browser.account = account === "default" ? null : account;
      }
      const profile = flag("--profile");
      if (profile) {
        if (profile !== "default" && !/^[A-Za-z0-9._-]{1,128}$/.test(profile)) throw new Error("--profile must be default or a browser profile id");
        c.browser.profileId = profile === "default" ? null : profile;
      }
    });
  }
  console.log(JSON.stringify(cfg.get().browser, null, 2));
}

function relayCmd(sub: string | undefined): void {
  const cfg = new ConfigStore();
  if (sub === "set") {
    const url = new URL(argv[2] ?? "");
    if (url.protocol !== "https:") throw new Error("relay URL must be https");
    cfg.update((c) => {
      c.relay.url = url.origin;
    });
  } else if (sub === "off") {
    cfg.update((c) => {
      c.relay.url = null;
    });
  }
  // iron-laws: ignore[AI-112] prints whether the relay secret file exists (true/false), never the secret
  console.log(JSON.stringify({ relay: cfg.get().relay, secretPresent: existsSync(dataPath("relay-secret")) }, null, 2));
}

function doctor(): void {
  const cfg = new ConfigStore().get();
  const location = new AsideAdapter(() => cfg).locateCli();
  const aside = location.path;
  const asideVersion = existsSync(aside) ? spawnSync(aside, ["--version"], { encoding: "utf8" }).stdout.trim() : null;
  const lock = readJson<{ pid: number } | null>(dataPath("core.lock"), null);
  console.log(
    JSON.stringify(
      {
        version: VERSION,
        node: process.version,
        dataDir: appDataDir(),
        asideCli: { path: aside, resolvedVia: location.via, found: existsSync(aside), version: asideVersion },
        cloudflared: findCloudflared(),
        running: lock ? alive(lock.pid) : false,
        ports: cfg.http,
        projects: cfg.projects.map((p) => ({ id: p.id, root: p.root, rootExists: existsSync(p.root), permissions: p.permissions })),
        browser: cfg.browser,
      },
      null,
      2,
    ),
  );
}

const USAGE = `Connect to Aside ${VERSION}
  serve [--tunnel quick|none] [--no-open]   ChatGPT용 OAuth HTTPS 연결 시작 (기본: cloudflared Quick Tunnel)
  stdio                                     Secure MCP Tunnel(tunnel-client)용 stdio MCP 서버
  admin                                     로컬 관리창 열기
  project list | add <폴더> [--name n] [--preset ${Object.keys(PRESETS).join("|")}]
  project set <id> [--preset p] [--files off|read|write] [--commands off|approve|full] [--sensitive allow|block]
  project remove <id>
  browser [set --access off|observe|control|full --origins * --loopback-ports 5173,3000 --account u0|default --profile <id>|default] | accept-schema
  relay [set <https://고정주소> | off]      재시작해도 바뀌지 않는 ChatGPT 주소 (Cloudflare Worker 중계)
  approvals list | approve <id> | deny <id>
  oauth list | approve <id> | deny <id>
  update status | on | off | check | install   자동 업데이트 설정과 GitLab·GitHub 최신 버전 확인·설치
  status | doctor`;

async function main(): Promise<void> {
  migrateLegacyData();
  const [cmd, sub] = argv;
  switch (cmd) {
    case "serve":
      return serve();
    case "stdio":
      return stdio();
    case "project":
      return projectCmd(sub);
    case "browser":
      return browserCmd(sub);
    case "relay":
      return relayCmd(sub);
    case "admin": {
      runtime();
      const { url } = await adminApi<{ url: string }>("launch-url", "POST", {});
      if (has("--print")) console.log(url);
      else openBrowser(url);
      return;
    }
    case "approvals": {
      if (sub === "approve" || sub === "deny") console.log(JSON.stringify(await adminApi(`approvals/${argv[2]}`, "POST", { decision: sub === "approve" ? "approved" : "denied" }), null, 2));
      else console.log(JSON.stringify((await adminApi<{ approvals: unknown[] }>("state")).approvals, null, 2));
      return;
    }
    case "oauth": {
      if (sub === "approve" || sub === "deny") console.log(JSON.stringify(await adminApi(`oauth/${argv[2]}`, "POST", { decision: sub }), null, 2));
      else console.log(JSON.stringify((await adminApi<{ oauth: unknown[] }>("state")).oauth, null, 2));
      return;
    }
    case "status": {
      const r = runtime();
      const s = await adminApi<{ status: unknown }>("state");
      console.log(JSON.stringify({ runtime: r, status: s.status }, null, 2));
      return;
    }
    case "doctor":
      return doctor();
    case "update": {
      if (sub === "check" || sub === "install") console.log(JSON.stringify(await runUpdate({ mode: sub })));
      else if (sub === "on" || sub === "off") console.log(JSON.stringify(setAutoUpdate(sub === "on")));
      else console.log(JSON.stringify({ currentVersion: VERSION, ...readUpdateState() }));
      return;
    }
    default:
      console.log(USAGE);
  }
}

main().catch((err: Error) => {
  if (argv[0] === "stdio" || argv[0] === "serve") bridgeLog("start_failed", { mode: argv[0], ...errorDetail(err) });
  log(`오류: ${err.message}`);
  process.exit(1);
});

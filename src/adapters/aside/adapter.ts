import { VERSION } from "../../core/version.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";
import type { BridgeConfig } from "../../core/config.js";
import { BridgeError, Mutex, newId, nowIso, sha256, stableStringify } from "../../core/util.js";
import { resolveAsideCli, type AsideCliLocation, type CliFs } from "./cliPath.js";
import { checkReplSchema, MIN_SENT_LENGTH } from "./compat.js";
import { bounded, BrowserFailure, counters, parseJson, parseResponse, transportFailure, type BrowserDiagnostic, type CallCounters, type CallOptions } from "./diagnostics.js";

const REPL_TOOL = "repl";
// The repl input schema of Aside CLI 2.26.1218.1125 (same as 2.26.1213.1715 and 2.26.1215.1717), the version this
// release was tested with. Older and newer CLIs are accepted when checkReplSchema finds the same two string fields,
// no new required field and no constraint the bridge's calls could fail.
export const VERIFIED_REPL_SCHEMA_HASH = sha256(stableStringify({
  type: "object",
  properties: {
    code: { type: "string", minLength: 1, description: "JS to run in Aside Browser." },
    profile_id: {
      description: "Profile ID from browser_profiles (omit to keep current). Switching resets REPL variables and tabs.",
      type: "string", minLength: 1,
    },
    agent: { description: "Your app name (e.g. claude-code, codex, opencode).", type: "string" },
    title: { description: "Short task title (e.g. 'Settings QA').", type: "string" },
    session_title: { type: "string" },
  },
  required: ["code"], $schema: "http://json-schema.org/draft-07/schema#",
}));
// Runtime state and counters are mutable observations, never a live health guarantee.
export interface BrowserRuntimeState {
  state: "not_started" | "ready" | "degraded" | "blocked";
  detail: string;
  cliPath: string;
  /** How cliPath was found: configured, through the CLI\current junction, the junction itself, the newest version folder, or missing. */
  cliResolvedVia: AsideCliLocation["via"];
  profile: { account: string | null; profileId: string | null };
  serverVersion: string | null;
  toolsAdvertised: string[];
  replSchemaHash: string | null;
  /** verified: the schema this release was tested with; compatible: only optional fields were added; accepted: accept-schema override. */
  replCompatibility: "verified" | "compatible" | "accepted" | null;
  replOptionalFields: string[];
  checkedAt: string | null;
  backend: "aside_repl";
  lastSuccessAt: string | null;
  lastFailureAt: string | null;
  lastError: BrowserDiagnostic | null;
  replStats: CallCounters & { startedAt: string; diagnostic: CallCounters };
}
export interface ReplResult { texts: string[]; images: { data: string; mimeType: string }[] }
export interface AsideConnectionFactory {
  readonly fs?: CliFs;
  readonly create: (cli: string, args: string[]) => { client: Client; transport: Transport };
}
const connectionFactory: AsideConnectionFactory = {
  create: (cli, args) => ({
    client: new Client({ name: "connect-to-aside", version: VERSION }),
    transport: new StdioClientTransport({ command: cli, args, stderr: "pipe" }),
  }),
};

/** Arguments for `aside mcp`; the profile is chosen once per connection so the REPL keeps its tabs and variables. */
export function asideMcpArgs(browser: Pick<BridgeConfig["browser"], "account" | "profileId">): string[] {
  return ["mcp", "--host", "local", ...(browser.account ? ["--account", browser.account] : []), ...(browser.profileId ? ["--profile", browser.profileId] : [])];
}
export class AsideAdapter {
  private client: Client | null = null;
  private clientArgs = "";
  private clientPath = "";
  private generation = 0;
  private lifecycle = 0;
  private readonly requests = new Mutex();
  private connecting: Promise<Client> | null = null;
  readonly callCounts: Record<string, number> = {};
  readonly snapshots = new Map<string, { snapshotId: string; url: string; epoch: number | null; generation: number; at: string }>();
  state: BrowserRuntimeState;
  constructor(private readonly cfg: () => BridgeConfig, private readonly factory: AsideConnectionFactory = connectionFactory) {
    const location = this.locateCli();
    this.state = { state: "not_started", detail: "not connected yet", cliPath: location.path, cliResolvedVia: location.via, profile: this.profile(), serverVersion: null, toolsAdvertised: [],
      replSchemaHash: null, replCompatibility: null, replOptionalFields: [], checkedAt: null,
      backend: "aside_repl", lastSuccessAt: null, lastFailureAt: null, lastError: null, replStats: { startedAt: nowIso(), ...counters(), diagnostic: counters() } };
  }
  locateCli(): AsideCliLocation { return resolveAsideCli(this.cfg().browser.asideCli, process.env.LOCALAPPDATA, { fs: this.factory.fs }); }
  cliPath(): string { return this.locateCli().path; }
  installation() {
    const location = this.locateCli();
    const version = /[\\/]versions[\\/]win-(?:x64|arm64)[\\/](\d+(?:\.\d+)+)[\\/]aside\.exe$/i.exec(location.path)?.[1] ?? null;
    return { ...location, version, updatePending: this.client !== null && this.clientPath !== location.path, host: "local" as const };
  }
  private profile(): BrowserRuntimeState["profile"] { const b = this.cfg().browser; return { account: b.account ?? null, profileId: b.profileId ?? null }; }
  private failure(error: BrowserFailure): void {
    this.state.lastFailureAt = error.diagnostic.at;
    this.state.lastError = error.diagnostic;
    if (error.diagnostic.category === "task" || error.diagnostic.category === "permission") return;
    this.state.state = ["cli_missing", "schema"].includes(error.diagnostic.category) ? "blocked" : "degraded";
    this.state.detail = error.message;
  }
  private async connect(timeoutMs: number, lifecycle: number): Promise<Client> {
    const location = this.locateCli();
    const cli = location.path;
    Object.assign(this.state, { cliPath: cli, cliResolvedVia: location.via, profile: this.profile() });
    this.state.checkedAt = nowIso();
    if (location.via === "missing") throw new BrowserFailure("BROWSER_UNAVAILABLE", "cli_missing", "Aside CLI is unavailable; check the configured installation.");
    const args = asideMcpArgs(this.cfg().browser);
    const { client, transport } = this.factory.create(cli, args);
    let closed = false;
    client.onclose = () => {
      closed = true;
      if (this.client !== client) return;
      this.client = null;
      this.snapshots.clear();
      this.failure(new BrowserFailure("BROWSER_CALL_FAILED", "connection_closed", "Aside MCP connection closed; the next request reconnects."));
    };
    try {
      await bounded(client.connect(transport, { timeout: timeoutMs }), timeoutMs);
      this.requireLifecycle(lifecycle);
      const tools = await bounded(client.listTools(undefined, { timeout: timeoutMs }), timeoutMs);
      this.requireLifecycle(lifecycle);
      const repl = tools.tools.find((tool) => tool.name === REPL_TOOL);
      const hash = repl ? sha256(stableStringify(repl.inputSchema)) : null;
      const compatibility = repl ? checkReplSchema(repl.inputSchema, hash, VERIFIED_REPL_SCHEMA_HASH, this.cfg().browser.acceptedReplSchemaHash) : null;
      Object.assign(this.state, { serverVersion: client.getServerVersion()?.version ?? null, toolsAdvertised: tools.tools.map((tool) => tool.name), replSchemaHash: hash,
        replCompatibility: compatibility?.ok ? compatibility.mode : null, replOptionalFields: compatibility?.optionalFields ?? [], checkedAt: nowIso() });
      if (!repl || !compatibility) throw new BrowserFailure("BROWSER_BLOCKED", "schema", "Aside CLI does not offer the repl tool; check the Aside CLI version.");
      if (!compatibility.ok) throw new BrowserFailure("BROWSER_BLOCKED", "schema", `Aside repl schema is not compatible (${compatibility.reason}); update Connect to Aside or check compatibility before accepting it.`);
      if (closed) throw new BrowserFailure("BROWSER_CALL_FAILED", "connection_closed", "Aside MCP closed during connection verification.");
      this.client = client;
      this.clientArgs = JSON.stringify(args);
      this.clientPath = cli;
      this.generation++;
      this.snapshots.clear();
      this.state.state = "ready";
      this.state.detail = "connected to aside mcp (repl only)";
      return client;
    } catch (error) {
      await Promise.allSettled([bounded(client.close(), 1000), bounded(transport.close(), 1000)]);
      throw transportFailure(error, true);
    }
  }
  private async ensure(timeoutMs: number, lifecycle: number): Promise<Client> {
    this.requireLifecycle(lifecycle);
    // Requests are serialized, so replacement only occurs after the previous request has completed.
    if (this.client && (this.clientPath !== this.locateCli().path || this.clientArgs !== JSON.stringify(asideMcpArgs(this.cfg().browser)))) {
      const previous = this.client;
      this.client = null;
      this.snapshots.clear();
      await Promise.allSettled([bounded(previous.close(), 1000)]);
    }
    this.requireLifecycle(lifecycle);
    if (this.client) return this.client;
    if (!this.connecting) {
      const connecting = this.connect(timeoutMs, lifecycle).finally(() => { if (this.connecting === connecting) this.connecting = null; });
      this.connecting = connecting;
    }
    return bounded(this.connecting, timeoutMs);
  }
  private requireLifecycle(lifecycle: number): void {
    if (lifecycle !== this.lifecycle) throw new BrowserFailure("BROWSER_CALL_FAILED", "connection_closed", "Browser connection was closed before this request completed.");
  }
  private async execute<T>(request: { title: string; code: string; options: CallOptions<T> }, parse: (result: ReplResult) => T): Promise<T> {
    const timeoutMs = Math.max(1, Math.min(request.options.timeoutMs ?? 130_000, 130_000));
    const deadline = Date.now() + timeoutMs;
    const args = JSON.stringify(asideMcpArgs(this.cfg().browser));
    const lifecycle = this.lifecycle;
    let expired = false;
    const queued = this.requests.run(async () => {
      this.requireLifecycle(lifecycle);
      if (expired || Date.now() >= deadline) throw new BrowserFailure("BROWSER_CALL_FAILED", "timeout", "Browser request expired before dispatch; no browser action was sent.");
      return this.executeCall({ ...request, options: { ...request.options, timeoutMs: deadline - Date.now() } }, (result) => parse(result), args, lifecycle);
    });
    try { return await bounded(queued, timeoutMs); }
    finally { expired = true; }
  }
  private async executeCall<T>(request: { title: string; code: string; options: CallOptions<T> }, parse: (result: ReplResult) => T, args: string, lifecycle: number): Promise<T> {
    const timeoutMs = Math.max(1, Math.min(request.options.timeoutMs ?? 130_000, 130_000));
    const deadline = Date.now() + timeoutMs;
    const stats = this.state.replStats;
    const counts = request.options.purpose === "diagnostic" ? [stats, stats.diagnostic] : [stats];
    let attempted = false;
    let client: Client | undefined;
    try {
      if (request.title.length < MIN_SENT_LENGTH || request.code.length < MIN_SENT_LENGTH) throw new BrowserFailure("BROWSER_CALL_FAILED", "task", "Browser request has an empty title or code; no browser action was sent.");
      client = await this.ensure(Math.min(timeoutMs, 15_000), lifecycle);
      this.requireLifecycle(lifecycle);
      if (this.clientArgs !== args || args !== JSON.stringify(asideMcpArgs(this.cfg().browser))) throw new BrowserFailure("STALE_SNAPSHOT", "task", "Browser profile changed before dispatch; observe the selected profile again.");
      if (request.options.generation !== undefined && request.options.generation !== this.generation) throw new BrowserFailure("STALE_SNAPSHOT", "task", "Aside connection changed; observe the tab again before acting.");
      request.options.beforeCall?.();
      this.requireLifecycle(lifecycle);
      this.callCounts[REPL_TOOL] = (this.callCounts[REPL_TOOL] ?? 0) + 1;
      for (const count of counts) { count.attempted++; count.inFlight++; }
      attempted = true;
      const remaining = Math.max(1, deadline - Date.now());
      const raw = await bounded(client.callTool({ name: REPL_TOOL, arguments: { title: request.title, code: request.code } }, undefined, { timeout: remaining }), remaining);
      this.requireLifecycle(lifecycle);
      const value = parse(parseResponse(raw));
      if (this.client !== client) throw new BrowserFailure("BROWSER_CALL_FAILED", "connection_closed", "Aside MCP closed before the response could be verified.");
      for (const count of counts) count.succeeded++;
      this.state.lastSuccessAt = nowIso();
      this.state.state = "ready";
      this.state.detail = "connected to aside mcp (repl only)";
      return value;
    } catch (error) {
      const failure = transportFailure(error);
      if (attempted) for (const count of counts) count.failed++;
      if (lifecycle === this.lifecycle) this.failure(failure);
      if (["connection", "connection_closed", "timeout", "protocol"].includes(failure.diagnostic.category)) {
        this.snapshots.clear();
        if (!failure.keepConnection && client && this.client === client) {
          this.client = null;
          await Promise.allSettled([bounded(client.close(), 1000)]);
        }
      }
      throw failure;
    } finally { if (attempted) for (const count of counts) count.inFlight--; }
  }
  async repl(title: string, code: string, options: CallOptions<ReplResult> = {}): Promise<ReplResult> {
    return this.execute({ title, code, options }, (result) => result);
  }
  async json<T>(title: string, code: string, options: CallOptions<T> = {}): Promise<{ value: T; images: ReplResult["images"] }> {
    const resultOptions: CallOptions<{ value: T; images: ReplResult["images"] }> = { purpose: options.purpose, timeoutMs: options.timeoutMs, beforeCall: options.beforeCall, generation: options.generation };
    return this.execute({ title, code, options: resultOptions }, (result) => ({ value: parseJson(result, options), images: result.images }));
  }
  recordSnapshot(targetId: string, url: string, epoch: number | null = null): string {
    const snapshotId = newId("snap");
    this.snapshots.set(targetId, { snapshotId, url, epoch, generation: this.generation, at: nowIso() });
    return snapshotId;
  }
  requireSnapshot(targetId: string, snapshotId: string): { snapshotId: string; url: string; epoch: number | null; generation: number } {
    const snapshot = this.snapshots.get(targetId);
    if (!snapshot || snapshot.snapshotId !== snapshotId) throw new BridgeError("STALE_SNAPSHOT", "snapshotId is not the latest for this tab; call browser_observe and use the new refs");
    return snapshot;
  }
  async close(): Promise<void> {
    const lifecycle = ++this.lifecycle;
    this.connecting = null;
    const client = this.client;
    this.client = null;
    this.snapshots.clear();
    await client?.close();
    if (lifecycle === this.lifecycle && !this.client) {
      this.state.state = "not_started";
      this.state.detail = "browser connection closed";
    }
  }
}

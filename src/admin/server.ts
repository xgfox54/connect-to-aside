// iron-laws: ignore-file[IL-525] every /api route is mounted behind the router-wide authed() middleware; unauthenticated calls get 401 (tests/integration/connection.test.ts)
import express, { type NextFunction, type Request, type Response } from "express";
import { z } from "zod";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import type { Server } from "node:http";
import { dataPath } from "../core/appdata.js";
import { effectiveProject, PRESETS, type BrowserAccess, type CommandAccess, type FileAccess } from "../core/config.js";
import type { Core } from "../core/core.js";
import { BridgeError, errorInfo, safeEqual } from "../core/util.js";
import type { LocalApprovalOAuth } from "../security/oauth.js";
import { ADMIN_PAGE } from "./page.js";
import { ICON_PNG } from "./icon.js";
import { localAddressPorts } from "./localAddresses.js";
import { browserProfiles, selectBrowserProfile } from "./browserProfiles.js";
import { WindowsStartup } from "./startup.js";
import { VERSION } from "../core/version.js";
import { autoUpdateSupported, readUpdateState, setAutoUpdate, updateStateProblem } from "../update/autoUpdate.js";

export function adminToken(): string {
  const file = dataPath("admin-token");
  if (existsSync(file)) return readFileSync(file, "utf8").trim();
  const token = randomBytes(32).toString("hex");
  writeFileSync(file, token, { mode: 0o600 });
  return token;
}

export class AdminServer {
  private readonly sessions = new Set<string>();
  private readonly nonces = new Map<string, number>();
  private readonly apiHits: number[] = [];
  private server: Server | null = null;
  private readonly token = adminToken();
  private readonly startup = new WindowsStartup();

  constructor(
    private readonly core: Core,
    private readonly oauth: LocalApprovalOAuth,
    public port: number,
  ) {}

  launchUrl(): string {
    const n = randomBytes(24).toString("base64url");
    this.nonces.set(n, Date.now() + 120_000);
    return `http://127.0.0.1:${this.port}/launch?n=${n}`;
  }

  private authed(req: Request): boolean {
    const header = req.get("x-cta-admin");
    if (header && safeEqual(header, this.token)) return true;
    return this.hasSession(req) && req.get("x-cta-csrf") === "1";
  }

  private hasSession(req: Request): boolean {
    // iron-laws: ignore[IL-504] RegExp.prototype.exec parses the cookie header; no process is started
    const cookie = /(?:^|;\s*)cta_admin=([A-Za-z0-9_-]+)/.exec(req.headers.cookie ?? "")?.[1];
    return !!cookie && this.sessions.has(cookie);
  }

  /** Typed addresses, bookmarks and reloads report "none"; a link or script on another site cannot open a session. */
  private directNavigation(req: Request): boolean {
    const site = req.get("sec-fetch-site");
    return site === undefined || site === "none" || site === "same-origin";
  }

  private openSession(res: Response): void {
    const sid = randomBytes(32).toString("base64url");
    this.sessions.add(sid);
    while (this.sessions.size > 50) this.sessions.delete(this.sessions.values().next().value as string);
    res.setHeader("Set-Cookie", `cta_admin=${sid}; HttpOnly; SameSite=Strict; Path=/`);
  }

  start(): Promise<void> {
    const app = express();
    app.disable("x-powered-by");
    app.use((req, res, next) => {
      if (req.headers.host !== `127.0.0.1:${this.port}` && req.headers.host !== `localhost:${this.port}`) {
        res.status(421).end();
        return;
      }
      res.setHeader("X-Frame-Options", "DENY");
      res.setHeader("Cache-Control", "no-store");
      next();
    });
    app.get("/icon.png", (_req, res) => {
      res.setHeader("Cache-Control", "public, max-age=86400");
      res.type("png").send(ICON_PNG);
    });
    app.get("/launch", (req, res) => {
      const n = String(req.query.n ?? "");
      const exp = this.nonces.get(n);
      this.nonces.delete(n);
      if (exp && exp >= Date.now()) this.openSession(res);
      res.redirect("/");
    });
    app.get("/", (req, res) => {
      if (!this.hasSession(req)) {
        if (!this.directNavigation(req)) {
          res.status(403).type("text/plain; charset=utf-8").send(`보안을 위해 다른 사이트의 링크로는 관리 페이지를 열 수 없습니다. 브라우저 주소창에 http://127.0.0.1:${this.port} 을 직접 입력하세요.`);
          return;
        }
        this.openSession(res);
      }
      res.setHeader("Content-Security-Policy", "default-src 'none'; img-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; form-action 'none'");
      res.type("html").send(ADMIN_PAGE);
    });
    const api = express.Router();
    // Local-only, but a runaway script or token guessing should not be able to hammer the admin API.
    api.use((_req, res, next) => {
      const now = Date.now();
      while (this.apiHits.length > 0 && (this.apiHits[0] ?? 0) < now - 10_000) this.apiHits.shift();
      if (this.apiHits.length >= 200) {
        res.status(429).json({ error: "rate_limited", message: "요청이 너무 많습니다. 잠시 후 다시 시도하세요." });
        return;
      }
      this.apiHits.push(now);
      next();
    });
    api.use((req, res, next) => (this.authed(req) ? next() : res.status(401).json({ error: "unauthorized" })));
    api.use(express.json({ limit: "64kb" }));
    const wrap = (fn: (req: Request) => unknown) => (req: Request, res: Response, _next: NextFunction) => {
      Promise.resolve()
        .then(() => fn(req))
        .then((v) => res.json(v ?? { ok: true }))
        .catch((err) => {
          const e = errorInfo(err);
          res.status(400).json({ error: e.code, message: e.message });
        });
    };
    api.get(
      "/state",
      wrap(async () => ({
        status: this.core.status(),
        startup: await this.startup.status(),
        autoUpdate: { supported: autoUpdateSupported(), currentVersion: VERSION, ...readUpdateState(), problem: updateStateProblem() },
        connectionEnabled: this.core.config.get().connectionEnabled,
        projects: this.core.config.get().projects.map((p) => effectiveProject(p)),
        browserConfig: this.core.config.get().browser,
        approvals: this.core.approvals.list().slice(0, 100),
        oauth: this.oauth.listPending(),
        connections: this.oauth.connections(),
        operations: this.core.receipts.recent(40).map((r) => ({ operationId: r.operationId, tool: r.tool, projectId: r.projectId, status: r.status, effect: r.effect, error: r.error, createdAt: r.createdAt })),
      })),
    );
    api.get("/browser/profiles", wrap(() => browserProfiles(this.core)));
    api.post("/update/prepare", wrap(req => {
      const { ownerPid } = z.object({ ownerPid: z.number().int().positive() }).strict().parse(req.body);
      return { prepared: this.core.updateAdmission.prepare(ownerPid) };
    }));
    api.post("/update/release", wrap(req => {
      const { ownerPid } = z.object({ ownerPid: z.number().int().positive() }).strict().parse(req.body);
      this.core.updateAdmission.release(ownerPid);
      return { released: true };
    }));
    api.post("/browser/profile", wrap((req) => selectBrowserProfile(this.core, req.body)));
    api.post("/browser/probe", wrap(async (req) => {
      z.object({}).strict().parse(req.body);
      return await this.core.updateAdmission.run(() => this.core.browserStatus(true));
    }));
    api.post("/startup", wrap((req) => {
      const { enabled } = z.object({ enabled: z.boolean() }).strict().parse(req.body);
      return this.startup.set(enabled);
    }));
    api.post("/auto-update", wrap((req) => {
      const { enabled } = z.object({ enabled: z.boolean() }).strict().parse(req.body);
      if (!autoUpdateSupported()) throw new BridgeError("AUTO_UPDATE_UNAVAILABLE", "자동 업데이트는 Windows 설치 프로그램으로 설치한 뒤 사용할 수 있습니다.");
      return setAutoUpdate(enabled);
    }));
    api.post("/oauth/:id", wrap((req) => this.oauth.decide(String(req.params.id), req.body?.decision === "approve")));
    api.post(
      "/approvals/:id",
      wrap((req) => {
        const d = req.body?.decision;
        if (d !== "approved" && d !== "denied") throw new BridgeError("INVALID_DECISION", "decision must be approved or denied");
        return this.core.approvals.decide(String(req.params.id), d);
      }),
    );
    api.post("/projects", wrap((req) => this.core.config.addProject(String(req.body?.root ?? ""), req.body?.name ? String(req.body.name) : undefined, String(req.body?.preset ?? "full-access"))));
    api.patch(
      "/projects/:id",
      wrap((req) => {
        const id = String(req.params.id);
        this.core.config.project(id);
        const b = req.body ?? {};
        return this.core.config.update((c) => {
          const p = c.projects.find((x) => x.id === id);
          if (!p) return;
          if (["off", "read", "write"].includes(b.files)) p.permissions.files = b.files as FileAccess;
          if (["off", "approve", "full"].includes(b.commands)) {
            p.permissions.commands = b.commands as CommandAccess;
            p.permissions.commandsFullUntil = null;
          }
          if (typeof b.fullMinutes === "number") {
            const minutes = Math.trunc(b.fullMinutes);
            if (minutes < 0 || minutes > 480) throw new BridgeError("INVALID_DURATION", "fullMinutes must be between 0 and 480");
            if (minutes === 0) {
              p.permissions.commandsFullUntil = null;
              if (p.permissions.commands === "full") p.permissions.commands = "approve";
            } else {
              if (p.permissions.commands === "off") throw new BridgeError("COMMANDS_OFF", "turn command execution on (승인 후) before granting time-limited Full");
              p.permissions.commands = "approve";
              p.permissions.commandsFullUntil = new Date(Date.now() + minutes * 60_000).toISOString();
            }
          }
          if (typeof b.allowSensitiveFiles === "boolean") p.permissions.allowSensitiveFiles = b.allowSensitiveFiles;
        }).projects.find((x) => x.id === id);
      }),
    );
    api.delete(
      "/projects/:id",
      wrap((req) => {
        const id = String(req.params.id);
        this.core.config.project(id);
        this.core.config.update((c) => {
          c.projects = c.projects.filter((p) => p.id !== id);
        });
        return { removed: id };
      }),
    );
    api.post(
      "/browser",
      wrap((req) => {
        const b = req.body ?? {};
        return this.core.config.update((c) => {
          if (["off", "observe", "control", "full"].includes(b.access)) c.browser.access = b.access as BrowserAccess;
          if (Array.isArray(b.allowedOrigins)) c.browser.allowedOrigins = b.allowedOrigins.map(String).filter((o: string) => o === "*" || /^https?:\/\/[^/]+$/.test(o));
          if (Array.isArray(b.allowedLoopbackPorts)) c.browser.allowedLoopbackPorts = b.allowedLoopbackPorts.map(Number).filter((n: number) => Number.isInteger(n) && n > 0 && n < 65536);
          if (b.allowedLoopbackAddresses !== undefined) c.browser.allowedLoopbackPorts = localAddressPorts(b.allowedLoopbackAddresses, [c.http.port, c.http.adminPort, this.port]);
        }).browser;
      }),
    );
    api.post(
      "/emergency",
      wrap(() => {
        this.core.emergencyStop = !this.core.emergencyStop;
        return { emergencyStop: this.core.emergencyStop };
      }),
    );
    api.post("/cancel-jobs", wrap(async () => ({ cancelled: await this.core.runner.cancelAll() })));
    api.post("/connection", wrap((req) => {
      const { enabled } = z.object({ enabled: z.boolean() }).parse(req.body);
      this.core.config.update((c) => { c.connectionEnabled = enabled; });
      let cancelledApprovals = 0;
      if (!enabled) {
        for (const approval of this.core.approvals.list()) {
          if (approval.status === "pending") {
            this.core.approvals.decide(approval.id, "cancelled");
            cancelledApprovals++;
          }
        }
      }
      return { connectionEnabled: enabled, cancelledApprovals };
    }));
    api.post("/revoke-all", wrap(() => ({ revoked: this.oauth.revokeAll() })));
    api.post("/launch-url", wrap(() => ({ url: this.launchUrl() })));
    api.get("/presets", wrap(() => PRESETS));
    app.use("/api", api);
    return new Promise((resolve, reject) => {
      const srv = app.listen(this.port, "127.0.0.1", () => {
        const address = srv.address();
        if (address && typeof address !== "string") {
          this.port = address.port;
        }
        resolve();
      });
      srv.once("error", reject);
      this.server = srv;
    });
  }

  stop(): Promise<void> {
    const server = this.server;
    if (!server) return Promise.resolve();
    // An open admin tab keeps an idle keep-alive connection; close it so shutdown does not wait for the browser.
    return new Promise((resolve) => {
      server.close(() => resolve());
      server.closeAllConnections();
    });
  }
}

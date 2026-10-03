import express, { type RequestHandler } from "express";
import type { Server } from "node:http";
import { getOAuthProtectedResourceMetadataUrl, mcpAuthRouter } from "@modelcontextprotocol/sdk/server/auth/router.js";
import { requireBearerAuth } from "@modelcontextprotocol/sdk/server/auth/middleware/bearerAuth.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { VERSION, type Core } from "../core/core.js";
import { buildMcpServer } from "../mcp/tools.js";
import type { LocalApprovalOAuth } from "../security/oauth.js";

export class HttpBridge {
  private publicUrl!: URL;
  private extraHosts: string[] = [];
  tunnelHost: string | null = null;
  private authRouter!: RequestHandler;
  private bearer!: RequestHandler;
  private server: Server | null = null;

  constructor(
    private readonly core: Core,
    private readonly oauth: LocalApprovalOAuth,
    public port: number,
  ) {
    this.setPublicUrl(new URL(`http://127.0.0.1:${port}`));
  }

  get mcpUrl(): string {
    return new URL("/mcp", this.publicUrl).href;
  }

  setPublicUrl(url: URL, extraHosts: string[] = []): void {
    this.publicUrl = url;
    this.extraHosts = extraHosts;
    const resource = new URL("/mcp", url);
    this.authRouter = mcpAuthRouter({ provider: this.oauth, issuerUrl: url, resourceServerUrl: resource, resourceName: "connect to aside" });
    this.bearer = requireBearerAuth({ verifier: this.oauth, resourceMetadataUrl: getOAuthProtectedResourceMetadataUrl(resource) });
  }

  start(): Promise<void> {
    const app = express();
    app.disable("x-powered-by");
    app.set("trust proxy", "loopback");
    app.use((req, res, next) => {
      const allowed = [this.publicUrl.host, ...this.extraHosts, `127.0.0.1:${this.port}`, `localhost:${this.port}`];
      if (!allowed.includes(req.headers.host ?? "")) {
        res.status(421).json({ error: "misdirected_request" });
        return;
      }
      next();
    });
    app.get("/healthz", (_req, res) => {
      res.json({ ok: true, name: "connect-to-aside", version: VERSION, mcp: this.mcpUrl, tunnelHost: this.tunnelHost });
    });
    app.get("/oauth/pending/:id", (req, res) => {
      res.setHeader("Cache-Control", "no-store");
      res.json(this.oauth.poll(req.params.id));
    });
    app.use((req, res, next) => this.authRouter(req, res, next));
    app.post("/mcp", (req, res, next) => this.bearer(req, res, next), express.json({ limit: "40mb" }), async (req, res) => {
      const expected = new URL("/mcp", this.publicUrl).href;
      if (req.auth?.resource && req.auth.resource.href !== expected) {
        res.status(401).set("WWW-Authenticate", 'Bearer error="invalid_token", error_description="token was issued for another address; reconnect"').json({ error: "invalid_token" });
        return;
      }
      const server = buildMcpServer(this.core);
      const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
      res.on("close", () => {
        void transport.close();
        void server.close();
      });
      try {
        await server.connect(transport);
        await transport.handleRequest(req, res, req.body);
      } catch (err) {
        if (!res.headersSent) res.status(500).json({ jsonrpc: "2.0", error: { code: -32603, message: (err as Error).message }, id: null });
      }
    });
    app.all("/mcp", (_req, res) => {
      res.status(405).set("Allow", "POST").json({ jsonrpc: "2.0", error: { code: -32000, message: "Method not allowed." }, id: null });
    });
    return new Promise((resolve, reject) => {
      const srv = app.listen(this.port, "127.0.0.1", () => {
        const address = srv.address();
        if (address && typeof address !== "string") {
          this.port = address.port;
          if (this.publicUrl.port === "0") this.setPublicUrl(new URL(`http://127.0.0.1:${this.port}`));
        }
        resolve();
      });
      srv.once("error", reject);
      this.server = srv;
    });
  }

  stop(): Promise<void> {
    return new Promise((resolve) => (this.server ? this.server.close(() => resolve()) : resolve()));
  }
}

import { VERSION } from "../../core/version.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";
import { existsSync } from "node:fs";
import { join } from "node:path";
import type { BridgeConfig } from "../../core/config.js";
import { BridgeError, newId, nowIso, sha256, stableStringify } from "../../core/util.js";
import { bounded, BrowserFailure, counters, parseJson, parseResponse, transportFailure, type BrowserDiagnostic, type CallCounters, type CallOptions } from "./diagnostics.js";

const REPL_TOOL = "repl";
export const VERIFIED_REPL_SCHEMA_HASH = sha256(stableStringify({
  type: "object",
  properties: { title: { type: "string", description: 'Action title, e.g. "Check page title".' }, code: { type: "string", description: "JavaScript to run in Aside Browser." } },
  required: ["title", "code"], $schema: "http://json-schema.org/draft-07/schema#",
}));
// Runtime state and counters are mutable observations, never a live health guarantee.
export interface BrowserRuntimeState {
  state: "not_started" | "ready" | "degraded" | "blocked";
  detail: string;
  cliPath: string;
  serverVersion: string | null;
  toolsAdvertised: string[];
  replSchemaHash: string | null;
  checkedAt: string | null;
  backend: "aside_repl";
  lastSuccessAt: string | null;
  lastFailureAt: string | null;
  lastError: BrowserDiagnostic | null;
  replStats: CallCounters & { startedAt: string; diagnostic: CallCounters };
}
export interface ReplResult { texts: string[]; images: { data: string; mimeType: string }[] }
export interface AsideConnectionFactory {
  readonly exists: (path: string) => boolean;
  readonly create: (cli: string, account: string | null) => { client: Client; transport: Transport };
}
const connectionFactory: AsideConnectionFactory = {
  exists: existsSync,
  create: (cli, account) => ({
    client: new Client({ name: "connect-to-aside", version: VERSION }),
    transport: new StdioClientTransport({ command: cli, args: ["mcp", ...(account ? ["--account", account] : [])], stderr: "pipe" }),
  }),
};
export class AsideAdapter {
  private client: Client | null = null;
  private connecting: Promise<Client> | null = null;
  readonly callCounts: Record<string, number> = {};
  readonly snapshots = new Map<string, { snapshotId: string; url: string; epoch: number | null; at: string }>();
  state: BrowserRuntimeState;
  constructor(private readonly cfg: () => BridgeConfig, private readonly factory: AsideConnectionFactory = connectionFactory) {
    this.state = { state: "not_started", detail: "not connected yet", cliPath: this.cliPath(), serverVersion: null, toolsAdvertised: [], replSchemaHash: null, checkedAt: null,
      backend: "aside_repl", lastSuccessAt: null, lastFailureAt: null, lastError: null, replStats: { startedAt: nowIso(), ...counters(), diagnostic: counters() } };
  }
  cliPath(): string { return this.cfg().browser.asideCli ?? join(process.env.LOCALAPPDATA ?? "", "Aside", "CLI", "current", "aside.exe"); }
  private failure(error: BrowserFailure): void {
    this.state.lastFailureAt = error.diagnostic.at;
    this.state.lastError = error.diagnostic;
    if (error.diagnostic.category === "task" || error.diagnostic.category === "permission") return;
    this.state.state = ["cli_missing", "schema"].includes(error.diagnostic.category) ? "blocked" : "degraded";
    this.state.detail = error.message;
  }
  private async connect(timeoutMs: number): Promise<Client> {
    const cli = this.cliPath();
    this.state.cliPath = cli;
    this.state.checkedAt = nowIso();
    if (!this.factory.exists(cli)) throw new BrowserFailure("BROWSER_UNAVAILABLE", "cli_missing", "Aside CLI is unavailable; check the configured installation.");
    const { client, transport } = this.factory.create(cli, this.cfg().browser.account);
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
      const tools = await bounded(client.listTools(undefined, { timeout: timeoutMs }), timeoutMs);
      const repl = tools.tools.find((tool) => tool.name === REPL_TOOL);
      const hash = repl ? sha256(stableStringify(repl.inputSchema)) : null;
      const accepted = [VERIFIED_REPL_SCHEMA_HASH, this.cfg().browser.acceptedReplSchemaHash];
      Object.assign(this.state, { serverVersion: client.getServerVersion()?.version ?? null, toolsAdvertised: tools.tools.map((tool) => tool.name), replSchemaHash: hash, checkedAt: nowIso() });
      if (!repl || !hash || !accepted.includes(hash)) throw new BrowserFailure("BROWSER_BLOCKED", "schema", "Aside repl schema is not verified; check compatibility before accepting it.");
      if (closed) throw new BrowserFailure("BROWSER_CALL_FAILED", "connection_closed", "Aside MCP closed during connection verification.");
      this.client = client;
      this.state.state = "ready";
      this.state.detail = "connected to aside mcp (repl only)";
      return client;
    } catch (error) {
      await Promise.allSettled([bounded(client.close(), 1000), bounded(transport.close(), 1000)]);
      throw transportFailure(error, true);
    }
  }
  private async ensure(timeoutMs: number): Promise<Client> {
    if (this.client) return this.client;
    this.connecting ??= this.connect(timeoutMs).finally(() => { this.connecting = null; });
    return bounded(this.connecting, timeoutMs);
  }
  private async execute<T>(request: { title: string; code: string; options: CallOptions<T> }, parse: (result: ReplResult) => T): Promise<T> {
    const timeoutMs = Math.max(1, Math.min(request.options.timeoutMs ?? 130_000, 130_000));
    const deadline = Date.now() + timeoutMs;
    const stats = this.state.replStats;
    const counts = request.options.purpose === "diagnostic" ? [stats, stats.diagnostic] : [stats];
    let attempted = false;
    let client: Client | undefined;
    try {
      client = await this.ensure(Math.min(timeoutMs, 15_000));
      request.options.beforeCall?.();
      this.callCounts[REPL_TOOL] = (this.callCounts[REPL_TOOL] ?? 0) + 1;
      for (const count of counts) { count.attempted++; count.inFlight++; }
      attempted = true;
      const remaining = Math.max(1, deadline - Date.now());
      const raw = await bounded(client.callTool({ name: REPL_TOOL, arguments: { title: request.title, code: request.code } }, undefined, { timeout: remaining }), remaining);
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
      this.failure(failure);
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
    const resultOptions: CallOptions<{ value: T; images: ReplResult["images"] }> = { purpose: options.purpose, timeoutMs: options.timeoutMs, beforeCall: options.beforeCall };
    return this.execute({ title, code, options: resultOptions }, (result) => ({ value: parseJson(result, options), images: result.images }));
  }
  recordSnapshot(targetId: string, url: string, epoch: number | null = null): string {
    const snapshotId = newId("snap");
    this.snapshots.set(targetId, { snapshotId, url, epoch, at: nowIso() });
    return snapshotId;
  }
  requireSnapshot(targetId: string, snapshotId: string): { snapshotId: string; url: string; epoch: number | null } {
    const snapshot = this.snapshots.get(targetId);
    if (!snapshot || snapshot.snapshotId !== snapshotId) throw new BridgeError("STALE_SNAPSHOT", "snapshotId is not the latest for this tab; call browser_observe and use the new refs");
    return snapshot;
  }
  async close(): Promise<void> {
    const client = this.client;
    this.client = null;
    this.snapshots.clear();
    await client?.close();
    this.state.state = "not_started";
    this.state.detail = "browser connection closed";
  }
}

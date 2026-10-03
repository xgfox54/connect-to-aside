import { VERSION } from "../../core/version.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { existsSync } from "node:fs";
import { join } from "node:path";
import type { BridgeConfig } from "../../core/config.js";
import { BridgeError, newId, nowIso, sha256, stableStringify } from "../../core/util.js";

const REPL_TOOL = "repl";

export const VERIFIED_REPL_SCHEMA_HASH = sha256(
  stableStringify({
    type: "object",
    properties: {
      title: { type: "string", description: 'Action title, e.g. "Check page title".' },
      code: { type: "string", description: "JavaScript to run in Aside Browser." },
    },
    required: ["title", "code"],
    $schema: "http://json-schema.org/draft-07/schema#",
  }),
);

export interface BrowserRuntimeState {
  state: "not_started" | "ready" | "degraded" | "blocked";
  detail: string;
  cliPath: string;
  serverVersion: string | null;
  toolsAdvertised: string[];
  replSchemaHash: string | null;
  checkedAt: string | null;
}

export interface ReplResult {
  texts: string[];
  images: { data: string; mimeType: string }[];
}

export class AsideAdapter {
  private client: Client | null = null;
  private connecting: Promise<Client> | null = null;
  readonly callCounts: Record<string, number> = {};
  readonly snapshots = new Map<string, { snapshotId: string; url: string; epoch: number | null; at: string }>();
  state: BrowserRuntimeState;

  constructor(private readonly cfg: () => BridgeConfig) {
    this.state = { state: "not_started", detail: "not connected yet", cliPath: this.cliPath(), serverVersion: null, toolsAdvertised: [], replSchemaHash: null, checkedAt: null };
  }

  cliPath(): string {
    return this.cfg().browser.asideCli ?? join(process.env.LOCALAPPDATA ?? "", "Aside", "CLI", "current", "aside.exe");
  }

  private async connect(): Promise<Client> {
    const cli = this.cliPath();
    this.state.cliPath = cli;
    if (!existsSync(cli)) {
      this.state = { ...this.state, state: "blocked", detail: `Aside CLI not found at ${cli}. Install it from Aside Settings > Developers or the signed installer.`, checkedAt: nowIso() };
      throw new BridgeError("BROWSER_UNAVAILABLE", this.state.detail);
    }
    const account = this.cfg().browser.account;
    const transport = new StdioClientTransport({ command: cli, args: ["mcp", ...(account ? ["--account", account] : [])], stderr: "pipe" });
    const client = new Client({ name: "connect-to-aside", version: VERSION });
    try {
      await client.connect(transport);
      const tools = await client.listTools();
      const repl = tools.tools.find((t) => t.name === REPL_TOOL);
      const hash = repl ? sha256(stableStringify(repl.inputSchema)) : null;
      const accepted = [VERIFIED_REPL_SCHEMA_HASH, this.cfg().browser.acceptedReplSchemaHash].filter(Boolean);
      this.state = { ...this.state, serverVersion: client.getServerVersion()?.version ?? null, toolsAdvertised: tools.tools.map((t) => t.name), replSchemaHash: hash, checkedAt: nowIso() };
      if (!repl || !hash || !accepted.includes(hash)) {
        await client.close();
        this.state = { ...this.state, state: "blocked", detail: repl ? "Aside repl schema changed since it was verified; run 'connect-to-aside browser accept-schema' after checking compatibility" : "Aside MCP no longer advertises the repl tool" };
        throw new BridgeError("BROWSER_BLOCKED", this.state.detail);
      }
    } catch (err) {
      if (err instanceof BridgeError) throw err;
      this.state = { ...this.state, state: "degraded", detail: `cannot start 'aside mcp': ${(err as Error).message}`, checkedAt: nowIso() };
      throw new BridgeError("BROWSER_UNAVAILABLE", this.state.detail);
    }
    client.onclose = () => {
      this.client = null;
      this.snapshots.clear();
      if (this.state.state === "ready") this.state = { ...this.state, state: "degraded", detail: "Aside MCP connection closed; it reconnects on the next browser call" };
    };
    this.state = { ...this.state, state: "ready", detail: "connected to aside mcp (repl only)" };
    this.client = client;
    return client;
  }

  private async ensure(): Promise<Client> {
    if (this.client) return this.client;
    this.connecting ??= this.connect().finally(() => {
      this.connecting = null;
    });
    return this.connecting;
  }

  async repl(title: string, code: string): Promise<ReplResult> {
    const client = await this.ensure();
    this.callCounts[REPL_TOOL] = (this.callCounts[REPL_TOOL] ?? 0) + 1;
    let res;
    try {
      res = await client.callTool({ name: REPL_TOOL, arguments: { title, code } }, undefined, { timeout: 130_000 });
    } catch (err) {
      throw new BridgeError("BROWSER_CALL_FAILED", `Aside repl call failed: ${(err as Error).message}`);
    }
    const content = (res.content ?? []) as { type: string; text?: string; data?: string; mimeType?: string }[];
    const texts = content.filter((c) => c.type === "text").map((c) => c.text ?? "");
    const images = content.filter((c) => c.type === "image" && c.data).map((c) => ({ data: c.data as string, mimeType: c.mimeType ?? "image/png" }));
    const joined = texts.join("\n");
    if (res.isError || /CTA_[A-Z_]+:/.test(joined) && !joined.includes("@@CTA@@")) {
      const m = joined.match(/CTA_([A-Z_]+): ?([^\n]*)/);
      if (m?.[1] === "STALE") throw new BridgeError("STALE_SNAPSHOT", "the tab changed since the snapshot; call browser_observe again");
      throw new BridgeError(m ? `BROWSER_${m[1]}` : "BROWSER_SCRIPT_ERROR", (m?.[2] ?? joined).slice(0, 1500));
    }
    return { texts, images };
  }

  async json<T>(title: string, code: string): Promise<{ value: T; images: ReplResult["images"] }> {
    const r = await this.repl(title, code);
    const line = r.texts.join("\n").split("\n").reverse().find((l) => l.startsWith("@@CTA@@"));
    if (!line) throw new BridgeError("BROWSER_NO_RESULT", `Aside repl returned no result: ${r.texts.join("\n").slice(0, 800)}`);
    return { value: JSON.parse(line.slice(7)) as T, images: r.images };
  }

  recordSnapshot(targetId: string, url: string, epoch: number | null = null): string {
    const snapshotId = newId("snap");
    this.snapshots.set(targetId, { snapshotId, url, epoch, at: nowIso() });
    return snapshotId;
  }

  requireSnapshot(targetId: string, snapshotId: string): { snapshotId: string; url: string; epoch: number | null } {
    const s = this.snapshots.get(targetId);
    if (!s || s.snapshotId !== snapshotId) throw new BridgeError("STALE_SNAPSHOT", "snapshotId is not the latest for this tab; call browser_observe and use the new refs");
    return s;
  }

  async close(): Promise<void> {
    await this.client?.close();
    this.client = null;
  }
}

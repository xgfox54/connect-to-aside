// P0: collect the real Aside MCP contract. Never calls the `exec` (agent) tool.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

let client;
try {
if (process.argv.includes("--repl")) throw new Error("ARBITRARY_REPL_DISABLED");
const exe = process.env.CTA_ASIDE_CLI ?? join(process.env.LOCALAPPDATA ?? "", "Aside", "CLI", "current", "aside.exe");
const out = join(process.cwd(), "docs", "evidence");
mkdirSync(out, { recursive: true });
const transport = new StdioClientTransport({ command: exe, args: ["mcp", "--host", "local"], stderr: "pipe" });
client = new Client({ name: "connect-to-aside-probe", version: "0.1.0" });
const t0 = Date.now();
await client.connect(transport);
const info = { connected: true, initMs: Date.now() - t0 };
const list = await client.listTools();
const schemaJson = JSON.stringify(list.tools.map((t) => ({ name: t.name, inputSchema: t.inputSchema, outputSchema: t.outputSchema ?? null })));
const hash = createHash("sha256").update(schemaJson).digest("hex");
const summary = { ...info, toolCount: list.tools.length, replAvailable: list.tools.some((t) => t.name === "repl"), hash };
writeFileSync(join(out, "aside-tools-list.json"), JSON.stringify({ collectedAt: new Date().toISOString(), ...summary }, null, 2));
writeFileSync(join(out, "aside-tool-schema-hash.txt"), hash + "\n");
console.log(JSON.stringify(summary, null, 2));
} catch (error) {
  console.error(error?.message === "ARBITRARY_REPL_DISABLED" ? "ARBITRARY_REPL_DISABLED" : "ASIDE_PROBE_FAILED; response and exception bodies omitted");
  process.exitCode = 1;
} finally {
  await client?.close().catch(() => { process.exitCode = 1; });
}

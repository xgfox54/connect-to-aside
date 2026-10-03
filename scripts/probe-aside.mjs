// P0: collect the real Aside MCP contract. Never calls the `exec` (agent) tool.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const exe = process.env.CTA_ASIDE_CLI ?? join(process.env.LOCALAPPDATA ?? "", "Aside", "CLI", "current", "aside.exe");
const out = join(process.cwd(), "docs", "evidence");
mkdirSync(out, { recursive: true });
const transport = new StdioClientTransport({ command: exe, args: ["mcp"], stderr: "pipe" });
const client = new Client({ name: "connect-to-aside-probe", version: "0.1.0" });
const t0 = Date.now();
await client.connect(transport);
const info = { serverVersion: client.getServerVersion(), capabilities: client.getServerCapabilities(), initMs: Date.now() - t0 };
const list = await client.listTools();
const schemaJson = JSON.stringify(list.tools.map((t) => ({ name: t.name, inputSchema: t.inputSchema, outputSchema: t.outputSchema ?? null })));
const hash = createHash("sha256").update(schemaJson).digest("hex");
writeFileSync(join(out, "aside-tools-list.json"), JSON.stringify({ collectedAt: new Date().toISOString(), cli: exe.replace(/C:\\Users\\[^\\]+/i, "%USERPROFILE%"), ...info, tools: list.tools }, null, 2));
writeFileSync(join(out, "aside-tool-schema-hash.txt"), hash + "\n");
console.log(JSON.stringify({ ...info, toolNames: list.tools.map((t) => t.name), hash }, null, 2));
for (const t of list.tools) console.log(t.name, JSON.stringify(t.inputSchema), JSON.stringify(t.annotations ?? {}));
if (process.argv.includes("--repl")) {
  const code = process.argv[process.argv.indexOf("--repl") + 1];
  const t1 = Date.now();
  const res = await client.callTool({ name: "repl", arguments: JSON.parse(code) });
  console.log("REPL_RESULT", Date.now() - t1, "ms", JSON.stringify(res).slice(0, 4000));
}
await client.close();

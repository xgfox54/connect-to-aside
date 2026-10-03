// Prints the tools/list a connect-to-aside stdio server actually advertises, with annotations and
// a schema hash per tool. Uses an isolated CTA_DATA_DIR so it never touches the user's live data.
// usage: node scripts/tools-manifest.mjs [path/to/cli.js] [node.exe]
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const cli = process.argv[2] ?? "dist/cli.js";
const nodeExe = process.argv[3] ?? process.execPath;
const base = mkdtempSync(join(tmpdir(), "cta-manifest-"));
mkdirSync(join(base, "data"));
writeFileSync(join(base, "data", "config.json"), JSON.stringify({ http: { port: 0, adminPort: 0 } }));
const stable = (v) => (v === null || typeof v !== "object" ? JSON.stringify(v) : Array.isArray(v) ? "[" + v.map(stable).join(",") + "]" : "{" + Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => JSON.stringify(k) + ":" + stable(v[k])).join(",") + "}");
const sha = (s) => createHash("sha256").update(s).digest("hex");
const client = new Client({ name: "tools-manifest", version: "1" });
await client.connect(new StdioClientTransport({ command: nodeExe, args: [cli, "stdio"], env: { ...process.env, CTA_DATA_DIR: join(base, "data") }, stderr: "pipe" }));
const { tools } = await client.listTools();
const rows = tools.map((t) => ({ name: t.name, readOnlyHint: t.annotations?.readOnlyHint ?? null, destructiveHint: t.annotations?.destructiveHint ?? null, idempotentHint: t.annotations?.idempotentHint ?? null, openWorldHint: t.annotations?.openWorldHint ?? null, schemaSha256: sha(stable({ input: t.inputSchema, output: t.outputSchema ?? null, annotations: t.annotations ?? null })).slice(0, 16) }));
const out = { server: client.getServerVersion(), count: tools.length, readOnly: rows.filter((r) => r.readOnlyHint === true).length, write: rows.filter((r) => r.readOnlyHint !== true).length, manifestSha256: sha(stable(tools)), tools: rows };
await client.close();
rmSync(base, { recursive: true, force: true });
console.log(JSON.stringify(out, null, 2));

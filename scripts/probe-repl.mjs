// P0: deterministic REPL probe against the local fixture only. Never calls `exec`.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

let client;
try {
const exe = process.env.CTA_ASIDE_CLI ?? join(process.env.LOCALAPPDATA ?? "", "Aside", "CLI", "current", "aside.exe");
const url = process.argv[2] ?? "http://127.0.0.1:47811/index.html";
const fixtureUrl = new URL(url);
if (fixtureUrl.protocol !== "http:" || fixtureUrl.hostname !== "127.0.0.1" || fixtureUrl.username || fixtureUrl.password || fixtureUrl.search || fixtureUrl.hash) throw new Error("LOCAL_FIXTURE_REQUIRED");
client = new Client({ name: "connect-to-aside-probe", version: "0.1.0" });
await client.connect(new StdioClientTransport({ command: exe, args: ["mcp", "--host", "local"], stderr: "pipe" }));
const log = [];
async function step(title, code) {
  const t = Date.now();
  const res = await client.callTool({ name: "repl", arguments: { title, code } });
  const summary = { title, ms: Date.now() - t, isError: res.isError === true, textBlocks: res.content.filter((c) => c.type === "text").length, imageBlocks: res.content.filter((c) => c.type === "image").length };
  log.push(summary);
  console.log(JSON.stringify(summary, null, 1));
  if (res.isError) throw new Error("FIXTURE_STEP_FAILED");
}
await step("open fixture", `await (async () => { await openTab(${JSON.stringify(url)}); console.log('fixture opened'); })()`);
const guard = `if (page.url() !== ${JSON.stringify(url)}) throw new Error('FIXTURE_CHANGED');`;
await step("fill+click", `await (async () => { ${guard} await page.locator('#name').fill('홍길동'); ${guard} await page.locator('#go').click(); console.log('fixture action completed'); })()`);
await step("screenshot", `await (async () => { ${guard} const b = await page.screenshot(); console.log(typeof b === 'object'); })()`);
await step("close", `await (async () => { ${guard} await closeTab(page); console.log('fixture closed'); })()`);
mkdirSync("docs/evidence", { recursive: true });
writeFileSync("docs/evidence/aside-browser-probe.json", JSON.stringify({ at: new Date().toISOString(), steps: log }, null, 2));
} catch (error) {
  console.error(error?.message === "LOCAL_FIXTURE_REQUIRED" ? "LOCAL_FIXTURE_REQUIRED" : "REPL_PROBE_FAILED; response and exception bodies omitted");
  process.exitCode = 1;
} finally {
  await client?.close().catch(() => { process.exitCode = 1; });
}

// P0: deterministic REPL probe against the local fixture only. Never calls `exec`.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const exe = process.env.CTA_ASIDE_CLI ?? join(process.env.LOCALAPPDATA ?? "", "Aside", "CLI", "current", "aside.exe");
const url = process.argv[2] ?? "http://127.0.0.1:47811/index.html";
const client = new Client({ name: "connect-to-aside-probe", version: "0.1.0" });
await client.connect(new StdioClientTransport({ command: exe, args: ["mcp"], stderr: "pipe" }));
const log = [];
async function step(title, code) {
  const t = Date.now();
  const res = await client.callTool({ name: "repl", arguments: { title, code } });
  const summary = { title, ms: Date.now() - t, isError: res.isError ?? false, content: res.content.map((c) => c.type === "text" ? { type: "text", text: c.text.slice(0, 3000) } : { type: c.type, mimeType: c.mimeType, bytes: (c.data ?? "").length }) };
  log.push(summary);
  console.log(JSON.stringify(summary, null, 1));
  return res;
}
await step("list tabs", "await (async () => { const t = await listBrowserTabs(); console.log(JSON.stringify(t.slice(0,3).map(x => Object.keys(x)))); console.log(t.length); })()");
await step("open fixture", `await (async () => { const p = await openTab(${JSON.stringify(url)}); console.log(p.url(), await p.title()); const s = await snapshot(p, { interactive: true }); console.log(s.tree); })()`);
await step("fill+click", "await (async () => { await page.locator('#name').fill('홍길동'); await page.locator('#go').click(); const s = await snapshot(page); console.log(s.diff); console.log(await page.locator('#out').textContent()); })()");
await step("screenshot", "await (async () => { const b = await page.screenshot(); console.log(typeof b, b?.length); await display(b); })()");
await step("page ids", "await (async () => { console.log(JSON.stringify(tabs.map(t => ({ url: t.url(), keys: Object.keys(t).slice(0,20) })))); })()");
await step("close", "await (async () => { await closeTab(page); console.log('closed', tabs.length); })()");
mkdirSync("docs/evidence", { recursive: true });
writeFileSync("docs/evidence/aside-browser-probe.json", JSON.stringify({ at: new Date().toISOString(), url, steps: log }, null, 2));
await client.close();

// Serves tests/fixtures/site on 127.0.0.1 only. Usage: node scripts/fixture-server.mjs [port]
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { join, normalize } from "node:path";

const root = join(import.meta.dirname, "..", "tests", "fixtures", "site");
const port = Number(process.argv[2] ?? 47811);
const server = createServer(async (req, res) => {
  const rel = normalize(decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname)).replace(/^([\\/])+/, "") || "index.html";
  if (rel.includes("..")) { res.writeHead(400).end(); return; }
  try {
    const body = await readFile(join(root, rel));
    res.writeHead(200, { "content-type": rel.endsWith(".txt") ? "text/plain; charset=utf-8" : "text/html; charset=utf-8" }).end(body);
  } catch { res.writeHead(404).end("not found"); }
});
server.listen(port, "127.0.0.1", () => console.log(`fixture http://127.0.0.1:${server.address().port}/`));

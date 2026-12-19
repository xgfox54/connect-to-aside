import { ensureBuild, buildEvidence } from "./ensure-build.mjs";
ensureBuild();
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const root = resolve(".tmp/screenshot-debug");
mkdirSync(root, { recursive: true });
const data = mkdtempSync(join(root, "mcp-data-"));
process.env.CTA_DATA_DIR = data;
const { ConfigStore } = await import("../dist/core/config.js");
const fixture = process.argv[2] ?? "http://127.0.0.1:47811/screenshot.html";
const config = new ConfigStore();
config.update(c => {
  c.http.port = 0;
  c.http.adminPort = 0;
  c.browser.access = "control";
  c.browser.allowedOrigins = [new URL(fixture).origin];
  c.browser.allowedLoopbackPorts = [Number(new URL(fixture).port)];
});
const client = new Client({ name: "screenshot-regression", version: "1" });
const transport = new StdioClientTransport({ command: process.execPath, args: ["dist/cli.js", "stdio"], env: { ...process.env }, stderr: "pipe" });
const rows = [];
const evidenceDir = process.env.CTA_EVIDENCE_DIR ?? "docs/evidence";
let tab;
let failure;
const call = async (name, args) => {
  const result = await client.callTool({ name, arguments: args });
  assert.notEqual(result.isError, true, `${name}: ${result.structuredContent?.error?.code}`);
  return result;
};
const shot = async (label, fullPage) => {
  const start = Date.now();
  const result = await call("browser_screenshot", { targetId: tab.targetId, fullPage });
  assert.equal(result.structuredContent?.status, "succeeded");
  const image = result.content.find(x => x.type === "image");
  const bytes = Buffer.from(image.data, "base64");
  const png = bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a";
  const jpeg = bytes.subarray(0, 3).toString("hex") === "ffd8ff";
  assert.equal(image?.mimeType, png ? "image/png" : jpeg ? "image/jpeg" : "unknown", "MIME type must match the image bytes");
  // Aside CLI 1.26 returned PNG for viewport captures; 2.26 returns JPEG for every capture.
  assert(png || jpeg, "captures are PNG or JPEG");
  const width = png ? bytes.readUInt32BE(16) : null;
  const height = png ? bytes.readUInt32BE(20) : null;
  const artifact = await call("artifact_read", { artifactId: result.structuredContent.artifactId });
  const stored = artifact.content.find(x => x.type === "image");
  assert.equal(stored?.data, image.data);
  assert.equal(stored?.mimeType, image.mimeType);
  rows.push({ label, fullPage, width, height, bytes: bytes.length, elapsedMs: Date.now() - start, artifactExact: true });
  console.log("PASS", JSON.stringify(rows.at(-1)));
  return bytes;
};
try {
  await client.connect(transport);
  tab = (await call("browser_observe", { url: fixture, interactive: false })).structuredContent;
  assert(tab?.targetId);
  for (let i = 0; i < 12; i++) await shot(`repeat-${i}`, i % 2 === 1);
  const before = await shot("before-change", false);
  const observed = (await call("browser_observe", { targetId: tab.targetId, interactive: false })).structuredContent;
  const ref = observed.tree.match(/button "Increment" \[ref=(e\d+)\]/)?.[1];
  assert(ref);
  const changed = await call("browser_act", { targetId: tab.targetId, snapshotId: observed.snapshotId, action: "click", ref, effect: "page_state", clientRequestId: "screenshot-counter-001" });
  assert.equal(changed.structuredContent.status, "succeeded");
  assert(!(await shot("after-change", false)).equals(before), "capture must return fresh pixels");
  const end = await call("browser_act", { targetId: tab.targetId, snapshotId: changed.structuredContent.snapshotId, action: "press", value: "End", effect: "page_state", clientRequestId: "screenshot-scroll-001" });
  assert.equal(end.structuredContent.status, "succeeded");
  const scrolled = await shot("scrolled-viewport", false);
  const full = await shot("scrolled-full-page", true);
  assert((await shot("viewport-after-full-page", false)).equals(scrolled), "full-page capture must preserve scroll position");
  const home = await call("browser_act", { targetId: tab.targetId, snapshotId: end.structuredContent.snapshotId, action: "press", value: "Home", effect: "page_state", clientRequestId: "screenshot-scroll-002" });
  assert.equal(home.structuredContent.status, "succeeded");
  assert(!(await shot("top-viewport", false)).equals(scrolled), "Home must change the visible region");
  const topFull = await shot("top-full-page", true);
  if (!topFull.equals(full)) {
    writeFileSync(join(data, "scrolled-full-page.png"), full);
    writeFileSync(join(data, "top-full-page.png"), topFull);
  }
  assert(topFull.equals(full), "full-page pixels must not depend on the current scroll position");
  mkdirSync(evidenceDir, { recursive: true });
  writeFileSync(join(evidenceDir, `screenshot-viewport.${scrolled[0] === 0xff ? "jpg" : "png"}`), scrolled);
  writeFileSync(join(evidenceDir, `screenshot-full-page.${full[0] === 0xff ? "jpg" : "png"}`), full);
} catch (error) {
  failure = error;
  console.error("FAIL", error.message);
} finally {
  try {
    if (tab?.targetId) {
      const fresh = (await call("browser_observe", { targetId: tab.targetId })).structuredContent;
      await call("browser_act", { targetId: tab.targetId, snapshotId: fresh.snapshotId, action: "close", effect: "page_state", clientRequestId: "screenshot-close-001" });
    }
  } catch (error) { failure ??= error; }
  await client.close();
  mkdirSync(evidenceDir, { recursive: true });
  writeFileSync(join(evidenceDir, "screenshot-fixed.json"), JSON.stringify({ at: new Date().toISOString(), build: buildEvidence(), passed: !failure, captures: rows, error: failure?.message ?? null }, null, 2));
  console.log("DATA", data);
}
process.exitCode = failure ? 1 : 0;

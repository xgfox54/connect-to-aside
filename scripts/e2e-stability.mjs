import { ensureBuild, buildEvidence } from "./ensure-build.mjs";
ensureBuild();
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const base = mkdtempSync(join(tmpdir(), "cta-stability-"));
process.env.CTA_DATA_DIR = join(base, "appdata");
const ws = join(base, "test-workspace");
mkdirSync(ws);
const fixture = process.argv[2] ?? "http://127.0.0.1:47811/index.html";
const durationSeconds = Number(process.argv[3] ?? 3600);
if (!Number.isInteger(durationSeconds) || durationSeconds < 0) throw new Error("duration must be a nonnegative integer number of seconds");
const { Core } = await import("../dist/core/core.js");
const core = new Core();
const project = core.config.addProject(ws, "stability", "full-access");
core.config.update((config) => {
  config.browser.access = "control";
  config.browser.allowedOrigins = ["*"];
  config.browser.allowedLoopbackPorts = [Number(new URL(fixture).port)];
});
const samples = [];
const sample = (phase) => {
  const memory = process.memoryUsage();
  const value = {
    phase, elapsedSeconds: Math.round((Date.now() - startedAt) / 1000),
    rssBytes: memory.rss, heapUsedBytes: memory.heapUsed,
    activeHandles: process._getActiveHandles?.().length ?? null,
    runningJobs: core.runner.list().filter((job) => job.status === "running").length,
    pendingApprovals: core.approvals.list().filter((approval) => approval.status === "pending").length,
    asideReplCalls: core.aside.callCounts.repl ?? 0,
  };
  samples.push(value);
  console.log(JSON.stringify(value));
};
const startedAt = Date.now();
let completedCycles = 0;
let error = null;

try {
  for (let cycle = 1; cycle <= 20; cycle++) {
    const path = `cycle-${cycle}.txt`;
    const original = `cycle ${cycle} original`;
    const next = `cycle ${cycle} patched`;
    const created = await core.fileCreate({ projectId: project.id, path, content: original, clientRequestId: `stability-create-${cycle}` });
    if (created.structured.status !== "succeeded") throw new Error(`create failed in cycle ${cycle}: ${JSON.stringify(created.structured.error)}`);
    const before = await core.files.read(project, path, {});
    const patched = await core.filePatch({ projectId: project.id, path, expectedSha256: before.sha256, newContent: next, clientRequestId: `stability-patch-${cycle}` });
    const after = await core.files.read(project, path, {});
    if (patched.structured.status !== "succeeded" || after.content !== next) throw new Error(`file patch failed in cycle ${cycle}`);
    const opened = await core.browserObserve({ url: fixture });
    if (!opened.tree.includes("connect to aside 테스트 페이지")) throw new Error(`browser observe failed in cycle ${cycle}`);
    const closed = await core.browserAct({ targetId: opened.targetId, snapshotId: opened.snapshotId, action: "close", effect: "page_state", clientRequestId: `stability-close-${cycle}` });
    if (closed.structured.status !== "succeeded" || closed.structured.closed !== true) throw new Error(`browser close failed in cycle ${cycle}`);
    completedCycles++;
    sample(`cycle-${cycle}`);
  }
  while (Date.now() - startedAt < durationSeconds * 1000) {
    await new Promise((resolve) => setTimeout(resolve, Math.min(60_000, durationSeconds * 1000 - (Date.now() - startedAt))));
    const last = await core.files.read(project, "cycle-20.txt", {});
    if (last.content !== "cycle 20 patched") throw new Error("file changed during soak");
    await core.browserTabs();
    sample("soak");
  }
} catch (cause) {
  error = cause instanceof Error ? cause.message : String(cause);
  console.error(error);
} finally {
  await core.aside.close();
  mkdirSync("docs/evidence", { recursive: true });
  writeFileSync("docs/evidence/e2e-stability.json", JSON.stringify({ build: buildEvidence(), at: new Date().toISOString(), durationSeconds, elapsedSeconds: Math.round((Date.now() - startedAt) / 1000), completedCycles, result: error ? "fail" : "pass", error, samples }, null, 2));
}
process.exitCode = error || completedCycles !== 20 ? 1 : 0;

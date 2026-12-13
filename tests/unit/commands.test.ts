import { mkdirSync, writeFileSync } from "node:fs";
import { once } from "node:events";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { sandbox } from "../helpers.js";
import { Core } from "../../src/core/core.js";
import { jobView } from "../../src/commands/runner.js";
import type { Project } from "../../src/core/config.js";
import { checkUrl } from "../../src/adapters/aside/urlPolicy.js";

let core: Core;
let full: Project;
let gated: Project;

beforeAll(() => {
  const { ws } = sandbox();
  core = new Core();
  full = core.config.addProject(ws, "full", "full-access");
  const gatedRoot = join(ws, "gated");
  mkdirSync(gatedRoot);
  gated = core.config.addProject(gatedRoot, "gated", "full-write");
  writeFileSync(join(gatedRoot, "package.json"), JSON.stringify({ scripts: { test: "node -e 0" } }));
});

async function until(fn: () => boolean, ms = 15000) {
  const end = Date.now() + ms;
  while (!fn() && Date.now() < end) await new Promise((r) => setTimeout(r, 100));
}

describe("commands", () => {
  it.each([
    { cursor: 0, maxChars: 2, text: "a", next: 1 },
    { cursor: 1, maxChars: 1, text: "😀", next: 3 },
    { cursor: 2, maxChars: 2, text: "😀", next: 3 },
    { cursor: 0, maxChars: 3, text: "a😀", next: 3 },
  ])("preserves Unicode output at cursor $cursor with maxChars $maxChars", async ({ cursor, maxChars, text, next }) => {
    const started = await core.commandStart({ projectId: full.id, argv: ["node", "-e", "process.stdout.write('a😀b');process.stderr.write('a😀b')"], clientRequestId: `cmd-unicode-${cursor}-${maxChars}` });
    const jobId = started.structured.jobId;
    if (typeof jobId !== "string") throw new Error("fixture did not start");
    const job = core.runner.get(jobId);
    await job.done;
    expect(job.status).toBe("succeeded");
    const first = jobView(job, { stdoutCursor: cursor, stderrCursor: cursor, maxChars });
    expect(first).toMatchObject({ stdout: text, stderr: text, stdoutNextCursor: next, stderrNextCursor: next, stdoutMore: true, stderrMore: true, outputDroppedBeforeCursor: false });
    const rest = jobView(job, { stdoutCursor: first.stdoutNextCursor, stderrCursor: first.stderrNextCursor, maxChars: 100 });
    expect(rest).toMatchObject({ stdout: next === 1 ? "😀b" : "b", stderr: next === 1 ? "😀b" : "b", stdoutNextCursor: 4, stderrNextCursor: 4, stdoutMore: false, stderrMore: false });
  });

  it("drops a whole surrogate pair when the retained output limit cuts through it", async () => {
    const max = 4 * 1024 * 1024;
    const started = await core.commandStart({ projectId: full.id, argv: ["node", "-e", "process.stdout.write('😀'+'a'.repeat(4*1024*1024-1))"], clientRequestId: "cmd-unicode-retained" });
    const jobId = started.structured.jobId;
    if (typeof jobId !== "string") throw new Error("fixture did not start");
    const job = core.runner.get(jobId);
    await job.done;
    expect(job.status).toBe("succeeded");
    const first = jobView(job, { stdoutCursor: 0, maxChars: 2 });
    expect(first).toMatchObject({ stdout: "aa", stdoutNextCursor: 4, stdoutMore: true, outputDroppedBeforeCursor: true });
    const tail = jobView(job, { stdoutCursor: max - 1, maxChars: 2 });
    expect(tail).toMatchObject({ stdout: "aa", stdoutNextCursor: max + 1, stdoutMore: false, outputDroppedBeforeCursor: false });
    expect(job.stdout.total).toBe(max + 1);
  });

  it("runs a program in full-access mode and reports exit code and output", async () => {
    const s = await core.commandStart({ projectId: full.id, argv: ["node", "-e", "console.log('한글 출력'); process.exit(3)"], clientRequestId: "cmd-00001" });
    expect(s.structured.status).toBe("running");
    const w = await core.commandWait(s.structured.jobId as string, 20, {});
    const job = w.job as { status: string; exitCode: number; stdout: string };
    expect(job.status).toBe("failed");
    expect(job.exitCode).toBe(3);
    expect(job.stdout).toContain("한글 출력");
  });

  it("runs a PowerShell script", async () => {
    const s = await core.commandStart({ projectId: full.id, shell: "powershell", script: "Write-Output ('합계=' + (1+2))", clientRequestId: "cmd-00002" });
    const w = await core.commandWait(s.structured.jobId as string, 25, {});
    expect((w.job as { stdout: string }).stdout).toContain("합계=3");
  });

  it("cancels both the parent and an observed running child", async () => {
    // Given a process that reports its child's PID only after the child spawns.
    const script = "const c=require('child_process').spawn(process.execPath,['-e','setTimeout(()=>{},60000)'],{stdio:'ignore'});c.once('spawn',()=>console.log('CHILD:'+c.pid));setTimeout(()=>{},60000)";
    const result = await core.commandStart({ projectId: full.id, argv: ["node", "-e", script], clientRequestId: "cmd-00003" });
    const jobId = result.structured.jobId;
    if (typeof jobId !== "string") throw new Error("fixture did not start");
    const job = core.runner.get(jobId);
    try {
      const stdout = job.child?.stdout;
      if (!stdout) throw new Error("fixture stdout missing");
      while (!/CHILD:([0-9]+)/.test(job.stdout.read(0, 2000).text)) await once(stdout, "data", { signal: AbortSignal.timeout(5000) });
      const childPid = Number(/CHILD:([0-9]+)/.exec(job.stdout.read(0, 2000).text)?.[1]);
      expect(childPid).toBeGreaterThan(0);
      expect(() => process.kill(childPid, 0)).not.toThrow();
      // When the tree is cancelled after the child demonstrably exists.
      await core.runner.cancel(jobId);
      // Then both processes are gone.
      expect(job.status).toBe("cancelled");
      const parentPid = job.pid;
      if (parentPid === null) throw new Error("fixture parent PID missing");
      expect(() => process.kill(parentPid, 0)).toThrow();
      expect(() => process.kill(childPid, 0)).toThrow();
    } finally {
      await core.runner.cancel(jobId);
    }
  });

  it("keeps a command running across polls then enforces its deadline", async () => {
    // Given a one-second deadline for a process that would run for a minute.
    const result = await core.commandStart({ projectId: full.id, argv: ["node", "-e", "setTimeout(()=>{},60000)"], timeoutSeconds: 1, clientRequestId: "cmd-timeout-01" });
    const jobId = result.structured.jobId;
    if (typeof jobId !== "string") throw new Error("fixture did not start");
    try {
      expect((await core.commandWait(jobId, 0, {})).job).toMatchObject({ status: "running" });
      expect((await core.commandWait(jobId, 0, {})).job).toMatchObject({ status: "running" });
      // When waiting through its deadline.
      await core.runner.get(jobId).done;
      // Then polling reports a real timeout.
      expect((await core.commandWait(jobId, 0, {})).job).toMatchObject({ status: "timed_out" });
    } finally {
      await core.runner.cancel(jobId);
    }
  });

  it("waits for local approval, runs after approval, and refuses a changed manifest", async () => {
    const s = await core.commandStart({ projectId: gated.id, argv: ["node", "-e", "console.log('approved-run')"], clientRequestId: "cmd-00004" });
    expect(s.structured.status).toBe("awaiting_approval");
    const opId = s.structured.operationId as string;
    core.approvals.decide(s.structured.approvalId as string, "approved");
    await until(() => core.receipts.get(opId)?.status === "succeeded");
    expect(core.receipts.get(opId)?.status).toBe("succeeded");

    const t = await core.commandStart({ projectId: gated.id, argv: ["npm", "test"], clientRequestId: "cmd-00005" });
    writeFileSync(join(core.config.project(gated.id).root, "package.json"), JSON.stringify({ scripts: { test: "node -e \"console.log('changed')\"" } }));
    core.approvals.decide(t.structured.approvalId as string, "approved");
    const op2 = t.structured.operationId as string;
    await until(() => core.receipts.get(op2)?.status !== "awaiting_approval");
    expect(core.receipts.get(op2)?.error?.code).toBe("APPROVAL_SCOPE_MISMATCH");
  });

  it("expires unanswered approvals", async () => {
    const s = await core.commandStart({ projectId: gated.id, argv: ["node", "-v"], clientRequestId: "cmd-00006" });
    const a = core.approvals.get(s.structured.approvalId as string);
    a.expiresAt = new Date(Date.now() - 1000).toISOString();
    expect(core.approvals.get(a.id).status).toBe("expired");
    expect(core.receipts.get(s.structured.operationId as string)?.status).toBe("cancelled");
  });
});

describe("browser url policy", () => {
  const policy = { allowedOrigins: ["*"], allowedLoopbackPorts: [5173], bridgePorts: [47900, 47901] };
  it.each([
    ["file:///C:/Windows/win.ini", "URL_SCHEME_BLOCKED"],
    ["javascript:alert(1)", "URL_SCHEME_BLOCKED"],
    ["http://169.254.169.254/latest", "URL_BLOCKED"],
    ["http://127.0.0.1:47901/", "URL_BLOCKED"],
    ["http://localhost:8080/", "LOOPBACK_PORT_NOT_ALLOWED"],
  ])("blocks %s", (url, code) => {
    expect(() => checkUrl(url, policy)).toThrow(expect.objectContaining({ code }));
  });
  it("allows approved dev port and https sites", () => {
    expect(checkUrl("http://localhost:5173/app", policy).port).toBe("5173");
    expect(checkUrl("https://example.com/", { ...policy, allowedOrigins: ["https://example.com"] }).host).toBe("example.com");
    expect(() => checkUrl("https://evil.example/", { ...policy, allowedOrigins: ["https://example.com"] })).toThrow(expect.objectContaining({ code: "ORIGIN_NOT_ALLOWED" }));
  });
});

import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { sandbox } from "../helpers.js";
import { Core } from "../../src/core/core.js";
import { effectiveProject, type Project } from "../../src/core/config.js";
import { redactSecrets } from "../../src/commands/runner.js";

let core: Core;
let full: Project;
let n = 0;
const id = () => "host-" + String(++n).padStart(6, "0");
const S = (o: { structured: Record<string, unknown> }) => o.structured as Record<string, any>;

beforeAll(() => {
  const { ws } = sandbox();
  core = new Core();
  full = core.config.addProject(ws, "full", "full-access");
});

async function waitDone(jobId: string) {
  for (let i = 0; i < 10; i++) {
    const w = (await core.commandWait(jobId, 20, {})).job as Record<string, any>;
    if (w.status !== "running") return w;
  }
  throw new Error("job did not finish");
}

describe("interactive and long-running commands", () => {
  it("feeds stdin line by line and closes it with eof", async () => {
    const s = await core.commandStart({ projectId: full.id, argv: ["node", "-e", "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>console.log('got:'+d.toUpperCase()))"], stdin: true, clientRequestId: id() });
    expect(S(s)).toMatchObject({ status: "running", stdinOpen: true });
    expect(S(await core.commandInput({ jobId: S(s).jobId, data: "한글 abc\n", clientRequestId: id() })).status).toBe("succeeded");
    expect(S(await core.commandInput({ jobId: S(s).jobId, eof: true, clientRequestId: id() })).stdinOpen).toBe(false);
    const job = await waitDone(S(s).jobId);
    expect(job.stdout).toContain("got:한글 ABC");
    const late = await core.commandInput({ jobId: S(s).jobId, data: "x", clientRequestId: id() });
    expect((S(late).error as { code: string }).code).toBe("JOB_NOT_RUNNING");
  });

  it("refuses input to a job started without stdin", async () => {
    const s = await core.commandStart({ projectId: full.id, argv: ["node", "-e", "setTimeout(()=>{},3000)"], clientRequestId: id() });
    expect((S(await core.commandInput({ jobId: S(s).jobId, data: "x", clientRequestId: id() })).error as { code: string }).code).toBe("STDIN_CLOSED");
    await core.runner.cancel(S(s).jobId);
  });

  it("passes Korean, spaces, quotes and parentheses through argv unchanged", async () => {
    const arg = '한글 인자 (괄호) "따옴표" & 기호';
    const s = await core.commandStart({ projectId: full.id, argv: ["node", "-e", "console.log(JSON.stringify(process.argv[1]))", arg], clientRequestId: id() });
    expect(JSON.parse((await waitDone(S(s).jobId)).stdout.trim())).toBe(arg);
  });

  it("masks credential shapes in output", async () => {
    // fixture values only; they exist to prove that output masking works
    const s = await core.commandStart({ projectId: full.id, argv: ["node", "-e", "console.log('api_key=abcdef123456 and ghp_' + 'a'.repeat(36) + ' ok')"], clientRequestId: id() }); // gitleaks:allow
    const job = await waitDone(S(s).jobId);
    expect(job.stdout).not.toContain("abcdef123456");
    expect(job.stdout).toContain("[REDACTED]");
    expect(job.stdout).toContain(" ok");
    expect(job.redactedSecrets).toBe(2);
    expect(redactSecrets("nothing secret here").count).toBe(0);
  });

  it("runs a dev server without deadline, reports who owns its port, and stops only that job", async () => {
    const s = await core.commandStart({
      projectId: full.id,
      argv: ["node", "-e", "const s=require('http').createServer((q,r)=>r.end('ok')).listen(0,'127.0.0.1',()=>console.log('PORT='+s.address().port))"],
      longRunning: true,
      clientRequestId: id(),
    });
    expect(S(s).timeoutMs).toBeNull();
    let port = 0;
    for (let i = 0; i < 50 && !port; i++) {
      const w = (await core.commandWait(S(s).jobId, 1, {})).job as Record<string, any>;
      port = Number(/PORT=(\d+)/.exec(w.stdout)?.[1] ?? 0);
    }
    expect(port).toBeGreaterThan(0);
    expect(await (await fetch("http://127.0.0.1:" + port)).text()).toBe("ok");
    const pl = await core.processList({ port });
    expect(pl.listening).toBe(true);
    const owner = (pl.listeners as { pid: number; process: { bridgeJobId: string | null } | null }[])[0];
    expect(owner?.process?.bridgeJobId).toBe(S(s).jobId);
    expect(JSON.stringify(pl)).not.toMatch(/createServer/);
    const listed = core.commandList().jobs as { jobId: string; longRunning: boolean }[];
    expect(listed.find((j) => j.jobId === S(s).jobId)?.longRunning).toBe(true);
    await core.runner.cancel(S(s).jobId);
    expect((await core.processList({ port })).listening).toBe(false);
  }, 60_000);
});

describe("time-limited Full command access", () => {
  it("runs immediately while the grant is active and needs approval after it expires", async () => {
    mkdirSync(join(full.root, "timed"));
    const p = core.config.addProject(join(full.root, "timed"), "timed", "full-write");
    core.config.update((c) => {
      const x = c.projects.find((q) => q.id === p.id);
      if (x) x.permissions.commandsFullUntil = new Date(Date.now() + 60_000).toISOString();
    });
    expect(effectiveProject(core.config.get().projects.find((q) => q.id === p.id) as Project).permissions.commands).toBe("full");
    const now = await core.commandStart({ projectId: p.id, argv: ["node", "-e", "0"], clientRequestId: id() });
    expect(S(now).status).toBe("running");
    core.config.update((c) => {
      const x = c.projects.find((q) => q.id === p.id);
      if (x) x.permissions.commandsFullUntil = new Date(Date.now() - 1000).toISOString();
    });
    const later = await core.commandStart({ projectId: p.id, argv: ["node", "-e", "0"], clientRequestId: id() });
    expect(S(later).status).toBe("awaiting_approval");
    expect((core.projectList().projects as { projectId: string; permissions: { commands: string } }[]).find((x) => x.projectId === p.id)?.permissions.commands).toBe("approve");
  });
});

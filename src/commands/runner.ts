import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import { delimiter, extname, isAbsolute, join } from "node:path";
import { fileURLToPath } from "node:url";
import { BridgeError, newId, nowIso } from "../core/util.js";

export type ShellMode = "none" | "powershell" | "cmd";
export type JobStatus = "running" | "succeeded" | "failed" | "cancelled" | "timed_out" | "unknown";

export interface CommandSpec {
  argv: string[];
  shell: ShellMode;
  script: string | null;
  cwdAbs: string;
  cwdRel: string;
  timeoutMs: number;
  env: Record<string, string>;
  stdin?: boolean | undefined;
}

class OutputBuffer {
  private data = "";
  private dropped = 0;
  constructor(private readonly max = 4 * 1024 * 1024) {}
  append(chunk: string): void {
    this.data += chunk;
    if (this.data.length > this.max) {
      let cut = this.data.length - this.max;
      if (this.splitsPair(cut)) cut++;
      this.data = this.data.slice(cut);
      this.dropped += cut;
    }
  }
  get total(): number {
    return this.dropped + this.data.length;
  }
  private splitsPair(offset: number): boolean {
    const before = this.data.charCodeAt(offset - 1);
    const after = this.data.charCodeAt(offset);
    return before >= 0xd800 && before <= 0xdbff && after >= 0xdc00 && after <= 0xdfff;
  }
  read(cursor: number, maxChars: number): { text: string; nextCursor: number; droppedBeforeCursor: boolean; more: boolean } {
    let start = Math.max(cursor, this.dropped) - this.dropped;
    if (this.splitsPair(start)) start--;
    let end = start + Math.max(2, maxChars);
    if (this.splitsPair(end)) end--;
    const text = this.data.slice(start, end);
    const next = this.dropped + start + text.length;
    return { text, nextCursor: next, droppedBeforeCursor: cursor < this.dropped, more: next < this.total };
  }
}

export interface Job {
  id: string;
  operationId: string;
  projectId: string;
  display: { argv: string[]; shell: ShellMode; script: string | null; cwd: string };
  status: JobStatus;
  exitCode: number | null;
  signal: string | null;
  pid: number | null;
  startedAt: string;
  endedAt: string | null;
  timeoutMs: number;
  stdout: OutputBuffer;
  stderr: OutputBuffer;
  child: ChildProcess | null;
  done: Promise<void>;
  cancelRequested: boolean;
  stdinOpen: boolean;
}

export function resolveExecutable(cmd: string, cwd: string, env: Record<string, string>): string {
  const exts = (env.PATHEXT ?? ".COM;.EXE;.BAT;.CMD").split(";").filter(Boolean);
  const hasExt = extname(cmd) !== "";
  const candidates = (base: string) => (hasExt ? [base] : exts.map((e) => base + e.toLowerCase()));
  const isFile = (p: string) => existsSync(p) && statSync(p).isFile();
  if (isAbsolute(cmd) || cmd.includes("/") || cmd.includes("\\")) {
    const base = isAbsolute(cmd) ? cmd : join(cwd, cmd);
    const hit = [base, ...candidates(base)].find(isFile);
    if (hit) return hit;
    throw new BridgeError("EXECUTABLE_NOT_FOUND", `'${cmd}' was not found`);
  }
  for (const dir of (env.PATH ?? env.Path ?? "").split(delimiter).filter(Boolean)) {
    const hit = candidates(join(dir, cmd)).find(isFile);
    if (hit) return hit;
  }
  throw new BridgeError("EXECUTABLE_NOT_FOUND", `'${cmd}' was not found on PATH`);
}

const BATCH_UNSAFE = /[&|<>^%"\r\n!]/;

export function buildSpawn(spec: CommandSpec): { file: string; args: string[]; verbatim: boolean } {
  const sysRoot = spec.env.SystemRoot ?? spec.env.SYSTEMROOT ?? "C:\\Windows";
  if (spec.shell === "powershell") {
    const script = `[Console]::OutputEncoding=[Text.Encoding]::UTF8; $OutputEncoding=[Text.Encoding]::UTF8; ${spec.script ?? ""}`;
    return {
      file: join(sysRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe"),
      args: ["-NoLogo", "-NoProfile", "-NonInteractive", "-EncodedCommand", Buffer.from(script, "utf16le").toString("base64")],
      verbatim: false,
    };
  }
  if (spec.shell === "cmd") {
    return { file: join(sysRoot, "System32", "cmd.exe"), args: ["/d", "/s", "/c", `"chcp 65001>nul & ${spec.script ?? ""}"`], verbatim: true };
  }
  const [cmd, ...rest] = spec.argv;
  if (!cmd) throw new BridgeError("COMMAND_INVALID", "argv must contain the executable");
  const exe = resolveExecutable(cmd, spec.cwdAbs, spec.env);
  if (/\.(cmd|bat)$/i.test(exe)) {
    const bad = rest.find((a) => BATCH_UNSAFE.test(a));
    if (bad !== undefined) throw new BridgeError("UNSAFE_BATCH_ARGUMENT", `argument '${bad}' contains cmd.exe metacharacters; use shell:"cmd" with an explicit script instead`);
    const quote = (s: string) => (/[\s]/.test(s) || s === "" ? `"${s}"` : s);
    return { file: join(sysRoot, "System32", "cmd.exe"), args: ["/d", "/s", "/c", `"${[quote(exe), ...rest.map(quote)].join(" ")}"`], verbatim: true };
  }
  return { file: exe, args: rest, verbatim: false };
}

export class CommandRunner {
  private readonly jobs = new Map<string, Job>();

  start(operationId: string, projectId: string, spec: CommandSpec): Job {
    const launch = buildSpawn(spec);
    const job: Job = {
      id: newId("job"),
      operationId,
      projectId,
      display: { argv: spec.argv, shell: spec.shell, script: spec.script, cwd: spec.cwdRel || "." },
      status: "running",
      exitCode: null,
      signal: null,
      pid: null,
      startedAt: nowIso(),
      endedAt: null,
      timeoutMs: spec.timeoutMs,
      stdout: new OutputBuffer(),
      stderr: new OutputBuffer(),
      child: null,
      done: Promise.resolve(),
      cancelRequested: false,
      stdinOpen: !!spec.stdin,
    };
    const guarded = process.platform === "win32";
    const guardian = fileURLToPath(new URL("./guardian.js", import.meta.url));
    const guardianSource = existsSync(guardian) ? guardian : fileURLToPath(new URL("./guardian.ts", import.meta.url));
    const child = guarded
      ? spawn(process.execPath, [guardianSource], { cwd: spec.cwdAbs, env: spec.env, windowsHide: true, detached: true, stdio: [spec.stdin ? "pipe" : "ignore", "pipe", "pipe", "ipc"] })
      : spawn(launch.file, launch.args, { cwd: spec.cwdAbs, env: spec.env, windowsHide: true, shell: false, windowsVerbatimArguments: launch.verbatim, stdio: [spec.stdin ? "pipe" : "ignore", "pipe", "pipe"] });
    if (guarded) child.send({ file: launch.file, args: launch.args, verbatim: launch.verbatim, stdin: !!spec.stdin }, error => { if (error) child.kill(); });
    job.child = child;
    job.pid = child.pid ?? null;
    child.stdout?.setEncoding("utf8").on("data", (d: string) => job.stdout.append(d));
    child.stderr?.setEncoding("utf8").on("data", (d: string) => job.stderr.append(d));
    child.stdin?.on("error", () => {
      job.stdinOpen = false;
    });
    const timer =
      spec.timeoutMs > 0
        ? setTimeout(() => {
            if (job.status === "running") {
              job.status = "timed_out";
              void this.killTree(job);
            }
          }, spec.timeoutMs)
        : undefined;
    job.done = new Promise<void>((resolve) => {
      const finish = (code: number | null, signal: NodeJS.Signals | null, spawnError?: Error) => {
        clearTimeout(timer);
        job.stdinOpen = false;
        if (job.endedAt) return resolve();
        job.exitCode = code;
        job.signal = signal;
        job.endedAt = nowIso();
        if (spawnError) {
          job.status = "failed";
          job.stderr.append(`\n[connect-to-aside] spawn error: ${spawnError.message}\n`);
        } else if (job.status === "running") {
          job.status = job.cancelRequested ? "cancelled" : code === 0 ? "succeeded" : "failed";
        }
        resolve();
      };
      child.once("error", (err) => finish(null, null, err));
      child.once("close", (code, signal) => finish(code, signal));
    });
    this.prune();
    this.jobs.set(job.id, job);
    return job;
  }

  /** Forget finished jobs beyond the newest 50 so output buffers (up to 4 MB per stream) do not accumulate. */
  private prune(): void {
    const finished = this.list().filter((j) => j.status !== "running").sort((a, b) => (b.endedAt ?? "").localeCompare(a.endedAt ?? ""));
    for (const j of finished.slice(50)) this.jobs.delete(j.id);
  }

  async input(jobId: string, data: string, eof: boolean): Promise<{ bytes: number; stdinOpen: boolean }> {
    const job = this.get(jobId);
    if (job.status !== "running") throw new BridgeError("JOB_NOT_RUNNING", `job is ${job.status}`);
    const stdin = job.child?.stdin;
    if (!stdin || !job.stdinOpen) throw new BridgeError("STDIN_CLOSED", "this job has no open stdin (start it with stdin:true; after eof it is closed)");
    const bytes = Buffer.byteLength(data, "utf8");
    if (bytes) await new Promise<void>((resolve, reject) => stdin.write(data, "utf8", (err) => (err ? reject(new BridgeError("STDIN_WRITE_FAILED", err.message)) : resolve())));
    if (eof) {
      job.stdinOpen = false;
      stdin.end();
    }
    return { bytes, stdinOpen: job.stdinOpen };
  }

  get(jobId: string): Job {
    const j = this.jobs.get(jobId);
    if (!j) throw new BridgeError("JOB_NOT_FOUND", `unknown jobId '${jobId}' (jobs do not survive a bridge restart)`);
    return j;
  }

  list(): Job[] {
    return [...this.jobs.values()];
  }

  async cancel(jobId: string): Promise<Job> {
    const job = this.get(jobId);
    if (job.status !== "running") return job;
    job.cancelRequested = true;
    job.status = "cancelled";
    await this.killTree(job);
    await Promise.race([job.done, new Promise((r) => setTimeout(r, 5000))]);
    return job;
  }

  async cancelAll(): Promise<number> {
    const running = this.list().filter((j) => j.status === "running");
    await Promise.all(running.map((j) => this.cancel(j.id)));
    return running.length;
  }

  private killTree(job: Job): Promise<void> {
    if (!job.pid) return Promise.resolve();
    return new Promise((resolve) => {
      const k = spawn("taskkill.exe", ["/PID", String(job.pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" });
      k.once("close", () => resolve());
      k.once("error", () => {
        job.child?.kill();
        resolve();
      });
    });
  }
}

const SECRET_PATTERNS: RegExp[] = [
  /\b(sk-(?:proj-|ant-)?[A-Za-z0-9_-]{16,})/g,
  /\b(gh[pousr]_[A-Za-z0-9]{20,})/g,
  /\b(github_pat_[A-Za-z0-9_]{20,})/g,
  /\b(glpat-[A-Za-z0-9_-]{16,})/g,
  /\b(xox[abprs]-[A-Za-z0-9-]{10,})/g,
  /\b(AKIA[0-9A-Z]{16})\b/g,
  /\b(AIza[0-9A-Za-z_-]{30,})/g,
  /(-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----)/g,
  /\b(?:Bearer|Basic)\s+([A-Za-z0-9._~+/=-]{16,})/gi,
  /\b(?:password|passwd|pwd|secret|token|api[_-]?key|access[_-]?key|client[_-]?secret)\s*[:=]\s*["']?([^\s"',;]{6,})/gi,
];

/** Mask common credential shapes in command output. Pattern based: it reduces accidental exposure, it is not a guarantee. */
export function redactSecrets(text: string): { text: string; count: number } {
  let count = 0;
  let out = text;
  for (const re of SECRET_PATTERNS) {
    out = out.replace(re, (m: string, secret: string) => {
      count++;
      return m.replace(secret, "[REDACTED]");
    });
  }
  return { text: out, count };
}

export function jobView(job: Job, cursors: { stdoutCursor?: number | undefined; stderrCursor?: number | undefined; maxChars?: number | undefined } = {}) {
  const max = Math.min(cursors.maxChars ?? 20_000, 100_000);
  const out = job.stdout.read(cursors.stdoutCursor ?? 0, max);
  const err = job.stderr.read(cursors.stderrCursor ?? 0, max);
  const so = redactSecrets(out.text);
  const se = redactSecrets(err.text);
  return {
    jobId: job.id,
    operationId: job.operationId,
    projectId: job.projectId,
    command: job.display,
    status: job.status,
    exitCode: job.exitCode,
    pid: job.pid,
    startedAt: job.startedAt,
    endedAt: job.endedAt,
    timeoutMs: job.timeoutMs || null,
    stdinOpen: job.stdinOpen,
    isolation: "confirmed_host",
    isolationNote: "runs as your Windows user with that user's file and network access; cwd does not sandbox it",
    stdout: so.text,
    stdoutNextCursor: out.nextCursor,
    stdoutMore: out.more,
    stderr: se.text,
    stderrNextCursor: err.nextCursor,
    stderrMore: err.more,
    outputDroppedBeforeCursor: out.droppedBeforeCursor || err.droppedBeforeCursor,
    cursorUnit: "UTF-16 code units of decoded UTF-8 text; surrogate pairs stay whole, cursors inside a pair restart at its beginning, maxChars is at least 2",
    redactedSecrets: so.count + se.count,
  };
}

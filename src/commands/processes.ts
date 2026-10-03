import { execFile } from "node:child_process";
import { join } from "node:path";
import { BridgeError } from "../core/util.js";

export interface HostProcess {
  pid: number;
  parentPid: number;
  name: string;
  path: string | null;
  createdAt: string | null;
}

export interface Listener {
  port: number;
  address: string;
  pid: number;
}

function powershell(script: string, timeoutMs = 20_000): Promise<string> {
  const sysRoot = process.env.SystemRoot ?? "C:\\Windows";
  const exe = join(sysRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
  const encoded = Buffer.from("$ProgressPreference='SilentlyContinue'; [Console]::OutputEncoding=[Text.Encoding]::UTF8; " + script, "utf16le").toString("base64");
  return new Promise((resolve, reject) => {
    execFile(exe, ["-NoLogo", "-NoProfile", "-NonInteractive", "-EncodedCommand", encoded], { windowsHide: true, timeout: timeoutMs, maxBuffer: 32 * 1024 * 1024, encoding: "utf8" }, (err, stdout, stderr) => {
      if (err) reject(new BridgeError("HOST_QUERY_FAILED", (stderr || err.message).slice(0, 500)));
      else resolve(stdout);
    });
  });
}

const asArray = <T>(v: T | T[] | null | undefined): T[] => (v == null ? [] : Array.isArray(v) ? v : [v]);

export async function listProcesses(): Promise<HostProcess[]> {
  const out = await powershell("Get-CimInstance Win32_Process | ForEach-Object { [pscustomobject]@{ p=$_.ProcessId; pp=$_.ParentProcessId; n=$_.Name; x=$_.ExecutablePath; c=if ($_.CreationDate) { $_.CreationDate.ToUniversalTime().ToString('o') } else { $null } } } | ConvertTo-Json -Compress");
  return asArray(JSON.parse(out || "[]") as { p: number; pp: number; n: string; x: string | null; c: string | null }[]).map((r) => ({ pid: r.p, parentPid: r.pp, name: r.n, path: r.x ?? null, createdAt: r.c ?? null }));
}

export async function listListeners(port?: number): Promise<Listener[]> {
  const filter = port ? " -LocalPort " + Math.trunc(port) : "";
  // Get-NetTCPConnection reports "no match" as a failure exit code even with SilentlyContinue; an empty result is valid here.
  const out = await powershell("Get-NetTCPConnection -State Listen" + filter + " -ErrorAction SilentlyContinue | ForEach-Object { [pscustomobject]@{ port=$_.LocalPort; a=$_.LocalAddress; p=$_.OwningProcess } } | ConvertTo-Json -Compress; exit 0");
  return asArray(JSON.parse(out.trim() || "[]") as { port: number; a: string; p: number }[]).map((r) => ({ port: r.port, address: r.a, pid: r.p }));
}

/** pid -> jobId for every process that descends from a job the bridge started (parent links checked against creation time to resist PID reuse). */
export function jobTree(processes: HostProcess[], roots: { pid: number; jobId: string; startedAt: string }[]): Map<number, string> {
  const byParent = new Map<number, HostProcess[]>();
  for (const p of processes) byParent.set(p.parentPid, [...(byParent.get(p.parentPid) ?? []), p]);
  const owned = new Map<number, string>();
  for (const root of roots) {
    const rootProc = processes.find((p) => p.pid === root.pid);
    if (!rootProc || (rootProc.createdAt && Date.parse(rootProc.createdAt) < Date.parse(root.startedAt) - 5000)) continue;
    const stack = [rootProc];
    while (stack.length) {
      const cur = stack.pop() as HostProcess;
      if (owned.has(cur.pid)) continue;
      owned.set(cur.pid, root.jobId);
      for (const child of byParent.get(cur.pid) ?? []) {
        if (cur.createdAt && child.createdAt && Date.parse(child.createdAt) < Date.parse(cur.createdAt)) continue;
        stack.push(child);
      }
    }
  }
  return owned;
}

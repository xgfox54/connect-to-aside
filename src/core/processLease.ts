import { createHash } from "node:crypto";
import { mkdirSync, realpathSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { z } from "zod";
import { appDataDir, dataPath } from "./appdata.js";
import { readJson, writeJsonAtomic } from "./store.js";
import { BridgeError } from "./util.js";

export function processAlive(pid: number): boolean {
  try { process.kill(pid, 0); return true; }
  catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ESRCH") return false;
    return true;
  }
}

/** The kernel releases these leases after a crash; PID files are metadata only. */
export async function acquireProcessLease(role: "core" | "update"): Promise<() => Promise<void>> {
  mkdirSync(appDataDir(), { recursive: true });
  const root = realpathSync(appDataDir());
  const identity = process.platform === "win32" ? root.toLowerCase() : root;
  const digest = createHash("sha256").update(identity + ":" + role).digest("hex");
  const server = createServer(socket => socket.destroy());
  await new Promise<void>((resolve, reject) => {
    server.once("error", error => reject(new BridgeError(
      "code" in error && error.code === "EADDRINUSE" ? "PROCESS_LEASE_BUSY" : "PROCESS_LEASE_FAILED",
      "Another bridge process or update owns this data directory, or its lock is unavailable.",
    )));
    if (process.platform === "win32") server.listen({ path: "\\\\.\\pipe\\connect-to-aside-" + digest, exclusive: true }, resolve);
    else server.listen({ host: "127.0.0.1", port: 20000 + Number.parseInt(digest.slice(0, 8), 16) % 40000, exclusive: true }, resolve);
  });
  return () => new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
}

const ownerSchema = z.object({ pid: z.number().int().positive(), instanceId: z.string().optional() });

export function legacyCoreAlive(): boolean {
  const owner = ownerSchema.safeParse(readJson<unknown>(dataPath("core.lock"), null));
  return owner.success && owner.data.instanceId === undefined && processAlive(owner.data.pid);
}

export async function acquireCoreLease(mode: string): Promise<void> {
  const releaseStartup = await acquireProcessLease("update");
  try {
    const releaseCore = await acquireProcessLease("core");
    try {
      if (legacyCoreAlive()) throw new BridgeError("PROCESS_LEASE_BUSY", "An earlier bridge version is still running.");
      const file = dataPath("core.lock");
      const runtimeFile = dataPath("runtime.json");
      writeJsonAtomic(file, { pid: process.pid, mode, startedAt: new Date().toISOString(), instanceId: createHash("sha256").update(String(process.hrtime.bigint())).digest("hex") });
      rmSync(runtimeFile, { force: true });
      process.once("exit", () => {
        rmSync(file, { force: true });
        rmSync(runtimeFile, { force: true });
      });
    } catch (error) { await releaseCore(); throw error; }
  } finally { await releaseStartup(); }
}

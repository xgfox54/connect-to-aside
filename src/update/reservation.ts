import { readFileSync } from "node:fs";
import { z } from "zod";
import { dataPath } from "../core/appdata.js";
import { acquireProcessLease, legacyCoreAlive } from "../core/processLease.js";
import { readJson } from "../core/store.js";
import { BridgeError } from "../core/util.js";

export async function reserveUpdate(): Promise<() => Promise<void>> {
  const releaseUpdate = await acquireProcessLease("update");
  try {
    let running = legacyCoreAlive();
    try { const releaseProbe = await acquireProcessLease("core"); await releaseProbe(); }
    catch (error) {
      if (!(error instanceof BridgeError) || error.code !== "PROCESS_LEASE_BUSY") throw error;
      running = true;
    }
    if (!running) return releaseUpdate;
    const runtime = z.object({ adminPort: z.number().int().min(1).max(65535) }).parse(readJson<unknown>(dataPath("runtime.json"), null));
    const token = readFileSync(dataPath("admin-token"), "utf8").trim();
    const request = async (action: "prepare" | "release") => {
      const result = await fetch(`http://127.0.0.1:${runtime.adminPort}/api/update/${action}`, {
        method: "POST", headers: { "X-CTA-Admin": token, "Content-Type": "application/json" },
        body: JSON.stringify({ ownerPid: process.pid }), signal: AbortSignal.timeout(10000),
      });
      if (!result.ok) throw new BridgeError("UPDATE_RESERVATION_FAILED", "The bridge could not reserve the update.");
      return result.json();
    };
    const prepared = z.object({ prepared: z.boolean() }).parse(await request("prepare"));
    if (!prepared.prepared) throw new BridgeError("UPDATE_BUSY", "Bridge work is active; installation has been postponed.");
    return async () => {
      try { await request("release"); }
      catch (error) { if (!(error instanceof Error)) throw error; }
      finally { await releaseUpdate(); }
    };
  } catch (error) { await releaseUpdate(); throw error; }
}

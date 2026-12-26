import { appendFileSync, mkdirSync, readdirSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { dataPath } from "./appdata.js";
import { VERSION } from "./version.js";

const KEEP_DAYS = 14;
let cleaned = false;

/** Error name, message and stack, shortened. Messages from this bridge do not contain credentials. */
export function errorDetail(error: unknown): Record<string, string> {
  if (error instanceof Error) return { name: error.name, message: error.message.slice(0, 2000), stack: (error.stack ?? "").slice(0, 4000) };
  return { message: String(error).slice(0, 2000) };
}

/**
 * Appends one line to logs/bridge-YYYY-MM-DD.jsonl in the data directory: start, shutdown reason, exit code and
 * uncaught errors. Under Secure Tunnel the bridge's own stderr is not kept anywhere, so without this file an exit
 * leaves no trace. Logging failures are ignored so that a full disk cannot stop the bridge.
 */
export function bridgeLog(event: string, detail: Record<string, unknown> = {}): void {
  try {
    const dir = dataPath("logs");
    mkdirSync(dir, { recursive: true });
    if (!cleaned) {
      cleaned = true;
      const cutoff = Date.now() - KEEP_DAYS * 86_400_000;
      for (const name of readdirSync(dir)) {
        if (/^bridge-\d{4}-\d{2}-\d{2}\.jsonl$/.test(name) && statSync(join(dir, name)).mtimeMs < cutoff) rmSync(join(dir, name), { force: true });
      }
    }
    const at = new Date().toISOString();
    appendFileSync(join(dir, `bridge-${at.slice(0, 10)}.jsonl`), JSON.stringify({ at, pid: process.pid, version: VERSION, event, ...detail }) + "\n");
  } catch { // iron-laws: ignore[IL-301] the log is diagnostic only; failing to write it must not end the bridge
  }
}

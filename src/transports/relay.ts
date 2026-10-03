import { createHmac } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { dataPath } from "../core/appdata.js";
import type { BridgeConfig } from "../core/config.js";
import { BridgeError } from "../core/util.js";

export interface RelaySettings {
  url: string;
  secret: string;
}

export function relaySettings(cfg: BridgeConfig): RelaySettings | null {
  const file = dataPath("relay-secret");
  if (!cfg.relay.url || !existsSync(file)) return null;
  return { url: new URL(cfg.relay.url).origin, secret: readFileSync(file, "utf8").trim() };
}

export async function publishUpstream(relay: RelaySettings, tunnelUrl: string): Promise<void> {
  const body = JSON.stringify({ upstream: new URL(tunnelUrl).origin });
  const ts = String(Math.floor(Date.now() / 1000));
  const signature = createHmac("sha256", relay.secret).update(`${ts}.${body}`).digest("hex");
  const res = await fetch(`${relay.url}/__cta/upstream`, { method: "POST", headers: { "content-type": "application/json", "x-cta-timestamp": ts, "x-cta-signature": signature }, body });
  if (!res.ok) throw new BridgeError("RELAY_UPDATE_FAILED", `the relay refused the new tunnel address (HTTP ${res.status})`);
}

export async function waitForRelay(relay: RelaySettings, tunnelHost: string, timeoutMs = 90_000): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const reached = await fetch(`${relay.url}/healthz`, { cache: "no-store" })
      .then(async (res) => res.ok && ((await res.json()) as { tunnelHost?: string }).tunnelHost === tunnelHost)
      .catch(() => false);
    if (reached) return true;
    await new Promise((r) => setTimeout(r, 3000));
  }
  return false;
}

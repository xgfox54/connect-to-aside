import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { appDataDir, legacyDataDir } from "./appdata.js";
import { ConfigStore, type BridgeConfig } from "./config.js";
import { readJson, writeJsonAtomic } from "./store.js";
import { nowIso } from "./util.js";

export function migrateLegacyData(): void {
  if (process.env.CTA_DATA_DIR) return;
  const from = legacyDataDir();
  const to = appDataDir();
  const marker = join(to, "migrated-from-localappdata.json");
  if (!existsSync(from) || existsSync(marker)) return;
  mkdirSync(to, { recursive: true });
  for (const f of ["oauth.json", "admin-token", "receipts.json", "approvals.json"]) {
    if (existsSync(join(from, f)) && !existsSync(join(to, f))) copyFileSync(join(from, f), join(to, f));
  }
  const legacy = readJson<Partial<BridgeConfig>>(join(from, "config.json"), {});
  new ConfigStore(join(to, "config.json")).update((c) => {
    for (const p of legacy.projects ?? []) {
      if (!c.projects.some((x) => x.root.toLowerCase() === p.root.toLowerCase())) c.projects.push(p);
    }
  });
  writeJsonAtomic(marker, { from, at: nowIso() });
}

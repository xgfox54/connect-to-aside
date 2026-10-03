import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export function sandbox(): { data: string; ws: string } {
  const base = mkdtempSync(join(tmpdir(), "cta-test-"));
  const data = join(base, "appdata");
  const ws = join(base, "작업 공간");
  mkdirSync(data, { recursive: true });
  mkdirSync(ws, { recursive: true });
  process.env.CTA_DATA_DIR = data;
  return { data, ws };
}

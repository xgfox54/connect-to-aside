import { homedir } from "node:os";
import { join } from "node:path";

export function appDataDir(): string {
  return process.env.CTA_DATA_DIR ?? join(homedir(), ".connect-to-aside");
}

export function legacyDataDir(): string {
  return join(process.env.LOCALAPPDATA ?? join(homedir(), "AppData", "Local"), "connect-to-aside");
}

export const dataPath = (...parts: string[]): string => join(appDataDir(), ...parts);

import { spawn } from "node:child_process";
import { createHash, createPublicKey, verify } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { dataPath } from "../core/appdata.js";
import { readJson, writeJsonAtomic } from "../core/store.js";
import { VERSION } from "../core/version.js";
import { RELEASE_PUBLIC_KEYS } from "./releaseKey.js";

/** GitLab project that publishes Connect to Aside releases. */
export const RELEASE_API = "https://gitlab.aigov.go.kr/api/v4/projects/1251";
const RELEASE_PROJECT_PATH = "memory365/connect-to-aside";

const RESULTS = ["up_to_date", "available", "waiting", "installing", "verified", "failed"] as const;
export type UpdateResult = (typeof RESULTS)[number];

const stateSchema = z.object({
  enabled: z.boolean().catch(false),
  lastCheckedAt: z.string().nullable().catch(null),
  latestVersion: z.string().nullable().catch(null),
  lastResult: z.enum(RESULTS).nullable().catch(null),
  detail: z.string().nullable().catch(null),
});
export type UpdateState = z.infer<typeof stateSchema>;

const releaseSchema = z.object({
  tag_name: z.string(),
  assets: z.object({ links: z.array(z.object({ name: z.string(), url: z.string() })) }),
});

export interface UpdateOutcome {
  result: UpdateResult;
  currentVersion: string;
  latestVersion: string | null;
  detail: string | null;
}

export interface UpdateOptions {
  mode: "check" | "install";
  apiBase?: string;
  currentVersion?: string;
  dryRun?: boolean;
  downloadDir?: string;
  publicKeys?: readonly string[];
  isBusy?: () => Promise<boolean>;
  launch?: (installer: string) => void;
}

const stateFile = (): string => dataPath("auto-update.json");

export function readUpdateState(): UpdateState {
  let raw: unknown = {};
  try {
    raw = readJson<unknown>(stateFile(), {});
  } catch { // iron-laws: ignore[IL-301] a damaged file reads as defaults here; updateStateProblem() reports it to the user
    raw = {};
  }
  return stateSchema.parse(typeof raw === "object" && raw !== null ? raw : {});
}

/** A damaged settings file is reported instead of silently showing automatic updates as off. */
export function updateStateProblem(): string | null {
  try {
    readJson<unknown>(stateFile(), {});
    return null;
  } catch (err) {
    return (err as Error).message;
  }
}

export function setAutoUpdate(enabled: boolean): UpdateState {
  const next = { ...readUpdateState(), enabled };
  writeJsonAtomic(stateFile(), next);
  return next;
}

/** Automatic updates need the installed Windows app, which owns the schedule and runs the installer. */
export function autoUpdateSupported(): boolean {
  const appDir = fileURLToPath(new URL("../../../", import.meta.url));
  return process.platform === "win32" && existsSync(join(appDir, "ConnectToAside.exe"));
}

function record(result: UpdateResult, latestVersion: string | null, detail: string | null): void {
  writeJsonAtomic(stateFile(), { ...readUpdateState(), lastCheckedAt: new Date().toISOString(), latestVersion, lastResult: result, detail });
}

function versionParts(version: string): number[] | null {
  const match = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(version);
  return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : null;
}

/**
 * Release links may name the project by id or by its URL-encoded path, and the package folder by version or tag
 * (for example .../projects/memory365%2Fconnect-to-aside/packages/generic/connect-to-aside/v1%2E1%2E1/...).
 * The decoded link must be exactly one of those forms for this file and version.
 */
function isReleasePackageLink(url: string, apiBase: string, version: string, name: string): boolean {
  let decoded: string;
  try {
    decoded = decodeURIComponent(url);
  } catch { // iron-laws: ignore[IL-301] an undecodable link is rejected (fail closed)
    return false;
  }
  const roots = [apiBase, `${new URL(apiBase).origin}/api/v4/projects/${RELEASE_PROJECT_PATH}`];
  return roots.some((root) => [version, `v${version}`].some((folder) => decoded === `${root}/packages/generic/connect-to-aside/${folder}/${name}`));
}

function isNewer(latest: number[], installed: number[], installedIsPrerelease: boolean): boolean {
  for (let i = 0; i < 3; i++) if (latest[i] !== installed[i]) return (latest[i] ?? 0) > (installed[i] ?? 0);
  return installedIsPrerelease;
}

async function download(url: string, maxBytes: number, timeoutMs: number): Promise<Buffer> {
  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`download failed (HTTP ${res.status}): ${url}`);
  const body = Buffer.from(await res.arrayBuffer());
  if (body.length > maxBytes) throw new Error(`download is larger than expected: ${url}`);
  return body;
}

/**
 * Running commands or approvals the user has not answered yet must not be cut off by the installer.
 * Only a bridge that is not running counts as idle; any other failure to ask counts as busy.
 */
export async function bridgeBusy(): Promise<boolean> {
  const runtime = readJson<{ adminPort?: number } | null>(dataPath("runtime.json"), null);
  if (!runtime?.adminPort) return false;
  try {
    const token = readFileSync(dataPath("admin-token"), "utf8").trim();
    const res = await fetch(`http://127.0.0.1:${runtime.adminPort}/api/state`, { headers: { "X-CTA-Admin": token }, signal: AbortSignal.timeout(10_000) });
    if (!res.ok) return true;
    const state = (await res.json()) as { status?: { runningJobs?: number; pendingApprovals?: number; runningWorkflows?: number } };
    return (state.status?.runningJobs ?? 0) > 0 || (state.status?.pendingApprovals ?? 0) > 0 || (state.status?.runningWorkflows ?? 0) > 0;
  } catch (err) {
    const code = ((err as { cause?: { code?: string } }).cause ?? {}).code;
    return code !== "ECONNREFUSED";
  }
}

function signedBy(data: Buffer, signatureText: string, publicKeys: readonly string[]): boolean {
  const signature = Buffer.from(signatureText.trim(), "base64");
  return publicKeys.some((key) => {
    try {
      return verify(null, data, createPublicKey({ key: Buffer.from(key, "base64"), format: "der", type: "spki" }), signature);
    } catch { // iron-laws: ignore[IL-301] a malformed key or signature never verifies (fail closed)
      return false;
    }
  });
}

/** The installer stops this app, replaces the files and starts it again hidden in the tray. */
export function launchInstaller(installer: string): void {
  spawn(installer, ["/VERYSILENT", "/SUPPRESSMSGBOXES", "/NORESTART", "/UPDATEHIDDEN"], { detached: true, stdio: "ignore", windowsHide: true }).unref();
}

export async function runUpdate(options: UpdateOptions): Promise<UpdateOutcome> {
  const apiBase = (options.apiBase ?? process.env.CTA_UPDATE_API_BASE ?? RELEASE_API).replace(/\/+$/, "");
  const currentVersion = options.currentVersion ?? process.env.CTA_UPDATE_CURRENT_VERSION ?? VERSION;
  const dryRun = options.dryRun ?? process.env.CTA_UPDATE_DRY_RUN === "1";
  let latestVersion: string | null = null;
  const finish = (result: UpdateResult, detail: string | null = null): UpdateOutcome => {
    record(result, latestVersion, detail);
    return { result, currentVersion, latestVersion, detail };
  };
  try {
    const installed = versionParts(currentVersion.replace(/-.*$/, ""));
    if (!installed) throw new Error(`unknown installed version ${currentVersion}`);
    const res = await fetch(`${apiBase}/releases/permalink/latest`, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(30_000) });
    if (!res.ok) throw new Error(`release lookup failed (HTTP ${res.status})`);
    const release = releaseSchema.parse(await res.json());
    const latest = versionParts(release.tag_name);
    if (!latest) throw new Error(`latest release tag is not a stable version: ${release.tag_name}`);
    latestVersion = latest.join(".");
    if (!isNewer(latest, installed, currentVersion.includes("-"))) return finish("up_to_date");

    const setupName = `connect-to-aside-setup-${latestVersion}.exe`;
    const setup = release.assets.links.find((link) => link.name === setupName);
    const sums = release.assets.links.find((link) => link.name === "SHA256SUMS.txt");
    const signature = release.assets.links.find((link) => link.name === "SHA256SUMS.txt.sig");
    if (!setup || !sums) throw new Error("the latest release has no installer or SHA256SUMS.txt");
    if (!signature) throw new Error("the latest release is not signed (SHA256SUMS.txt.sig is missing); not installing");
    for (const link of [setup, sums, signature]) {
      // Accept files only from this project's package folder for exactly that version.
      if (!isReleasePackageLink(link.url, apiBase, latestVersion, link.name)) throw new Error(`refusing download outside the release package folder: ${link.url}`);
    }
    if (options.mode === "check") return finish("available");
    if (await (options.isBusy ?? bridgeBusy)()) return finish("waiting");

    // The checksum list must carry the release signature before any of its hashes are trusted.
    const sumsBytes = await download(sums.url, 64 * 1024, 60_000);
    const signatureText = (await download(signature.url, 4 * 1024, 60_000)).toString("utf8");
    if (!signedBy(sumsBytes, signatureText, options.publicKeys ?? RELEASE_PUBLIC_KEYS)) {
      throw new Error("SHA256SUMS.txt signature does not match the release key; not installing");
    }
    const sumsText = sumsBytes.toString("utf8");
    const expected = sumsText
      .split(/\r?\n/)
      .map((line) => /^([0-9a-fA-F]{64})\s+(\S+)\s*$/.exec(line))
      .find((match) => match?.[2] === setupName)?.[1]
      ?.toLowerCase();
    if (!expected) throw new Error("SHA256SUMS.txt does not list the installer");
    const installer = await download(setup.url, 512 * 1024 * 1024, 15 * 60_000);
    if (createHash("sha256").update(installer).digest("hex") !== expected) {
      throw new Error("downloaded installer does not match SHA256SUMS.txt; it was not saved or run");
    }
    const dir = options.downloadDir ?? join(tmpdir(), `cta-update-${latestVersion}`);
    mkdirSync(dir, { recursive: true });
    const installerPath = join(dir, setupName);
    writeFileSync(installerPath, installer);
    if (dryRun) return finish("verified", installerPath);
    const outcome = finish("installing");
    (options.launch ?? launchInstaller)(installerPath);
    return outcome;
  } catch (err) {
    return finish("failed", (err as Error).message);
  }
}

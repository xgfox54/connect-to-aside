import { lstat, realpath } from "node:fs/promises";
import type { Stats } from "node:fs";
import { isAbsolute, join, relative } from "node:path";
import { BridgeError } from "../core/util.js";

const DEVICE_NAME = /^(con|prn|aux|nul|com[0-9\u00b9\u00b2\u00b3]|lpt[0-9\u00b9\u00b2\u00b3]|conin\$|conout\$)(\..*)?$/i;
const BAD_CHARS = /[<>"|?*\u0000-\u001f]/;

export function isWithin(root: string, target: string): boolean {
  const rel = relative(root.toLowerCase(), target.toLowerCase());
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
}

export function normalizeRel(input: string): string[] {
  if (typeof input !== "string") throw new BridgeError("PATH_INVALID", "path must be a string");
  if (input !== input.trim()) throw new BridgeError("PATH_INVALID", "path has leading or trailing spaces; Windows would silently drop trailing ones, so give the exact name");
  const s = input.replace(/\\/g, "/");
  if (s.startsWith("/") || /^[a-zA-Z]:/.test(s)) throw new BridgeError("PATH_ABSOLUTE", "use a path relative to the project root (absolute, UNC and device paths are rejected)");
  const parts = s.split("/").filter((p) => p !== "" && p !== ".");
  for (const p of parts) {
    if (p === "..") throw new BridgeError("PATH_TRAVERSAL", "'..' segments are not allowed");
    if (p.includes(":")) throw new BridgeError("PATH_ADS", "':' (drive or alternate data stream) is not allowed in path segments");
    if (DEVICE_NAME.test(p)) throw new BridgeError("PATH_DEVICE", `'${p}' is a reserved Windows device name`);
    if (BAD_CHARS.test(p) || /[. ]$/.test(p)) throw new BridgeError("PATH_INVALID", `invalid path segment '${p}'`);
  }
  return parts;
}

export interface ResolvedPath {
  abs: string;
  rel: string;
  exists: boolean;
  stats: Stats | undefined;
}

/**
 * Resolve a project-relative path. Every existing component is lstat'ed: symlinks and junctions
 * (reported as symbolic links on Windows) are rejected, and the deepest existing ancestor is
 * realpath-checked against the real project root. This is an application-level boundary; it does not
 * isolate the bridge from other processes on the same host.
 */
export async function resolveInProject(root: string, input: string, protectedRoots: string[] = []): Promise<ResolvedPath> {
  const parts = normalizeRel(input);
  const realRoot = await realpath(root);
  let cur = realRoot;
  let lastExisting = realRoot;
  let exists = true;
  let stats: Stats | undefined = await lstat(realRoot);
  for (const p of parts) {
    cur = join(cur, p);
    if (!exists) continue;
    try {
      stats = await lstat(cur);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
      exists = false;
      stats = undefined;
      continue;
    }
    if (stats.isSymbolicLink()) throw new BridgeError("PATH_LINK", `'${parts.join("/")}' goes through a symbolic link or junction`);
    lastExisting = cur;
  }
  const realLast = await realpath(lastExisting);
  if (!isWithin(realRoot, realLast)) throw new BridgeError("PATH_OUTSIDE", "path resolves outside the project root");
  for (const pr of protectedRoots) {
    if (isWithin(pr, cur)) throw new BridgeError("PATH_PROTECTED", "bridge settings, approvals and secrets cannot be accessed through file tools");
  }
  return { abs: cur, rel: parts.join("/"), exists, stats };
}

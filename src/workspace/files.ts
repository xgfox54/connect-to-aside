import { copyFile, mkdir, open, readdir, readFile, rename, rm, stat } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { randomBytes } from "node:crypto";
import type { Project } from "../core/config.js";
import { BridgeError, sha256 } from "../core/util.js";
import { resolveInProject, type ResolvedPath } from "./pathGuard.js";
import { decodeText, encodeText, toEol, unifiedDiff, type Eol } from "./text.js";

export const IGNORED_DIRS = [".git", "node_modules", ".venv", "venv", "__pycache__", "dist", "build", ".next", ".nuxt", "target", ".cache", ".turbo", "coverage", ".vs", ".idea"];
const IGNORED = new Set(IGNORED_DIRS);
const SENSITIVE_DIRS = new Set([".ssh", ".aws", ".gnupg", ".azure", ".kube", ".docker"]);
const SENSITIVE_NAMES = [
  /^\.env(\..+)?$/i,
  /\.(pem|key|pfx|p12|kdbx|ppk|jks|keystore|asc)$/i,
  /^id_(rsa|dsa|ecdsa|ed25519)$/i,
  /^(credentials|secrets?)(\.[a-z]+)?$/i,
  /^(auth|token|tokens)\.json$/i,
  /^\.(npmrc|netrc|pypirc|git-credentials)$/i,
  /^(login data|cookies|web data)$/i,
];
const NON_SECRET_ENV = /^\.env\.(example|sample|template|dist)$/i;

export function isSensitivePath(rel: string): boolean {
  const parts = rel.split("/");
  if (parts.some((p) => SENSITIVE_DIRS.has(p.toLowerCase()))) return true;
  const base = parts.at(-1) ?? "";
  if (NON_SECRET_ENV.test(base)) return false;
  return SENSITIVE_NAMES.some((r) => r.test(base));
}

const MAX_TEXT_FILE = 8 * 1024 * 1024;
const MAX_READ_CHARS = 200_000;

export interface FileEdit {
  oldText: string;
  newText: string;
  replaceAll?: boolean | undefined;
}

export class FileService {
  constructor(
    private readonly protectedRoots: () => string[],
    private readonly backupRoot: string,
  ) {}

  assertReadable(project: Project, rel: string): void {
    if (project.permissions.files === "off") throw new BridgeError("PERMISSION_DENIED", "file access is off for this project (change it in the local admin window)");
    if (!project.permissions.allowSensitiveFiles && isSensitivePath(rel)) {
      throw new BridgeError("SENSITIVE_FILE_BLOCKED", `'${rel}' looks like a secret/credential file and is blocked by default`);
    }
  }

  assertWritable(project: Project, rel: string): void {
    this.assertReadable(project, rel);
    if (project.permissions.files !== "write") throw new BridgeError("PERMISSION_DENIED", "this project is read-only for files (change it in the local admin window)");
  }

  resolve(project: Project, path: string): Promise<ResolvedPath> {
    return resolveInProject(project.root, path, this.protectedRoots());
  }

  async readBytes(project: Project, path: string, maxBytes: number): Promise<{ path: string; bytes: Buffer }> {
    const file = await this.resolve(project, path);
    this.assertReadable(project, file.rel);
    if (!file.exists) throw new BridgeError("NOT_FOUND", `'${file.rel}' does not exist`);
    if (!file.stats?.isFile()) throw new BridgeError("NOT_A_FILE", `'${file.rel}' is not a regular file`);
    if (file.stats.size > maxBytes) throw new BridgeError("FILE_TOO_LARGE", `file exceeds the ${maxBytes} byte limit`);
    const bytes = await readFile(file.abs);
    if (bytes.length > maxBytes) throw new BridgeError("FILE_TOO_LARGE", `file exceeds the ${maxBytes} byte limit`);
    return { path: file.rel, bytes };
  }

  async list(project: Project, opts: { path?: string | undefined; recursive?: boolean | undefined; limit?: number | undefined; cursor?: number | undefined; includeIgnored?: boolean | undefined }) {
    const base = await this.resolve(project, opts.path ?? "");
    if (project.permissions.files === "off") throw new BridgeError("PERMISSION_DENIED", "file access is off for this project");
    if (!base.exists || !base.stats?.isDirectory()) throw new BridgeError("NOT_A_DIRECTORY", `'${base.rel || "."}' is not an existing directory`);
    const limit = Math.min(Math.max(opts.limit ?? 300, 1), 2000);
    const skip = opts.cursor ?? 0;
    const entries: { path: string; type: "file" | "dir" | "link"; size: number; modified: string }[] = [];
    let seen = 0;
    let truncated = false;
    const queue = [base.rel];
    while (queue.length) {
      const rel = queue.shift() as string;
      const dirents = (await readdir(join(project.root, rel), { withFileTypes: true })).sort((x, y) => x.name.localeCompare(y.name));
      for (const d of dirents) {
        const childRel = rel ? `${rel}/${d.name}` : d.name;
        const type = d.isSymbolicLink() ? "link" : d.isDirectory() ? "dir" : "file";
        if (type === "dir" && opts.recursive && (opts.includeIgnored || !IGNORED.has(d.name))) queue.push(childRel);
        if (seen++ < skip) continue;
        if (entries.length >= limit) {
          truncated = true;
          break;
        }
        const st = await stat(join(project.root, childRel)).catch(() => undefined);
        entries.push({ path: childRel, type, size: st?.size ?? 0, modified: st?.mtime.toISOString() ?? "" });
      }
      if (truncated) break;
    }
    return { root: base.rel || ".", entries, truncated, nextCursor: truncated ? skip + entries.length : null, excludedDirectories: opts.recursive && !opts.includeIgnored ? IGNORED_DIRS : [] };
  }

  async search(project: Project, opts: { query: string; mode?: "content" | "name" | undefined; regex?: boolean | undefined; caseSensitive?: boolean | undefined; path?: string | undefined; glob?: string | undefined; maxResults?: number | undefined; cursor?: number | undefined }) {
    const base = await this.resolve(project, opts.path ?? "");
    if (project.permissions.files === "off") throw new BridgeError("PERMISSION_DENIED", "file access is off for this project");
    if (!base.exists || !base.stats?.isDirectory()) throw new BridgeError("NOT_A_DIRECTORY", `'${base.rel || "."}' is not an existing directory`);
    let pattern: RegExp;
    try {
      pattern = new RegExp(opts.regex ? opts.query : opts.query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), opts.caseSensitive ? "" : "i");
    } catch (err) {
      throw new BridgeError("INVALID_REGEX", (err as Error).message);
    }
    const globRe = opts.glob ? globToRegExp(opts.glob) : undefined;
    const max = Math.min(Math.max(opts.maxResults ?? 100, 1), 500);
    const skip = opts.cursor ?? 0;
    const deadline = Date.now() + 8000;
    const matches: { path: string; line?: number; text?: string }[] = [];
    let found = 0;
    let bytes = 0;
    let truncated = false;
    let skippedSensitive = 0;
    const queue = [base.rel];
    outer: while (queue.length) {
      const rel = queue.shift() as string;
      const dirents = (await readdir(join(project.root, rel), { withFileTypes: true })).sort((x, y) => x.name.localeCompare(y.name));
      for (const d of dirents) {
        if (Date.now() > deadline || bytes > 60_000) {
          truncated = true;
          break outer;
        }
        const childRel = rel ? `${rel}/${d.name}` : d.name;
        if (d.isSymbolicLink()) continue;
        if (d.isDirectory()) {
          if (!IGNORED.has(d.name)) queue.push(childRel);
          continue;
        }
        if (globRe && !globRe.test(childRel)) continue;
        if (!project.permissions.allowSensitiveFiles && isSensitivePath(childRel)) {
          skippedSensitive++;
          continue;
        }
        if (opts.mode === "name") {
          if (pattern.test(d.name) && found++ >= skip) {
            matches.push({ path: childRel });
            bytes += childRel.length;
          }
        } else {
          const abs = join(project.root, childRel);
          const st = await stat(abs).catch(() => undefined);
          if (!st || st.size > 2 * 1024 * 1024) continue;
          let text: string;
          try {
            text = decodeText(await readFile(abs)).text;
          } catch { // iron-laws: ignore[IL-301] search skips files it cannot read, as documented for file_search
            continue;
          }
          const lines = text.split(/\r?\n/);
          for (let i = 0; i < lines.length; i++) {
            const line = (lines[i] ?? "").slice(0, 2000);
            if (!pattern.test(line)) continue;
            if (found++ < skip) continue;
            const snippet = line.trim().slice(0, 300);
            matches.push({ path: childRel, line: i + 1, text: snippet });
            bytes += snippet.length + childRel.length;
            if (matches.length >= max) break;
          }
        }
        if (matches.length >= max) {
          truncated = true;
          break outer;
        }
      }
    }
    return { matches, truncated, nextCursor: truncated ? skip + matches.length : null, excludedDirectories: IGNORED_DIRS, skippedSensitiveFiles: skippedSensitive };
  }

  async read(project: Project, path: string, opts: { startLine?: number | undefined; endLine?: number | undefined }) {
    const r = await this.resolve(project, path);
    this.assertReadable(project, r.rel);
    if (!r.exists) throw new BridgeError("NOT_FOUND", `'${r.rel}' does not exist`);
    if (!r.stats?.isFile()) throw new BridgeError("NOT_A_FILE", `'${r.rel}' is not a regular file`);
    if (r.stats.size > MAX_TEXT_FILE) throw new BridgeError("FILE_TOO_LARGE", `file is ${r.stats.size} bytes; the text limit is ${MAX_TEXT_FILE}`);
    const buf = await readFile(r.abs);
    const decoded = decodeText(buf);
    const lines = decoded.text.split(/\r?\n/);
    const start = Math.max(1, opts.startLine ?? 1);
    let end = Math.min(lines.length, opts.endLine ?? lines.length);
    let content = lines.slice(start - 1, end).join("\n");
    let truncated = false;
    if (content.length > MAX_READ_CHARS) {
      const kept = lines.slice(start - 1, end);
      let size = 0;
      let n = 0;
      while (n < kept.length) {
        const nextSize = size + (n ? 1 : 0) + (kept[n]?.length ?? 0);
        if (nextSize > MAX_READ_CHARS) break;
        size = nextSize;
        n++;
      }
      end = start + Math.max(n, 1) - 1;
      if (n) content = kept.slice(0, n).join("\n");
      else {
        let limit = MAX_READ_CHARS;
        const last = content.charCodeAt(limit - 1);
        if (last >= 0xd800 && last <= 0xdbff) limit--;
        content = content.slice(0, limit);
      }
      truncated = true;
    }
    return {
      path: r.rel,
      sha256: sha256(buf),
      size: buf.length,
      encoding: decoded.encoding,
      eol: decoded.eol,
      totalLines: lines.length,
      startLine: start,
      endLine: end,
      truncated,
      content,
    };
  }

  async create(project: Project, path: string, content: string, opts: { eol?: "lf" | "crlf" | undefined; bom?: boolean | undefined; createParents?: boolean | undefined }) {
    const r = await this.resolve(project, path);
    this.assertWritable(project, r.rel);
    if (!r.rel) throw new BridgeError("PATH_INVALID", "a file path is required");
    if (r.exists) throw new BridgeError("ALREADY_EXISTS", `'${r.rel}' already exists; use file_patch with its sha256 to change it`);
    const parent = dirname(r.abs);
    const parentStat = await stat(parent).catch(() => undefined);
    if (!parentStat) {
      if (opts.createParents === false) throw new BridgeError("PARENT_NOT_FOUND", "parent directory does not exist");
      await mkdir(parent, { recursive: true });
      await this.resolve(project, path);
    }
    const data = encodeText(toEol(content, opts.eol ?? "lf"), opts.bom ?? false);
    const fh = await open(r.abs, "wx");
    try {
      await fh.writeFile(data);
      await fh.sync();
    } finally {
      await fh.close();
    }
    const written = await readFile(r.abs);
    const hash = sha256(written);
    if (hash !== sha256(data)) throw new BridgeError("VERIFY_FAILED", "file content after write does not match the requested content");
    return { path: r.rel, sha256: hash, size: written.length, eol: opts.eol ?? "lf" };
  }

  async createBytes(project: Project, path: string, data: Buffer) {
    const r = await this.resolve(project, path);
    this.assertWritable(project, r.rel);
    if (!r.rel) throw new BridgeError("PATH_INVALID", "a file path is required");
    if (r.exists) throw new BridgeError("ALREADY_EXISTS", `'${r.rel}' already exists; choose another name`);
    await mkdir(dirname(r.abs), { recursive: true });
    await this.resolve(project, path);
    const fh = await open(r.abs, "wx");
    try {
      await fh.writeFile(data);
      await fh.sync();
    } finally {
      await fh.close();
    }
    const hash = sha256(await readFile(r.abs));
    if (hash !== sha256(data)) throw new BridgeError("VERIFY_FAILED", "saved bytes do not match the downloaded bytes");
    return { path: r.rel, sha256: hash, size: data.length };
  }

  async patch(project: Project, path: string, expectedSha256: string, change: { edits?: FileEdit[] | undefined; newContent?: string | undefined }, operationId: string) {
    const r = await this.resolve(project, path);
    this.assertWritable(project, r.rel);
    if (!r.exists || !r.stats?.isFile()) throw new BridgeError("NOT_FOUND", `'${r.rel}' does not exist; use file_create for new files`);
    if (r.stats.nlink > 1) throw new BridgeError("HARDLINK_REJECTED", "file has multiple hard links; replacing it could change another path");
    const before = await readFile(r.abs);
    const currentHash = sha256(before);
    if (currentHash !== expectedSha256.toLowerCase()) {
      throw new BridgeError("HASH_MISMATCH", "the file changed since it was read; call file_read again and rebuild the patch", { currentSha256: currentHash });
    }
    const decoded = decodeText(before);
    let next: string;
    if (change.newContent !== undefined) {
      next = toEol(change.newContent, decoded.eol === "crlf" ? "crlf" : "lf");
    } else if (change.edits?.length) {
      next = applyEdits(decoded.text, decoded.eol, change.edits);
    } else {
      throw new BridgeError("PATCH_EMPTY", "provide edits[] or newContent");
    }
    if (next === decoded.text) return { path: r.rel, previousSha256: currentHash, sha256: currentHash, changed: false, diff: "", backupPath: null };
    const data = encodeText(next, decoded.bom);
    const backupPath = join(this.backupRoot, operationId, r.rel);
    await mkdir(dirname(backupPath), { recursive: true });
    await copyFile(r.abs, backupPath);
    const newHash = await atomicReplace(r.abs, data, currentHash, backupPath);
    return { path: r.rel, previousSha256: currentHash, sha256: newHash, changed: true, diff: unifiedDiff(r.rel, decoded.text, next), backupPath };
  }
}

/**
 * Replace an existing file with data: temp file in the same folder, fsync, re-check that the original still
 * has expectedSha256, rename over it, then re-read and verify. Throws HASH_MISMATCH/FILE_LOCKED without
 * writing. The re-check narrows but cannot fully close the window against another writer.
 */
export async function atomicReplace(abs: string, data: Buffer, expectedSha256: string, backupPath: string | null): Promise<string> {
  const tmp = join(dirname(abs), `.${basename(abs)}.cta-${randomBytes(4).toString("hex")}.tmp`);
  const fh = await open(tmp, "wx");
  try {
    await fh.writeFile(data);
    await fh.sync();
  } finally {
    await fh.close();
  }
  const recheck = sha256(await readFile(abs));
  if (recheck !== expectedSha256) {
    await rm(tmp, { force: true });
    throw new BridgeError("HASH_MISMATCH", "the file was modified while the change was being prepared; nothing was written", { currentSha256: recheck });
  }
  try {
    await rename(tmp, abs);
  } catch (err) {
    await rm(tmp, { force: true });
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "EPERM" || code === "EBUSY" || code === "EACCES") throw new BridgeError("FILE_LOCKED", "the file is locked by another program; nothing was written");
    throw err;
  }
  const newHash = sha256(await readFile(abs));
  if (newHash !== sha256(data)) throw new BridgeError("VERIFY_FAILED", "re-read content does not match the written content", { backupPath });
  return newHash;
}

export function applyEdits(text: string, eol: Eol, edits: FileEdit[]): string {
  let out = text;
  edits.forEach((edit, index) => {
    const candidates = eol === "crlf" || eol === "mixed" ? [edit, { ...edit, oldText: toEol(edit.oldText, "crlf"), newText: toEol(edit.newText, "crlf") }] : [edit];
    for (const c of candidates) {
      if (!c.oldText) throw new BridgeError("PATCH_INVALID", `edits[${index}].oldText is empty; use newContent to replace a whole file`);
      const count = out.split(c.oldText).length - 1;
      if (count === 0) continue;
      if (count > 1 && !c.replaceAll) throw new BridgeError("PATCH_AMBIGUOUS", `edits[${index}].oldText matches ${count} places; add surrounding context or set replaceAll`);
      out = c.replaceAll ? out.split(c.oldText).join(c.newText) : out.replace(c.oldText, () => c.newText);
      return;
    }
    throw new BridgeError("PATCH_NO_MATCH", `edits[${index}].oldText was not found in the current file`);
  });
  return out;
}

export function globToRegExp(glob: string): RegExp {
  let re = "";
  for (let i = 0; i < glob.length; i++) {
    const ch = glob[i] as string;
    if (ch === "*") {
      if (glob[i + 1] === "*") {
        re += ".*";
        i++;
        if (glob[i + 1] === "/") i++;
      } else re += "[^/]*";
    } else if (ch === "?") re += "[^/]";
    else re += ch.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`(^|/)${re}$`, "i");
}

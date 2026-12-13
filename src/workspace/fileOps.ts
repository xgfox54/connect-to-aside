import { createReadStream } from "node:fs";
import { cp, lstat, mkdir, open, readdir, readFile, rename, rm, stat, truncate } from "node:fs/promises";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import type { Project } from "../core/config.js";
import { BridgeError, sha256 } from "../core/util.js";
import { atomicReplace, type FileService } from "./files.js";
import type { ResolvedPath } from "./pathGuard.js";

/** What a file change did, kept in the operation receipt so file_restore can undo it later. */
export type UndoRecord =
  | { kind: "created"; projectId: string; path: string; fingerprint: string }
  | { kind: "replaced"; projectId: string; path: string; backup: string; beforeSha256: string; afterSha256: string }
  | { kind: "appended"; projectId: string; path: string; previousSize: number; beforeSha256: string; afterSha256: string }
  | { kind: "mkdir"; projectId: string; path: string }
  | { kind: "deleted"; projectId: string; path: string; trash: string }
  | { kind: "moved"; from: { projectId: string; path: string }; to: { projectId: string; path: string }; fingerprint: string };

export interface TreeEntry {
  rel: string;
  type: "file" | "dir" | "link";
  size: number;
}

export interface TreeSummary {
  entries: TreeEntry[];
  files: number;
  dirs: number;
  links: number;
  bytes: number;
}

export interface RestoreResult {
  restored: string[];
  conflicts: { path: string; code: string; reason: string }[];
}

const MAX_TREE_ENTRIES = 100_000;
const MAX_FINGERPRINT_BYTES = 2 * 1024 * 1024 * 1024;
export const MAX_BYTES_PER_CALL = 16 * 1024 * 1024;
export const MAX_READ_CHUNK = 4 * 1024 * 1024;
const MAX_TRASH_BYTES = 2 * 1024 * 1024 * 1024;

export function hashFile(abs: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const h = createHash("sha256");
    createReadStream(abs)
      .on("data", (d) => h.update(d))
      .on("error", reject)
      .on("end", () => resolve(h.digest("hex")));
  });
}

/** Walk a file or directory without following links. Links are reported, never entered. */
export async function walkTree(abs: string): Promise<TreeSummary> {
  const top = await lstat(abs);
  const sum: TreeSummary = { entries: [], files: 0, dirs: 0, links: 0, bytes: 0 };
  const add = (e: TreeEntry) => {
    if (sum.entries.length >= MAX_TREE_ENTRIES) throw new BridgeError("TOO_MANY_ENTRIES", "more than " + MAX_TREE_ENTRIES + " entries; split the operation");
    sum.entries.push(e);
    if (e.type === "file") {
      sum.files++;
      sum.bytes += e.size;
    } else if (e.type === "dir") sum.dirs++;
    else sum.links++;
  };
  if (top.isSymbolicLink()) {
    add({ rel: "", type: "link", size: 0 });
    return sum;
  }
  if (!top.isDirectory()) {
    add({ rel: "", type: "file", size: top.size });
    return sum;
  }
  const queue = [""];
  while (queue.length) {
    const rel = queue.shift() as string;
    for (const d of (await readdir(join(abs, rel), { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
      const child = rel ? rel + "/" + d.name : d.name;
      if (d.isSymbolicLink()) add({ rel: child, type: "link", size: 0 });
      else if (d.isDirectory()) {
        add({ rel: child, type: "dir", size: 0 });
        queue.push(child);
      } else add({ rel: child, type: "file", size: (await stat(join(abs, child))).size });
    }
  }
  return sum;
}

/** Content fingerprint: sha256 of a file, or "d:" + sha256 over (path, size, sha256) of every entry in a folder. */
export async function fingerprint(abs: string, tree?: TreeSummary): Promise<string> {
  const t = tree ?? (await walkTree(abs));
  if (t.bytes > MAX_FINGERPRINT_BYTES) return "unverified:too-large";
  const top = t.entries.length === 1 && t.entries[0]?.rel === "" ? t.entries[0] : undefined;
  if (top?.type === "file") return hashFile(abs);
  const lines: string[] = [];
  for (const e of t.entries) lines.push(e.rel + "\t" + e.type + "\t" + (e.type === "file" ? e.size + "\t" + (await hashFile(join(abs, e.rel))) : ""));
  return "d:" + sha256(lines.join("\n"));
}

async function moveAcross(from: string, to: string): Promise<void> {
  await mkdir(dirname(to), { recursive: true });
  try {
    await rename(from, to);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "EXDEV") {
      await cp(from, to, { recursive: true, errorOnExist: true, force: false, preserveTimestamps: true, verbatimSymlinks: true });
      await rm(from, { recursive: true, force: true });
      return;
    }
    if (code === "EPERM" || code === "EBUSY" || code === "EACCES") throw new BridgeError("FILE_LOCKED", "a file or folder is in use by another program (or access is denied); nothing was moved");
    throw err;
  }
}

function decodeBase64(b64: string): Buffer {
  const clean = b64.replace(/\s+/g, "");
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(clean) || clean.length % 4 !== 0) throw new BridgeError("BASE64_INVALID", "contentBase64 is not valid base64");
  const buf = Buffer.from(clean, "base64");
  if (buf.length > MAX_BYTES_PER_CALL) throw new BridgeError("FILE_TOO_LARGE", "at most " + MAX_BYTES_PER_CALL + " bytes per call; use mode:'append' for larger files");
  return buf;
}

function sniff(head: Buffer, sampled: boolean): "utf-8" | "utf-8-bom" | "utf-16" | "binary" | "non-utf8-text" {
  if (head.length >= 2 && ((head[0] === 0xff && head[1] === 0xfe) || (head[0] === 0xfe && head[1] === 0xff))) return "utf-16";
  const bom = head.length >= 3 && head[0] === 0xef && head[1] === 0xbb && head[2] === 0xbf;
  const body = bom ? head.subarray(3) : head;
  if (body.includes(0)) return "binary";
  try {
    // Only a partial sample may end with an unfinished UTF-8 sequence.
    new TextDecoder("utf-8", { fatal: true }).decode(body, { stream: sampled });
    return bom ? "utf-8-bom" : "utf-8";
  } catch {
    return "non-utf8-text";
  }
}

export class FileOps {
  constructor(
    private readonly files: FileService,
    private readonly projectOf: (id: string) => Project,
    private readonly backupRoot: string,
    private readonly trashRoot: string,
  ) {}

  private assertTree(project: Project, baseRel: string, tree: TreeSummary, write: boolean): void {
    for (const e of tree.entries) {
      const rel = e.rel ? (baseRel ? baseRel + "/" + e.rel : e.rel) : baseRel;
      if (write) this.files.assertWritable(project, rel);
      else this.files.assertReadable(project, rel);
    }
  }

  async stat(project: Project, path: string, opts: { hash?: boolean | undefined }): Promise<Record<string, unknown> & { exists: boolean; sha256?: string | null }> {
    const r = await this.files.resolve(project, path);
    this.files.assertReadable(project, r.rel);
    if (!r.exists) return { path: r.rel || ".", exists: false };
    const st = await stat(r.abs);
    const base = { path: r.rel || ".", exists: true, modified: st.mtime.toISOString(), created: st.birthtime.toISOString(), readOnlyAttribute: (st.mode & 0o200) === 0 };
    if (st.isDirectory()) return { ...base, type: "dir", children: (await readdir(r.abs)).length };
    const fh = await open(r.abs, "r");
    let head: Buffer;
    try {
      const buf = Buffer.alloc(Math.min(st.size, 8192));
      const { bytesRead } = await fh.read(buf, 0, buf.length, 0);
      head = buf.subarray(0, bytesRead);
    } finally {
      await fh.close();
    }
    return { ...base, type: "file", size: st.size, hardLinks: st.nlink, contentKind: sniff(head, head.length < st.size), sha256: opts.hash === false ? null : await hashFile(r.abs) };
  }

  async readBytes(project: Project, path: string, offset = 0, length = 1024 * 1024) {
    const r = await this.files.resolve(project, path);
    this.files.assertReadable(project, r.rel);
    if (!r.exists) throw new BridgeError("NOT_FOUND", "'" + r.rel + "' does not exist");
    if (!r.stats?.isFile()) throw new BridgeError("NOT_A_FILE", "'" + r.rel + "' is not a regular file");
    const want = Math.min(Math.max(length, 1), MAX_READ_CHUNK);
    const fh = await open(r.abs, "r");
    let chunk: Buffer;
    let size: number;
    try {
      size = (await fh.stat()).size;
      const buf = Buffer.alloc(Math.max(0, Math.min(want, size - offset)));
      const { bytesRead } = await fh.read(buf, 0, buf.length, offset);
      chunk = buf.subarray(0, bytesRead);
    } finally {
      await fh.close();
    }
    const next = offset + chunk.length;
    return { path: r.rel, size, sha256: await hashFile(r.abs), offset, length: chunk.length, eof: next >= size, nextOffset: next >= size ? null : next, chunkSha256: sha256(chunk), contentBase64: chunk.toString("base64") };
  }

  async writeBytes(project: Project, path: string, contentBase64: string, mode: "create" | "overwrite" | "append", expectedSha256: string | undefined, operationId: string): Promise<{ data: Record<string, unknown>; undo: UndoRecord[] }> {
    const data = decodeBase64(contentBase64);
    if (mode === "create") {
      const saved = await this.files.createBytes(project, path, data);
      return { data: { ...saved, mode }, undo: [{ kind: "created", projectId: project.id, path: saved.path, fingerprint: saved.sha256 }] };
    }
    if (!expectedSha256) throw new BridgeError("EXPECTED_SHA256_REQUIRED", "expectedSha256 of the current file is required for " + mode);
    const r = await this.files.resolve(project, path);
    this.files.assertWritable(project, r.rel);
    if (!r.exists || !r.stats?.isFile()) throw new BridgeError("NOT_FOUND", "'" + r.rel + "' does not exist; use mode:'create'");
    if (r.stats.nlink > 1) throw new BridgeError("HARDLINK_REJECTED", "file has multiple hard links; replacing it could change another path");
    const before = await hashFile(r.abs);
    if (before !== expectedSha256.toLowerCase()) throw new BridgeError("HASH_MISMATCH", "the file changed since it was read; read it again", { currentSha256: before });
    if (mode === "overwrite") {
      const backup = join(this.backupRoot, operationId, r.rel);
      await mkdir(dirname(backup), { recursive: true });
      await cp(r.abs, backup, { preserveTimestamps: true });
      const after = await atomicReplace(r.abs, data, before, backup);
      return { data: { path: r.rel, mode, previousSha256: before, sha256: after, size: data.length, backupPath: backup }, undo: [{ kind: "replaced", projectId: project.id, path: r.rel, backup, beforeSha256: before, afterSha256: after }] };
    }
    const previousSize = r.stats.size;
    const fh = await open(r.abs, "a");
    try {
      await fh.writeFile(data);
      await fh.sync();
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code === "EPERM" || code === "EBUSY" || code === "EACCES") throw new BridgeError("FILE_LOCKED", "the file is locked by another program; nothing was written");
      throw err;
    } finally {
      await fh.close();
    }
    const after = await hashFile(r.abs);
    const size = (await stat(r.abs)).size;
    if (size !== previousSize + data.length) throw new BridgeError("VERIFY_FAILED", "file size after append is not the expected size (another program may be writing)", { size });
    return { data: { path: r.rel, mode, previousSha256: before, sha256: after, size, appendedBytes: data.length }, undo: [{ kind: "appended", projectId: project.id, path: r.rel, previousSize, beforeSha256: before, afterSha256: after }] };
  }

  async mkdir(project: Project, path: string): Promise<{ data: Record<string, unknown>; undo: UndoRecord[] }> {
    const r = await this.files.resolve(project, path);
    this.files.assertWritable(project, r.rel);
    if (!r.rel) throw new BridgeError("PATH_INVALID", "a folder path is required");
    if (r.exists) {
      if (r.stats?.isDirectory()) return { data: { path: r.rel, created: false }, undo: [] };
      throw new BridgeError("ALREADY_EXISTS", "'" + r.rel + "' exists and is not a folder");
    }
    const parts = r.rel.split("/");
    let firstMissing = r.rel;
    for (let i = 1; i <= parts.length; i++) {
      const prefix = parts.slice(0, i).join("/");
      if (!(await this.files.resolve(project, prefix)).exists) {
        firstMissing = prefix;
        break;
      }
    }
    await mkdir(r.abs, { recursive: true });
    await this.files.resolve(project, path);
    return { data: { path: r.rel, created: true }, undo: [{ kind: "mkdir", projectId: project.id, path: firstMissing }] };
  }

  private async prepareTransfer(src: Project, from: string, dst: Project, to: string, write: boolean) {
    const a = await this.files.resolve(src, from);
    const b = await this.files.resolve(dst, to);
    if (write) this.files.assertWritable(src, a.rel);
    else this.files.assertReadable(src, a.rel);
    this.files.assertWritable(dst, b.rel);
    if (!a.rel) throw new BridgeError("PATH_INVALID", "the project root itself cannot be copied or moved");
    if (!b.rel) throw new BridgeError("PATH_INVALID", "a destination path is required");
    if (!a.exists) throw new BridgeError("NOT_FOUND", "'" + a.rel + "' does not exist");
    const sameEntry = a.abs.toLowerCase() === b.abs.toLowerCase();
    if (b.exists && !(write && sameEntry && a.abs !== b.abs)) throw new BridgeError("ALREADY_EXISTS", "'" + b.rel + "' already exists; nothing is overwritten");
    if (!sameEntry && (b.abs.toLowerCase() + "\\").startsWith(a.abs.toLowerCase() + "\\")) throw new BridgeError("PATH_INVALID", "the destination is inside the source folder");
    const tree = await walkTree(a.abs);
    if (tree.links && !write) throw new BridgeError("PATH_LINK", "the source contains symbolic links or junctions; they are not copied");
    this.assertTree(src, a.rel, tree, write);
    this.assertTree(dst, b.rel, tree, true);
    return { a, b, tree, caseOnly: sameEntry };
  }

  async copy(src: Project, from: string, dst: Project, to: string): Promise<{ data: Record<string, unknown>; undo: UndoRecord[] }> {
    const { a, b, tree } = await this.prepareTransfer(src, from, dst, to, false);
    const before = await fingerprint(a.abs, tree);
    await mkdir(dirname(b.abs), { recursive: true });
    await this.files.resolve(dst, to);
    await cp(a.abs, b.abs, { recursive: true, errorOnExist: true, force: false, preserveTimestamps: true });
    const after = await fingerprint(b.abs);
    if (!before.startsWith("unverified") && after !== before) throw new BridgeError("VERIFY_FAILED", "the copy does not match the source (the source may have changed during the copy)", { to: b.rel });
    return { data: { from: a.rel, to: b.rel, toProjectId: dst.id, files: tree.files, dirs: tree.dirs, bytes: tree.bytes, fingerprint: after }, undo: [{ kind: "created", projectId: dst.id, path: b.rel, fingerprint: after }] };
  }

  async move(src: Project, from: string, dst: Project, to: string): Promise<{ data: Record<string, unknown>; undo: UndoRecord[] }> {
    const { a, b, tree } = await this.prepareTransfer(src, from, dst, to, true);
    const fp = await fingerprint(a.abs, tree);
    await mkdir(dirname(b.abs), { recursive: true });
    await this.files.resolve(dst, to);
    await moveAcross(a.abs, b.abs);
    return { data: { from: a.rel, to: b.rel, fromProjectId: src.id, toProjectId: dst.id, files: tree.files, dirs: tree.dirs, bytes: tree.bytes }, undo: [{ kind: "moved", from: { projectId: src.id, path: a.rel }, to: { projectId: dst.id, path: b.rel }, fingerprint: fp }] };
  }

  async planDelete(project: Project, paths: string[], recursive: boolean) {
    const targets: { r: ResolvedPath; tree: TreeSummary }[] = [];
    for (const p of paths) {
      const r = await this.files.resolve(project, p);
      this.files.assertWritable(project, r.rel);
      if (!r.rel) throw new BridgeError("PATH_INVALID", "the project root cannot be deleted");
      if (!r.exists) throw new BridgeError("NOT_FOUND", "'" + r.rel + "' does not exist");
      const tree = await walkTree(r.abs);
      if (r.stats?.isDirectory() && tree.entries.length > 0 && !recursive) throw new BridgeError("DIRECTORY_NOT_EMPTY", "'" + r.rel + "' is a non-empty folder; set recursive:true");
      this.assertTree(project, r.rel, tree, true);
      targets.push({ r, tree });
    }
    const totals = targets.reduce((t, x) => ({ files: t.files + x.tree.files, dirs: t.dirs + x.tree.dirs, links: t.links + x.tree.links, bytes: t.bytes + x.tree.bytes }), { files: 0, dirs: 0, links: 0, bytes: 0 });
    return { targets, totals, view: targets.map((t) => ({ path: t.r.rel, type: t.r.stats?.isDirectory() ? "dir" : "file", files: t.tree.files, dirs: t.tree.dirs, links: t.tree.links, bytes: t.tree.bytes })) };
  }

  async delete(project: Project, paths: string[], opts: { recursive: boolean; permanent: boolean }, operationId: string): Promise<{ data: Record<string, unknown>; undo: UndoRecord[] }> {
    const plan = await this.planDelete(project, paths, opts.recursive);
    if (!opts.permanent && plan.totals.bytes > MAX_TRASH_BYTES) throw new BridgeError("TRASH_LIMIT", "more than 2 GB would go to the bridge trash; delete less at once or request permanent deletion (needs local approval)");
    const undo: UndoRecord[] = [];
    const done: string[] = [];
    try {
      for (const [i, t] of plan.targets.entries()) {
        if (opts.permanent) {
          await rm(t.r.abs, { recursive: true, force: false }).catch((err: NodeJS.ErrnoException) => {
            if (err.code === "EPERM" || err.code === "EBUSY" || err.code === "EACCES") throw new BridgeError("FILE_LOCKED", "'" + t.r.rel + "' is in use or access is denied");
            throw err;
          });
        } else {
          const trash = join(this.trashRoot, operationId, String(i), t.r.rel.split("/").pop() ?? "item");
          await moveAcross(t.r.abs, trash);
          undo.push({ kind: "deleted", projectId: project.id, path: t.r.rel, trash });
        }
        done.push(t.r.rel);
      }
    } catch (err) {
      throw new BridgeError((err as BridgeError).code ?? "DELETE_FAILED", (err as Error).message, { deleted: done, notDeleted: plan.targets.map((t) => t.r.rel).filter((p) => !done.includes(p)), undo });
    }
    return { data: { deleted: done, permanent: opts.permanent, totals: plan.totals, recoverable: !opts.permanent, recoverWith: opts.permanent ? null : "file_restore with this operationId (kept 14 days)" }, undo };
  }

  /** Undo records in reverse order. Stops touching a path when its current state is not what the operation left. */
  async restore(undo: UndoRecord[]): Promise<RestoreResult> {
    const out: RestoreResult = { restored: [], conflicts: [] };
    const conflict = (path: string, reason: string, code = "ROLLBACK_CONFLICT") => out.conflicts.push({ path, code, reason });
    for (const u of [...undo].reverse()) {
      const label = u.kind === "moved" ? u.to.path : u.path;
      try {
        if (u.kind === "created") {
          const p = this.projectOf(u.projectId);
          const r = await this.files.resolve(p, u.path);
          this.files.assertWritable(p, r.rel);
          if (!r.exists) {
            out.restored.push(u.path);
            continue;
          }
          if (u.fingerprint.startsWith("unverified") || (await fingerprint(r.abs)) !== u.fingerprint) {
            conflict(u.path, "changed after the operation; left in place");
            continue;
          }
          await rm(r.abs, { recursive: true, force: true });
        } else if (u.kind === "replaced" || u.kind === "appended") {
          const p = this.projectOf(u.projectId);
          const r = await this.files.resolve(p, u.path);
          this.files.assertWritable(p, r.rel);
          if (!r.exists || !r.stats?.isFile()) {
            conflict(u.path, "file no longer exists");
            continue;
          }
          const cur = await hashFile(r.abs);
          if (cur === u.beforeSha256) {
            out.restored.push(u.path);
            continue;
          }
          if (cur !== u.afterSha256) {
            conflict(u.path, "changed after the operation (sha256 " + cur.slice(0, 12) + "); left in place");
            continue;
          }
          if (u.kind === "replaced") await atomicReplace(r.abs, await readFile(u.backup), cur, u.backup);
          else {
            await truncate(r.abs, u.previousSize);
            if ((await hashFile(r.abs)) !== u.beforeSha256) conflict(u.path, "truncated, but the content is not the original", "ROLLBACK_VERIFY_FAILED");
          }
        } else if (u.kind === "mkdir") {
          const p = this.projectOf(u.projectId);
          const r = await this.files.resolve(p, u.path);
          this.files.assertWritable(p, r.rel);
          if (!r.exists) {
            out.restored.push(u.path);
            continue;
          }
          const tree = await walkTree(r.abs);
          if (tree.files || tree.links) {
            conflict(u.path, "folder now contains files; left in place");
            continue;
          }
          await rm(r.abs, { recursive: true });
        } else if (u.kind === "deleted") {
          const p = this.projectOf(u.projectId);
          const r = await this.files.resolve(p, u.path);
          this.files.assertWritable(p, r.rel);
          if (r.exists) {
            conflict(u.path, "something now exists at this path; trash copy kept at " + u.trash);
            continue;
          }
          await lstat(u.trash).catch(() => {
            throw new BridgeError("TRASH_MISSING", "the trash copy expired or was removed");
          });
          await moveAcross(u.trash, r.abs);
        } else {
          const dp = this.projectOf(u.to.projectId);
          const sp = this.projectOf(u.from.projectId);
          const d = await this.files.resolve(dp, u.to.path);
          const s = await this.files.resolve(sp, u.from.path);
          this.files.assertWritable(dp, d.rel);
          this.files.assertWritable(sp, s.rel);
          if (!d.exists) {
            conflict(u.to.path, "moved item no longer exists at the destination");
            continue;
          }
          if (s.exists && s.abs.toLowerCase() !== d.abs.toLowerCase()) {
            conflict(u.from.path, "the original path is occupied again");
            continue;
          }
          if (u.fingerprint.startsWith("unverified") || (await fingerprint(d.abs)) !== u.fingerprint) {
            conflict(u.to.path, "changed after the move; left in place");
            continue;
          }
          await moveAcross(d.abs, s.abs);
        }
        out.restored.push(label);
      } catch (err) {
        conflict(label, (err as Error).message, (err as BridgeError).code ?? "ROLLBACK_FAILED");
      }
    }
    return out;
  }
}

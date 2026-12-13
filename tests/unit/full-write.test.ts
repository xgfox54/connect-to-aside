import { existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { sandbox } from "../helpers.js";
import { Core } from "../../src/core/core.js";
import type { Project } from "../../src/core/config.js";
import { sha256 } from "../../src/core/util.js";

let core: Core;
let a: Project;
let b: Project;
let ro: Project;
let wsA: string;
let wsB: string;
let n = 0;
const id = () => "fw-" + String(++n).padStart(6, "0");
const code = (o: { structured: Record<string, unknown> }) => (o.structured.error as { code: string } | null)?.code;
const S = (o: { structured: Record<string, unknown> }) => o.structured as Record<string, any>;

beforeAll(() => {
  const { ws } = sandbox();
  wsA = join(ws, "프로젝트 A (작업)");
  wsB = join(ws, "project-b");
  mkdirSync(wsA);
  mkdirSync(wsB);
  mkdirSync(join(ws, "readonly"));
  core = new Core();
  a = core.config.addProject(wsA, "a", "full-access");
  b = core.config.addProject(wsB, "b", "full-access");
  ro = core.config.addProject(join(ws, "readonly"), "ro", "read-only");
});

async function until(fn: () => boolean, ms = 10000) {
  const end = Date.now() + ms;
  while (!fn() && Date.now() < end) await new Promise((r) => setTimeout(r, 50));
}

describe("binary files", () => {
  const bytes = Buffer.concat([Buffer.from([0, 255, 0xfe, 0xff, 13, 10]), randomBytes(300_000)]);

  it("writes and reads arbitrary bytes exactly, in chunks", async () => {
    const w = await core.fileWriteBytes({ projectId: a.id, path: "bin/data.bin", contentBase64: bytes.toString("base64"), mode: "create", clientRequestId: id() });
    expect(S(w).status).toBe("succeeded");
    expect(S(w).sha256).toBe(sha256(bytes));
    const parts: Buffer[] = [];
    let offset: number | null = 0;
    while (offset !== null) {
      const r = await core.read(() => core.fileReadBytes({ projectId: a.id, path: "bin/data.bin", offset: offset as number, length: 100_000 }));
      parts.push(Buffer.from(S(r).contentBase64, "base64"));
      expect(S(r).sha256).toBe(sha256(bytes));
      offset = S(r).nextOffset;
    }
    expect(Buffer.concat(parts).equals(bytes)).toBe(true);
    const st = await core.read(() => core.fileStat({ projectId: a.id, path: "bin/data.bin" }));
    expect(S(st)).toMatchObject({ type: "file", size: bytes.length, contentKind: "binary", sha256: sha256(bytes) });
  });

  it("refuses overwrite without the current hash and leaves the file unchanged", async () => {
    const bad = await core.fileWriteBytes({ projectId: a.id, path: "bin/data.bin", contentBase64: "AAAA", mode: "overwrite", expectedSha256: "0".repeat(64), clientRequestId: id() });
    expect(code(bad)).toBe("HASH_MISMATCH");
    expect(readFileSync(join(wsA, "bin", "data.bin")).equals(bytes)).toBe(true);
    const create = await core.fileWriteBytes({ projectId: a.id, path: "bin/data.bin", contentBase64: "AAAA", mode: "create", clientRequestId: id() });
    expect(code(create)).toBe("ALREADY_EXISTS");
  });

  it("overwrites and appends with hash preconditions, and restore undoes both", async () => {
    const ow = await core.fileWriteBytes({ projectId: a.id, path: "bin/data.bin", contentBase64: Buffer.from("v2").toString("base64"), mode: "overwrite", expectedSha256: sha256(bytes), clientRequestId: id() });
    expect(S(ow).status).toBe("succeeded");
    const ap = await core.fileWriteBytes({ projectId: a.id, path: "bin/data.bin", contentBase64: Buffer.from("+tail").toString("base64"), mode: "append", expectedSha256: sha256("v2"), clientRequestId: id() });
    expect(S(ap).status).toBe("succeeded");
    expect(readFileSync(join(wsA, "bin", "data.bin"), "utf8")).toBe("v2+tail");
    expect(S(await core.fileRestore({ operationId: S(ap).operationId, clientRequestId: id() })).status).toBe("succeeded");
    expect(readFileSync(join(wsA, "bin", "data.bin"), "utf8")).toBe("v2");
    expect(S(await core.fileRestore({ operationId: S(ow).operationId, clientRequestId: id() })).status).toBe("succeeded");
    expect(readFileSync(join(wsA, "bin", "data.bin")).equals(bytes)).toBe(true);
  });

  it("rejects invalid base64 and write on a read-only project", async () => {
    expect(code(await core.fileWriteBytes({ projectId: a.id, path: "x.bin", contentBase64: "not base64!", mode: "create", clientRequestId: id() }))).toBe("BASE64_INVALID");
    expect(code(await core.fileWriteBytes({ projectId: ro.id, path: "x.bin", contentBase64: "AAAA", mode: "create", clientRequestId: id() }))).toBe("PERMISSION_DENIED");
  });
});

describe("folders, copy, move, delete and restore", () => {
  it.each(["copy", "move"] as const)("transfers an authorized empty folder with %s and restores it", async (kind) => {
    const from = "empty-normal-" + kind;
    const to = from + "-target";
    mkdirSync(join(wsA, from));
    const result = await core.fileTransfer(kind, { projectId: a.id, from, to, toProjectId: b.id, clientRequestId: id() });
    expect(S(result)).toMatchObject({ status: "succeeded", files: 0, dirs: 0 });
    expect(existsSync(join(wsB, to))).toBe(true);
    expect(existsSync(join(wsA, from))).toBe(kind === "copy");
    expect(S(await core.fileRestore({ operationId: S(result).operationId, clientRequestId: id() })).status).toBe("succeeded");
    expect(existsSync(join(wsA, from))).toBe(true);
    expect(existsSync(join(wsB, to))).toBe(false);
  });

  it.each([
    ["copy", "source-off", "PERMISSION_DENIED"],
    ["move", "source-read", "PERMISSION_DENIED"],
    ["copy", "destination-read", "PERMISSION_DENIED"],
    ["move", "destination-read", "PERMISSION_DENIED"],
    ["copy", "source-sensitive", "SENSITIVE_FILE_BLOCKED"],
    ["move", "source-sensitive", "SENSITIVE_FILE_BLOCKED"],
    ["copy", "destination-sensitive", "SENSITIVE_FILE_BLOCKED"],
    ["move", "destination-sensitive", "SENSITIVE_FILE_BLOCKED"],
  ] as const)("blocks empty-folder %s for %s without changes", async (kind, boundary, expected) => {
    const source = structuredClone(a);
    const destination = structuredClone(b);
    if (boundary === "source-off") source.permissions.files = "off";
    if (boundary === "source-read") source.permissions.files = "read";
    if (boundary === "destination-read") destination.permissions.files = "read";
    source.permissions.allowSensitiveFiles = false;
    destination.permissions.allowSensitiveFiles = false;
    const prefix = "empty-blocked-" + kind + "-" + boundary;
    const from = prefix + (boundary === "source-sensitive" ? "/.ssh" : "/source");
    const to = prefix + (boundary === "destination-sensitive" ? "/.ssh" : "/target");
    mkdirSync(join(wsA, from), { recursive: true });
    await expect(core.fileOps[kind](source, from, destination, to)).rejects.toMatchObject({ code: expected });
    expect(existsSync(join(wsA, from))).toBe(true);
    expect(existsSync(join(wsB, prefix))).toBe(false);
  });

  it("keeps a created folder when write permission is revoked before undo", async () => {
    const root = join(wsA, "revoke-project");
    mkdirSync(root);
    const project = core.config.addProject(root, "revoke", "full-write");
    const created = await core.fileOps.mkdir(project, "created/nested");
    core.config.update((cfg) => {
      for (const p of cfg.projects) if (p.id === project.id) p.permissions.files = "read";
    });
    const restored = await core.fileOps.restore(created.undo);
    expect(restored.restored).toEqual([]);
    expect(restored.conflicts).toMatchObject([{ path: "created", code: "PERMISSION_DENIED" }]);
    expect(existsSync(join(root, "created/nested"))).toBe(true);
  });

  it.each(["file", "dir"] as const)("rejects nonrecursive deletion with one child %s", async (kind) => {
    const path = "single-child-" + kind;
    mkdirSync(join(wsA, path));
    if (kind === "file") writeFileSync(join(wsA, path, "child"), "preserved");
    else mkdirSync(join(wsA, path, "child"));
    expect(code(await core.fileDelete({ projectId: a.id, paths: [path], recursive: false, clientRequestId: id() }))).toBe("DIRECTORY_NOT_EMPTY");
    expect(existsSync(join(wsA, path, "child"))).toBe(true);
  });

  beforeAll(() => {
    mkdirSync(join(wsA, "src", "sub"), { recursive: true });
    writeFileSync(join(wsA, "src", "a.txt"), "alpha\r\n");
    writeFileSync(join(wsA, "src", "sub", "한글 파일.md"), "# 제목\n");
  });

  it("creates nested folders and undoes only what it created", async () => {
    const m = await core.fileMkdir({ projectId: a.id, path: "new/deep/er", clientRequestId: id() });
    expect(S(m)).toMatchObject({ status: "succeeded", created: true });
    expect(S(await core.fileMkdir({ projectId: a.id, path: "new/deep/er", clientRequestId: id() }))).toMatchObject({ created: false, effectStatus: "none" });
    expect(S(await core.fileRestore({ operationId: S(m).operationId, clientRequestId: id() })).status).toBe("succeeded");
    expect(existsSync(join(wsA, "new"))).toBe(false);
  });

  it("copies a folder byte-for-byte and never overwrites", async () => {
    const c = await core.fileTransfer("copy", { projectId: a.id, from: "src", to: "copy-of-src", clientRequestId: id() });
    expect(S(c)).toMatchObject({ status: "succeeded", files: 2 });
    expect(readFileSync(join(wsA, "copy-of-src", "sub", "한글 파일.md"), "utf8")).toBe("# 제목\n");
    expect(code(await core.fileTransfer("copy", { projectId: a.id, from: "src", to: "copy-of-src", clientRequestId: id() }))).toBe("ALREADY_EXISTS");
    expect(code(await core.fileTransfer("copy", { projectId: a.id, from: "src", to: "src/sub/inner", clientRequestId: id() }))).toBe("PATH_INVALID");
  });

  it("moves between projects, and restore moves it back", async () => {
    const mv = await core.fileTransfer("move", { projectId: a.id, from: "copy-of-src", to: "imported/src", toProjectId: b.id, clientRequestId: id() });
    expect(S(mv).status).toBe("succeeded");
    expect(existsSync(join(wsB, "imported", "src", "a.txt"))).toBe(true);
    expect(existsSync(join(wsA, "copy-of-src"))).toBe(false);
    expect(S(await core.fileRestore({ operationId: S(mv).operationId, clientRequestId: id() })).status).toBe("succeeded");
    expect(readFileSync(join(wsA, "copy-of-src", "a.txt"), "utf8")).toBe("alpha\r\n");
  });

  it("allows a case-only rename", async () => {
    writeFileSync(join(wsA, "case.txt"), "x");
    const r = await core.fileTransfer("move", { projectId: a.id, from: "case.txt", to: "CASE.txt", clientRequestId: id() });
    expect(S(r).status).toBe("succeeded");
  });

  it("dry-runs a recursive delete, moves to trash, and restores it", async () => {
    expect(code(await core.fileDelete({ projectId: a.id, paths: ["copy-of-src"], clientRequestId: id() }))).toBe("DIRECTORY_NOT_EMPTY");
    const dry = await core.fileDelete({ projectId: a.id, paths: ["copy-of-src"], recursive: true, dryRun: true, clientRequestId: id() });
    expect(S(dry)).toMatchObject({ status: "succeeded", effectStatus: "none", totals: { files: 2, dirs: 1 } });
    expect(existsSync(join(wsA, "copy-of-src"))).toBe(true);
    const del = await core.fileDelete({ projectId: a.id, paths: ["copy-of-src"], recursive: true, clientRequestId: id() });
    expect(S(del)).toMatchObject({ status: "succeeded", recoverable: true });
    expect(existsSync(join(wsA, "copy-of-src"))).toBe(false);
    const back = await core.fileRestore({ operationId: S(del).operationId, clientRequestId: id() });
    expect(S(back).status).toBe("succeeded");
    expect(readFileSync(join(wsA, "copy-of-src", "sub", "한글 파일.md"), "utf8")).toBe("# 제목\n");
    expect(code(await core.fileRestore({ operationId: S(del).operationId, clientRequestId: id() }))).toBe("ALREADY_RESTORED");
  });

  it("does not undo a file that changed after the operation", async () => {
    const c = await core.fileCreate({ projectId: a.id, path: "later-edited.txt", content: "v1", clientRequestId: id() });
    writeFileSync(join(wsA, "later-edited.txt"), "user edit");
    const r = await core.fileRestore({ operationId: S(c).operationId, clientRequestId: id() });
    expect(code(r)).toBe("ROLLBACK_CONFLICT");
    expect(readFileSync(join(wsA, "later-edited.txt"), "utf8")).toBe("user edit");
  });

  it("requires local approval for permanent delete and re-checks the target before running", async () => {
    writeFileSync(join(wsA, "perm.txt"), "bye");
    const d = await core.fileDelete({ projectId: a.id, paths: ["perm.txt"], permanent: true, clientRequestId: id() });
    expect(S(d).status).toBe("awaiting_approval");
    expect(existsSync(join(wsA, "perm.txt"))).toBe(true);
    core.approvals.decide(S(d).approvalId, "approved");
    await until(() => core.receipts.get(S(d).operationId)?.status !== "awaiting_approval");
    expect(core.receipts.get(S(d).operationId)?.status).toBe("succeeded");
    expect(existsSync(join(wsA, "perm.txt"))).toBe(false);

    writeFileSync(join(wsA, "perm2.txt"), "small");
    const d2 = await core.fileDelete({ projectId: a.id, paths: ["perm2.txt"], permanent: true, clientRequestId: id() });
    writeFileSync(join(wsA, "perm2.txt"), "grew after the approval request was shown");
    core.approvals.decide(S(d2).approvalId, "approved");
    await until(() => core.receipts.get(S(d2).operationId)?.status !== "awaiting_approval");
    expect(core.receipts.get(S(d2).operationId)?.error?.code).toBe("APPROVAL_SCOPE_MISMATCH");
    expect(existsSync(join(wsA, "perm2.txt"))).toBe(true);
  });

  it("refuses to copy folders that contain junctions", async () => {
    mkdirSync(join(wsA, "withlink"));
    symlinkSync(join(wsB), join(wsA, "withlink", "j"), "junction");
    expect(code(await core.fileTransfer("copy", { projectId: a.id, from: "withlink", to: "withlink2", clientRequestId: id() }))).toBe("PATH_LINK");
  });

  it("keeps secret files blocked for copy, move and delete when not allowed", async () => {
    const strict = core.config.addProject(join(wsA, "src"), "strict", "full-write");
    writeFileSync(join(wsA, "src", ".env"), "TOKEN=1");
    expect(code(await core.fileTransfer("copy", { projectId: strict.id, from: ".env", to: "env-copy.txt", clientRequestId: id() }))).toBe("SENSITIVE_FILE_BLOCKED");
    expect(code(await core.fileTransfer("copy", { projectId: strict.id, from: "sub", to: "sub2", clientRequestId: id() }))).toBeUndefined();
    expect(code(await core.fileDelete({ projectId: strict.id, paths: [".env"], clientRequestId: id() }))).toBe("SENSITIVE_FILE_BLOCKED");
  });
});

describe("file_apply", () => {
  it("applies several changes and rolls back when a later step fails", async () => {
    writeFileSync(join(wsB, "keep.txt"), "original\n");
    const r = await core.fileApply({
      projectId: b.id,
      operations: [
        { op: "patch", path: "keep.txt", expectedSha256: sha256("original\n"), edits: [{ oldText: "original", newText: "changed" }] },
        { op: "create", path: "made.txt", content: "new" },
        { op: "create", path: "keep.txt", content: "fails: exists" },
      ],
      clientRequestId: id(),
    });
    expect(code(r)).toBe("APPLY_FAILED");
    expect(S(r)).toMatchObject({ rolledBack: true, effectStatus: "none", notRun: [] });
    expect(readFileSync(join(wsB, "keep.txt"), "utf8")).toBe("original\n");
    expect(existsSync(join(wsB, "made.txt"))).toBe(false);
  });

  it("checks every expectedSha256 before writing anything", async () => {
    const r = await core.fileApply({ projectId: b.id, operations: [{ op: "create", path: "never.txt", content: "x" }, { op: "patch", path: "keep.txt", expectedSha256: "0".repeat(64), newContent: "y" }], clientRequestId: id() });
    expect(code(r)).toBe("HASH_MISMATCH");
    expect(existsSync(join(wsB, "never.txt"))).toBe(false);
  });

  it("succeeds as a unit and can be restored as a unit", async () => {
    const r = await core.fileApply({ projectId: b.id, operations: [{ op: "mkdir", path: "pkg" }, { op: "create", path: "pkg/index.js", content: "export {}\n" }, { op: "move", from: "keep.txt", to: "pkg/keep.txt" }], clientRequestId: id() });
    expect(S(r)).toMatchObject({ status: "succeeded", applied: 3 });
    expect(S(await core.fileRestore({ operationId: S(r).operationId, clientRequestId: id() })).status).toBe("succeeded");
    expect(existsSync(join(wsB, "pkg"))).toBe(false);
    expect(readFileSync(join(wsB, "keep.txt"), "utf8")).toBe("original\n");
  });
});

describe("Windows path forms", () => {
  it.each([
    ["C:relative.txt", "PATH_ABSOLUTE"],
    ["\\\\server\\share\\x", "PATH_ABSOLUTE"],
    ["\\\\.\\PhysicalDrive0", "PATH_ABSOLUTE"],
    ["dir/aux.txt", "PATH_DEVICE"],
    ["COM1", "PATH_DEVICE"],
    ["file.txt::$DATA", "PATH_ADS"],
    ["name.", "PATH_INVALID"],
    ["name ", "PATH_INVALID"],
  ])("file_mkdir rejects %s", async (path, expected) => {
    expect(code(await core.fileMkdir({ projectId: a.id, path, clientRequestId: id() }))).toBe(expected);
  });
});

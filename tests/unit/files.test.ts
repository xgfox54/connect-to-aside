import { mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { sandbox } from "../helpers.js";
import { Core } from "../../src/core/core.js";
import type { Project } from "../../src/core/config.js";
import { sha256 } from "../../src/core/util.js";

let core: Core;
let project: Project;
let ws: string;

beforeAll(() => {
  ({ ws } = sandbox());
  mkdirSync(join(ws, "outside"), { recursive: true });
  core = new Core();
  project = core.config.addProject(ws, "test", "full-access");
});

const err = (o: { structured: Record<string, unknown> }) => (o.structured.error as { code: string } | null)?.code;

describe("text read and UTF-8 boundaries", () => {
  it.each(["a", "é", "한", "😀"])("classifies complete UTF-8 %s and sample boundaries", async (character) => {
    for (const bom of [false, true]) {
      for (const prefix of [0, 1, 8189, 8190, 8191]) {
        const path = "utf8-valid.txt";
        const body = Buffer.from("x".repeat(prefix) + character + character);
        writeFileSync(join(ws, path), bom ? Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), body]) : body);
        expect((await core.fileOps.stat(project, path, {})).contentKind).toBe(bom ? "utf-8-bom" : "utf-8");
      }
    }
  });

  it.each([[0xff], [0xc3], [0xe3, 0x81], [0xf0, 0x9f, 0x98], [0xc0, 0xaf], [0xed, 0xa0, 0x80]])("rejects malformed UTF-8 tail %j", async (...tail) => {
    for (const prefix of [0, 8, 8192 - tail.length]) {
      const path = "utf8-invalid.txt";
      writeFileSync(join(ws, path), Buffer.concat([Buffer.from("a".repeat(prefix)), Buffer.from(tail)]));
      expect((await core.fileOps.stat(project, path, {})).contentKind).toBe("non-utf8-text");
    }
  });

  it("rejects invalid bytes at the sampled tail even when more bytes follow", async () => {
    writeFileSync(join(ws, "utf8-sample-invalid.txt"), Buffer.concat([Buffer.alloc(8191, 97), Buffer.from([0xff]), Buffer.alloc(8, 97)]));
    expect((await core.fileOps.stat(project, "utf8-sample-invalid.txt", {})).contentKind).toBe("non-utf8-text");
  });

  it.each([200000, 200001])("bounds a single line of %i characters", async (length) => {
    writeFileSync(join(ws, "long-line.txt"), "a".repeat(length));
    const result = await core.files.read(project, "long-line.txt", {});
    expect(result.content).toBe("a".repeat(200000));
    expect(result).toMatchObject({ startLine: 1, endLine: 1, totalLines: 1, truncated: length > 200000 });
  });

  it("does not split a surrogate pair at the text limit", async () => {
    writeFileSync(join(ws, "long-unicode.txt"), "a".repeat(199999) + "😀");
    const result = await core.files.read(project, "long-unicode.txt", {});
    expect(result.content).toBe("a".repeat(199999));
    expect(result).toMatchObject({ endLine: 1, truncated: true });
  });

  it("keeps complete lines and reports the returned range from the requested start", async () => {
    writeFileSync(join(ws, "long-range.txt"), "skip\n" + "a".repeat(200000) + "\nlast");
    const result = await core.files.read(project, "long-range.txt", { startLine: 2 });
    expect(result.content).toBe("a".repeat(200000));
    expect(result).toMatchObject({ startLine: 2, endLine: 2, totalLines: 3, truncated: true });
    writeFileSync(join(ws, "whole-lines.txt"), "first\n" + "a".repeat(200001));
    const whole = await core.files.read(project, "whole-lines.txt", {});
    expect(whole.content).toBe("first");
    expect(whole).toMatchObject({ startLine: 1, endLine: 1, truncated: true });
  });
});

describe("path boundary", () => {
  it.each([
    ["../escape.txt", "PATH_TRAVERSAL"],
    ["a/../../escape.txt", "PATH_TRAVERSAL"],
    ["C:/Windows/win.ini", "PATH_ABSOLUTE"],
    ["//server/share/x", "PATH_ABSOLUTE"],
    ["\\\\?\\C:\\x", "PATH_ABSOLUTE"],
    ["note.txt:secret", "PATH_ADS"],
    ["con.txt", "PATH_DEVICE"],
    ["trailing. ", "PATH_INVALID"],
  ])("rejects %s", async (path, code) => {
    await expect(core.files.resolve(project, path)).rejects.toMatchObject({ code });
  });

  it("rejects a junction that points outside the project", async () => {
    const outside = join(ws, "..", "outside-target");
    mkdirSync(outside, { recursive: true });
    symlinkSync(outside, join(ws, "link"), "junction");
    await expect(core.files.resolve(project, "link/file.txt")).rejects.toMatchObject({ code: "PATH_LINK" });
  });

  it("refuses a project that contains the bridge data folder", () => {
    expect(() => core.config.addProject(join(process.env.CTA_DATA_DIR as string, ".."), "bad", "read-only")).toThrow(/data folder/);
  });
});

describe("create and patch", () => {
  it("creates Korean-named files and never overwrites", async () => {
    const a = await core.fileCreate({ projectId: project.id, path: "폴더 1/메모.txt", content: "안녕\n", clientRequestId: "create-0001" });
    expect(a.structured.status).toBe("succeeded");
    const b = await core.fileCreate({ projectId: project.id, path: "폴더 1/메모.txt", content: "other", clientRequestId: "create-0002" });
    expect(err(b)).toBe("ALREADY_EXISTS");
    expect(readFileSync(join(ws, "폴더 1", "메모.txt"), "utf8")).toBe("안녕\n");
  });

  it("replays the same clientRequestId without applying twice and rejects a changed request", async () => {
    const req = { projectId: project.id, path: "idem.txt", content: "x", clientRequestId: "idem-00001" };
    const first = await core.fileCreate(req);
    const again = await core.fileCreate(req);
    expect(first.structured.operationId).toBe(again.structured.operationId);
    expect(again.structured.replayed).toBe(true);
    const conflict = await core.fileCreate({ ...req, content: "y" });
    expect(err(conflict)).toBe("IDEMPOTENCY_CONFLICT");
  });

  it("preserves BOM and CRLF and refuses a stale hash", async () => {
    const file = join(ws, "crlf.txt");
    writeFileSync(file, Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from("line1\r\nline2\r\n")]));
    const read = await core.files.read(project, "crlf.txt", {});
    expect(read.encoding).toBe("utf-8-bom");
    expect(read.eol).toBe("crlf");
    const ok = await core.filePatch({ projectId: project.id, path: "crlf.txt", expectedSha256: read.sha256, edits: [{ oldText: "line1\nline2", newText: "LINE1\nline2" }], clientRequestId: "patch-0001" });
    expect(ok.structured.status).toBe("succeeded");
    const bytes = readFileSync(file);
    expect(bytes.subarray(0, 3)).toEqual(Buffer.from([0xef, 0xbb, 0xbf]));
    expect(bytes.subarray(3).toString()).toBe("LINE1\r\nline2\r\n");
    expect(ok.structured.sha256).toBe(sha256(bytes));
    const stale = await core.filePatch({ projectId: project.id, path: "crlf.txt", expectedSha256: read.sha256, newContent: "overwrite", clientRequestId: "patch-0002" });
    expect(err(stale)).toBe("HASH_MISMATCH");
    expect(readFileSync(file).subarray(3).toString()).toBe("LINE1\r\nline2\r\n");
  });

  it("rejects ambiguous edits and blocks secret files", async () => {
    writeFileSync(join(ws, "dup.txt"), "a\na\n");
    const r = await core.files.read(project, "dup.txt", {});
    const amb = await core.filePatch({ projectId: project.id, path: "dup.txt", expectedSha256: r.sha256, edits: [{ oldText: "a", newText: "b" }], clientRequestId: "patch-0003" });
    expect(err(amb)).toBe("PATCH_AMBIGUOUS");
    writeFileSync(join(ws, ".env"), "TOKEN=1");
    await expect(core.files.read(project, ".env", {})).rejects.toMatchObject({ code: "SENSITIVE_FILE_BLOCKED" });
    writeFileSync(join(ws, "cp949.txt"), Buffer.from([0xbe, 0xc8, 0xb3, 0xe7]));
    await expect(core.files.read(project, "cp949.txt", {})).rejects.toMatchObject({ code: "UNSUPPORTED_ENCODING" });
  });
});

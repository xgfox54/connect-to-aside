import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Core, type ToolOutcome } from "../../src/core/core.js";
import type { Project } from "../../src/core/config.js";
import { BridgeError } from "../../src/core/util.js";
import type { ApprovalState } from "../../src/approvals/approvals.js";

let root: string;
let core: Core;
let project: Project;
const page = { targetId: "tab-test", url: "https://example.com/", title: "Fixture", tree: "button" };

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "cta-core-safety-"));
  const workspace = join(root, "test-workspace");
  mkdirSync(workspace);
  vi.stubEnv("CTA_DATA_DIR", join(root, "appdata"));
  core = new Core();
  project = core.config.addProject(workspace, "fixture", "full-write");
  writeFileSync(join(workspace, "upload.bin"), Buffer.from([0, 255, 128]));
  writeFileSync(join(workspace, ".env"), "TEST_SECRET=fixture-only");
  vi.spyOn(core.aside, "json").mockResolvedValue({ value: page, images: [] });
  vi.spyOn(core.runner, "start").mockImplementation(() => { throw new BridgeError("TEST_DISPATCH", "unexpected process launch"); });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  rmSync(root, { recursive: true, force: true });
});

function id(out: ToolOutcome, key: string): string {
  const value = out.structured[key];
  if (typeof value !== "string") throw new TypeError(`missing ${key}`);
  return value;
}

async function approve(out: ToolOutcome): Promise<void> {
  const approval = core.approvals.get(id(out, "approvalId"));
  approval.status = "approved";
  await core["onApprovalChange"](approval);
}

function upload(path = "upload.bin") {
  return core.browserUpload({ targetId: page.targetId, snapshotId: core.aside.recordSnapshot(page.targetId, page.url), ref: "@file", projectId: project.id, path, clientRequestId: "upload-request" });
}

function act(effect: "page_state" | "external_submit" = "external_submit") {
  return core.browserAct({ targetId: page.targetId, snapshotId: core.aside.recordSnapshot(page.targetId, page.url), action: "click", ref: "@button", effect, clientRequestId: "browser-request" });
}

function pause<T>(work: Promise<T>) {
  const entered = Promise.withResolvers<void>();
  const released = Promise.withResolvers<void>();
  const run = async () => { const value = await work; entered.resolve(); await released.promise; return value; };
  return { entered: entered.promise, resume: released.resolve, run };
}

describe("permissions revoked during asynchronous preparation", () => {
  it.each(["stop", "connection", "off", "approve"])("rechecks direct command authority after resolving cwd when changed to %s", async (restriction) => {
    // Given
    core.config.update((cfg) => { cfg.projects.forEach((p) => { p.permissions.commands = "full"; }); });
    const gate = pause(core.files.resolve(project, ""));
    vi.spyOn(core.files, "resolve").mockImplementationOnce(gate.run);
    // When
    const pending = core.commandStart({ projectId: project.id, argv: ["node", "-v"], clientRequestId: "deferred-command" });
    await gate.entered;
    if (restriction === "stop") core.emergencyStop = true;
    core.config.update((cfg) => {
      if (restriction === "connection") cfg.connectionEnabled = false;
      if (restriction === "off" || restriction === "approve") cfg.projects.forEach((p) => { p.permissions.commands = restriction; });
    });
    gate.resume();
    const out = await pending;
    // Then
    expect(vi.mocked(core.runner.start).mock.calls.length).toBe(0);
    expect(out.structured.status).toBe(restriction === "approve" ? "awaiting_approval" : "failed");
  });

  it.each(["off", "sensitive"])("rechecks approved upload file permissions after reading bytes when changed to %s", async (restriction) => {
    // Given
    core.config.update((cfg) => { cfg.projects.forEach((p) => { p.permissions.allowSensitiveFiles = true; }); });
    const path = restriction === "sensitive" ? ".env" : "upload.bin";
    const out = await upload(path);
    const gate = pause(core.files.readBytes(core.config.project(project.id), path, 10 * 1024 * 1024));
    vi.spyOn(core.files, "readBytes").mockImplementationOnce(gate.run);
    // When
    const pending = approve(out);
    await gate.entered;
    core.config.update((cfg) => { cfg.projects.forEach((p) => { p.permissions.files = restriction === "off" ? "off" : "read"; p.permissions.allowSensitiveFiles = false; }); });
    gate.resume();
    await pending;
    // Then
    expect(vi.mocked(core.aside.json).mock.calls.length).toBe(0);
    expect(core.receipts.get(id(out, "operationId"))).toMatchObject({ status: "failed", effect: "none", error: { code: restriction === "off" ? "PERMISSION_DENIED" : "SENSITIVE_FILE_BLOCKED" } });
  });

  it.each([1, 2])("requires approval if full browser access becomes control during upload read %s", async (readNumber) => {
    // Given
    core.config.update((cfg) => { cfg.browser.access = "full"; });
    const read = core.files.readBytes.bind(core.files);
    const gate = pause(read(project, "upload.bin", 10 * 1024 * 1024));
    const spy = vi.spyOn(core.files, "readBytes");
    if (readNumber === 2) spy.mockImplementationOnce(read);
    spy.mockImplementationOnce(gate.run);
    // When
    const pending = upload();
    await gate.entered;
    core.config.update((cfg) => { cfg.browser.access = "control"; });
    gate.resume();
    const out = await pending;
    // Then
    expect(vi.mocked(core.aside.json).mock.calls.length).toBe(0);
    expect(out.structured.status).toBe(readNumber === 1 ? "awaiting_approval" : "failed");
  });
});

describe("upload file authorization", () => {
  it("rechecks full access at the dispatch boundary after reconnecting", async () => {
    core.config.update(cfg => { cfg.browser.access = "full"; });
    vi.mocked(core.aside.json).mockImplementation(async (_title, _code, options) => {
      core.config.update(cfg => { cfg.browser.access = "control"; });
      options?.beforeCall?.();
      throw new Error("must reject before dispatch");
    });
    const out = await upload();
    expect(out.structured).toMatchObject({ status: "failed", error: { code: "APPROVAL_REQUIRED" } });
  });
  it.each(["full", "control"] as const)("uploads binary bytes from a read-only project with authorized %s browser access", async (access) => {
    // Given
    core.config.update((cfg) => { cfg.browser.access = access; cfg.projects.forEach((p) => { p.permissions.files = "read"; }); });
    // When
    const out = await upload();
    if (access === "control") await approve(out);
    // Then
    expect(core.receipts.get(id(out, "operationId"))).toMatchObject({ status: "succeeded", effect: "applied", result: { uploaded: "upload.bin" } });
    expect(vi.mocked(core.aside.json).mock.calls.length).toBe(1);
    expect(core.aside.snapshots.has(page.targetId)).toBe(true);
  });

  it.each([
    { restriction: "off", access: "control" }, { restriction: "sensitive", access: "control" },
    { restriction: "off", access: "full" }, { restriction: "sensitive", access: "full" },
  ] as const)("blocks upload before dispatch when files are $restriction and browser access is $access", async ({ restriction, access }) => {
    // Given
    core.config.update((cfg) => { cfg.browser.access = access; cfg.projects.forEach((p) => { p.permissions.files = restriction === "off" ? "off" : "read"; }); });
    // When
    const out = await upload(restriction === "sensitive" ? ".env" : "upload.bin");
    // Then
    expect(out.structured).toMatchObject({ status: "failed", effectStatus: "none", error: { code: restriction === "off" ? "PERMISSION_DENIED" : "SENSITIVE_FILE_BLOCKED" } });
    expect(core.approvals.list()).toHaveLength(0);
    expect(core.aside.json).not.toHaveBeenCalled();
  });

  it.each(["off", "sensitive"])("rechecks file access after approval when files become %s", async (restriction) => {
    // Given
    core.config.update((cfg) => { cfg.projects.forEach((p) => { p.permissions.allowSensitiveFiles = true; }); });
    const out = await upload(restriction === "sensitive" ? ".env" : "upload.bin");
    core.config.update((cfg) => { cfg.projects.forEach((p) => { p.permissions = { files: restriction === "off" ? "off" : "read", commands: "approve", allowSensitiveFiles: false }; }); });
    // When
    await approve(out);
    // Then
    expect(core.receipts.get(id(out, "operationId"))).toMatchObject({ status: "failed", effect: "none", error: { code: restriction === "off" ? "PERMISSION_DENIED" : "SENSITIVE_FILE_BLOCKED" } });
    expect(core.aside.json).not.toHaveBeenCalled();
  });
});

describe("approval execution authorization", () => {
  it.each(["stop", "permission", "connection"])("refuses approved commands when blocked by %s", async (restriction) => {
    // Given
    const out = await core.commandStart({ projectId: project.id, argv: ["node", "-v"], clientRequestId: "command-request" });
    if (restriction === "stop") core.emergencyStop = true;
    if (restriction === "permission") core.config.update((cfg) => { cfg.projects.forEach((p) => { p.permissions.commands = "off"; }); });
    if (restriction === "connection") core.config.update((cfg) => { Object.assign(cfg, { connectionEnabled: false }); });
    // When
    await approve(out);
    // Then
    expect(vi.mocked(core.runner.start).mock.calls.length).toBe(0);
    expect(core.receipts.get(id(out, "operationId"))).toMatchObject({ status: "failed", effect: "none", error: { code: restriction === "stop" ? "EMERGENCY_STOP" : restriction === "connection" ? "CONNECTION_DISABLED" : "PERMISSION_DENIED" } });
  });

  it.each(["stop", "off", "observe", "origin", "connection"])("refuses approved browser actions when blocked by %s", async (restriction) => {
    // Given
    const out = await act();
    if (restriction === "stop") core.emergencyStop = true;
    core.config.update((cfg) => {
      if (restriction === "off" || restriction === "observe") cfg.browser.access = restriction;
      if (restriction === "origin") cfg.browser.allowedOrigins = ["https://other.example"];
      if (restriction === "connection") Object.assign(cfg, { connectionEnabled: false });
    });
    // When
    await approve(out);
    // Then
    expect(core.aside.json).not.toHaveBeenCalled();
    expect(core.receipts.get(id(out, "operationId"))).toMatchObject({ status: "failed", effect: "none" });
  });
});

describe("browser dispatch uncertainty", () => {
  it("blocks a fresh change when the connection is disabled", async () => {
    // Given
    core.config.update((cfg) => { cfg.connectionEnabled = false; });
    // When
    const out = await act("page_state");
    // Then
    expect(out.structured).toMatchObject({ status: "failed", effectStatus: "none", error: { code: "CONNECTION_DISABLED" } });
    expect(core.aside.json).not.toHaveBeenCalled();
  });

  it.each([false, true])("records unknown effects and invalidates snapshots after action failure (approval=%s)", async (approved) => {
    // Given
    vi.mocked(core.aside.json).mockRejectedValue(new BridgeError("BROWSER_NO_RESULT", "response lost after click"));
    // When
    const out = await act(approved ? "external_submit" : "page_state");
    if (approved) await approve(out);
    // Then
    expect(core.receipts.get(id(out, "operationId"))).toMatchObject({ status: "failed", effect: "unknown" });
    expect(core.aside.snapshots.has(page.targetId)).toBe(false);
  });

  it("records unknown effects when upload snapshot fails", async () => {
    // Given
    const out = await upload();
    vi.mocked(core.aside.json).mockRejectedValue(new BridgeError("BROWSER_NO_RESULT", "snapshot failed after upload"));
    // When
    await approve(out);
    // Then
    expect(core.receipts.get(id(out, "operationId"))).toMatchObject({ status: "failed", effect: "unknown" });
    expect(core.aside.snapshots.has(page.targetId)).toBe(false);
  });
});

describe("screenshot artifacts", () => {
  it("returns a JPEG artifact with the JPEG type Aside produced for a tall capture", async () => {
    // Given Aside re-encoded a full-page capture as JPEG
    core.config.update((cfg) => { cfg.browser.access = "control"; cfg.browser.allowedOrigins = ["https://example.com"]; });
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]).toString("base64");
    vi.mocked(core.aside.json)
      .mockResolvedValueOnce({ value: [{ targetId: page.targetId, title: page.title, url: page.url }], images: [] })
      .mockResolvedValueOnce({ value: { url: page.url, title: page.title }, images: [{ data: jpeg, mimeType: "image/jpeg" }] });
    // When the screenshot is stored and read back
    const shot = await core.browserScreenshot({ targetId: page.targetId, fullPage: true });
    const artifactId = id(shot, "artifactId");
    const read = core.artifactRead(artifactId);
    // Then the read keeps the original bytes and reports their real type
    expect(shot.structured).toMatchObject({ status: "succeeded", mimeType: "image/jpeg" });
    expect(read.structured).toMatchObject({ status: "succeeded", artifactId, mimeType: "image/jpeg" });
    expect(read.images).toEqual([{ data: jpeg, mimeType: "image/jpeg" }]);
  });
});

describe("browser layout", () => {
  const layout = {
    targetId: page.targetId, url: page.url, title: page.title, epoch: 1,
    viewport: { width: 1440, height: 900, scrollX: 0, scrollY: 0, documentWidth: 1440, documentHeight: 900, devicePixelRatio: 1 },
    horizontalOverflowPx: 0,
    elements: [{ tag: "button", role: null, type: "button", name: "OK", x: 1, y: 2, width: 40, height: 20, inViewport: true, visible: true, coveredBy: null, fontSize: "13px", color: "rgb(0, 0, 0)", background: "rgb(240, 240, 240)", contrast: 18.4, problems: [] }],
    matched: 1, truncated: false, problemCount: 0,
  };
  const tabs = { value: [{ targetId: page.targetId, title: page.title, url: page.url }], images: [] };
  beforeEach(() => { core.config.update((cfg) => { cfg.browser.access = "observe"; cfg.browser.allowedOrigins = ["https://example.com"]; }); });
  it("reads layout with observe access, marks names untrusted and clamps maxElements", async () => {
    vi.mocked(core.aside.json).mockResolvedValueOnce(tabs).mockResolvedValueOnce({ value: layout, images: [] });
    const out = await core.browserLayout({ targetId: page.targetId, maxElements: 9999 });
    expect(out).toMatchObject({ targetId: page.targetId, untrustedContent: true, matched: 1 });
    const code = vi.mocked(core.aside.json).mock.calls[1]?.[1] ?? "";
    expect(code).toContain('"maxElements":500');
    expect(code).toContain('world: "isolated"');
  });
  it("refuses layout when browser access is off and sends nothing", async () => {
    core.config.update((cfg) => { cfg.browser.access = "off"; });
    await expect(core.browserLayout({ targetId: page.targetId })).rejects.toBeInstanceOf(BridgeError);
    expect(core.aside.json).not.toHaveBeenCalled();
  });
  it("rejects a result that does not match the layout fields", async () => {
    vi.mocked(core.aside.json).mockRestore();
    vi.spyOn(core.aside, "execute" as never).mockImplementation((async (_r: unknown, parse: (r: { texts: string[]; images: [] }) => unknown) => parse({ texts: ["@@CTA@@" + JSON.stringify({ ...layout, elements: [{ tag: "a" }] })], images: [] })) as never);
    vi.spyOn(core, "assertTabVisible" as never).mockResolvedValue(page.url as never);
    await expect(core.browserLayout({ targetId: page.targetId })).rejects.toMatchObject({ code: "BROWSER_INVALID_RESULT" });
  });
  it("never reads form values in the page code", async () => {
    const { layoutInPage } = await import("../../src/adapters/aside/layout.js");
    expect(layoutInPage.toString()).not.toMatch(/\.value\b/);
  });
});

describe("startup approval reconciliation", () => {
  it.each<ApprovalState | "missing">(["expired", "denied", "cancelled", "approved", "missing", "pending"])("reconciles awaiting receipts when the stored approval is %s", async (state) => {
    // Given
    const out = await core.commandStart({ projectId: project.id, argv: ["node", "-v"], clientRequestId: "restart-request" });
    const approval = core.approvals.get(id(out, "approvalId"));
    approval.status = state === "expired" || state === "missing" ? "pending" : state;
    if (state === "expired") approval.expiresAt = "2000-01-01T00:00:00.000Z";
    writeFileSync(join(root, "appdata", "approvals.json"), JSON.stringify(state === "missing" ? [] : [approval]));
    // When
    const restarted = new Core();
    // Then
    const receipt = restarted.receipts.get(id(out, "operationId"));
    expect(receipt).toMatchObject({ status: state === "pending" ? "awaiting_approval" : state === "approved" ? "unknown" : "cancelled", effect: state === "approved" ? "unknown" : "none" });
    expect(vi.mocked(core.runner.start).mock.calls.length).toBe(0);
  });
});

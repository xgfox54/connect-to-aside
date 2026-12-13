import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Core } from "../../src/core/core.js";
import type { Project } from "../../src/core/config.js";

let root: string;
let core: Core;
let project: Project;
const page = { targetId: "audit-tab", url: "https://example.com/", title: "Fixture", tree: "button" };
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "cta-audit-core-"));
  mkdirSync(join(root, "test-workspace"));
  vi.stubEnv("CTA_DATA_DIR", join(root, "appdata"));
  core = new Core();
  project = core.config.addProject(join(root, "test-workspace"), "fixture", "full-write");
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  rmSync(root, { recursive: true, force: true });
});

describe("file authority after lock contention", () => {
  it.each(["read", "off", "stop", "connection", "removed", "root"])("rejects queued writes after %s", async restriction => {
    const entered = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const create = core.files.create.bind(core.files);
    vi.spyOn(core.files, "create").mockImplementationOnce(async (...args) => {
      entered.resolve();
      await release.promise;
      return create(...args);
    });
    const first = core.fileCreate({ projectId: project.id, path: "first.txt", content: "one", clientRequestId: "first-request" });
    await entered.promise;
    const second = core.fileCreate({ projectId: project.id, path: "second.txt", content: "two", clientRequestId: "second-request" });
    if (restriction === "stop") core.emergencyStop = true;
    core.config.update(cfg => {
      if (restriction === "connection") cfg.connectionEnabled = false;
      if (restriction === "read" || restriction === "off") cfg.projects[0]!.permissions.files = restriction;
      if (restriction === "removed") cfg.projects = [];
      if (restriction === "root") cfg.projects[0]!.root = root;
    });
    release.resolve();
    await first;
    const out = await second;
    expect(out.structured.status).toBe("failed");
    expect(existsSync(join(project.root, "second.txt"))).toBe(false);
    expect(existsSync(join(root, "second.txt"))).toBe(false);
  });

  it("rechecks authority between file_apply steps", async () => {
    const create = core.files.create.bind(core.files);
    vi.spyOn(core.files, "create").mockImplementationOnce(async (...args) => {
      const result = await create(...args);
      core.config.update(cfg => { cfg.projects[0]!.permissions.files = "read"; });
      return result;
    });
    const out = await core.fileApply({ projectId: project.id, clientRequestId: "batch-request", rollbackOnError: false,
      operations: [{ op: "create", path: "first.txt", content: "one" }, { op: "create", path: "second.txt", content: "two" }] });
    expect(out.structured).toMatchObject({ status: "failed", effectStatus: "partial" });
    expect(existsSync(join(project.root, "first.txt"))).toBe(true);
    expect(existsSync(join(project.root, "second.txt"))).toBe(false);
  });
});

describe("browser policy at dispatch and response", () => {
  beforeEach(() => {
    core.config.update(cfg => { cfg.browser.allowedOrigins = ["https://example.com", "https://destination.example"]; });
    vi.spyOn(core, "browserTabs").mockResolvedValue({ tabs: [page] });
  });
  it("rejects an observation that lands outside policy without recording a snapshot", async () => {
    vi.spyOn(core.aside, "json").mockResolvedValue({ value: { ...page, url: "https://blocked.example/", tree: "private page" }, images: [] });
    await expect(core.browserObserve({ targetId: page.targetId })).rejects.toMatchObject({ code: "NAVIGATED_OUTSIDE_POLICY" });
    expect(core.aside.snapshots.size).toBe(0);
  });
  it("does not publish or save a screenshot outside policy", async () => {
    vi.spyOn(core.aside, "json").mockResolvedValue({ value: { targetId: page.targetId, url: "https://blocked.example/" }, images: [{ type: "image", mimeType: "image/png", data: "AA==" }] });
    const out = await core.browserScreenshot({ targetId: page.targetId });
    expect(out.structured.status).toBe("failed");
    expect(out.images).toBeUndefined();
    const artifacts = join(root, "appdata", "artifacts");
    expect(existsSync(artifacts) ? readdirSync(artifacts) : []).toEqual([]);
  });
  it("rechecks a queued navigate destination before dispatch", async () => {
    let dispatched = false;
    vi.spyOn(core.aside, "json").mockImplementation(async (_title, _code, options) => {
      core.config.update(cfg => { cfg.browser.allowedOrigins = ["https://example.com"]; });
      options?.beforeCall?.();
      dispatched = true;
      return { value: { ...page, url: "https://destination.example/" }, images: [] } as never;
    });
    const out = await core.browserAct({ targetId: page.targetId, snapshotId: core.aside.recordSnapshot(page.targetId, page.url),
      action: "navigate", value: "https://destination.example/", effect: "page_state", clientRequestId: "navigate" });
    expect(out.structured.status).toBe("failed");
    expect(dispatched).toBe(false);
  });
  it("rejects policy revoked while observation is queued", async () => {
    let dispatched = false;
    vi.spyOn(core.aside, "json").mockImplementation(async (_title, _code, options) => {
      core.config.update(cfg => { cfg.browser.allowedOrigins = []; });
      options?.beforeCall?.();
      dispatched = true;
      return { value: page, images: [] } as never;
    });
    await expect(core.browserObserve({ targetId: page.targetId })).rejects.toBeDefined();
    expect(dispatched).toBe(false);
  });
  it("rechecks project write authority after a download completes", async () => {
    vi.spyOn(core.aside, "json").mockImplementation(async () => {
      core.config.update(cfg => { cfg.projects[0]!.permissions.files = "read"; });
      return { value: { url: page.url, base64: "aGk=", contentType: "text/plain", bytes: 2 }, images: [] } as never;
    });
    const out = await core.browserDownload({ targetId: page.targetId, url: page.url, projectId: project.id, saveAs: "download.txt", clientRequestId: "download" });
    expect(out.structured.status).toBe("failed");
    expect(existsSync(join(project.root, "download.txt"))).toBe(false);
  });
});

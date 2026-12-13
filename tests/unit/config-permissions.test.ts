import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConfigStore, defaultConfig } from "../../src/core/config.js";

let root: string;
let file: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "cta-permissions-"));
  file = join(root, "appdata", "config.json");
  mkdirSync(join(root, "appdata"));
  mkdirSync(join(root, "test-workspace"));
  vi.stubEnv("CTA_DATA_DIR", join(root, "appdata"));
});
afterEach(() => { vi.unstubAllEnvs(); rmSync(root, { recursive: true, force: true }); });

describe("persisted permission validation", () => {
  it("fails closed on invalid file, command, sensitive and browser values", () => {
    const store = new ConfigStore(file);
    const project = store.addProject(join(root, "test-workspace"), "fixture", "full-write");
    const raw = JSON.parse(readFileSync(file, "utf8"));
    raw.projects[0].permissions = { files: "typo", commands: "typo", allowSensitiveFiles: "false", commandsFullUntil: "2099-01-01T00:00:00Z" };
    raw.browser.access = "typo";
    writeFileSync(file, JSON.stringify(raw));
    const loaded = new ConfigStore(file);
    expect(loaded.project(project.id).permissions).toMatchObject({ files: "off", commands: "off", allowSensitiveFiles: false });
    expect(loaded.project(project.id).permissions.commandsFullUntil).toBeNull();
    expect(loaded.get().browser.access).toBe("off");
  });
  it("normalizes invalid values supplied through update before writing them", () => {
    const store = new ConfigStore(file);
    const project = store.addProject(join(root, "test-workspace"), "fixture", "full-write");
    store.update(cfg => {
      cfg.projects[0]!.permissions.commands = "typo" as never;
      cfg.projects[0]!.permissions.files = "typo" as never;
      cfg.projects[0]!.permissions.allowSensitiveFiles = "true" as never;
      cfg.projects[0]!.permissions.commandsFullUntil = "2099-01-01T00:00:00Z";
      cfg.browser.access = "typo" as never;
    });
    expect(store.project(project.id).permissions.commands).toBe("off");
    expect(store.get().browser.access).toBe("off");
    expect(JSON.parse(readFileSync(file, "utf8")).projects[0].permissions).toMatchObject({ files: "off", commands: "off", allowSensitiveFiles: false, commandsFullUntil: null });
  });
  it("preserves compatible browser defaults when the browser block is absent", () => {
    writeFileSync(file, JSON.stringify({ schemaVersion: 1, projects: [] }));
    expect(new ConfigStore(file).get().browser).toEqual(defaultConfig().browser);
  });
  it("preserves a valid active temporary grant", () => {
    const store = new ConfigStore(file);
    const project = store.addProject(join(root, "test-workspace"), "fixture", "full-write");
    store.update(cfg => { cfg.projects[0]!.permissions.commandsFullUntil = "2099-01-01T00:00:00Z"; });
    expect(store.project(project.id).permissions.commands).toBe("full");
  });
});

import { realpathSync, statSync } from "node:fs";
import { basename } from "node:path";
import { randomBytes } from "node:crypto";
import { readJson, writeJsonAtomic } from "./store.js";
import { appDataDir, dataPath } from "./appdata.js";
import { BridgeError, nowIso } from "./util.js";
import { isWithin } from "../workspace/pathGuard.js";

export type FileAccess = "off" | "read" | "write";
export type CommandAccess = "off" | "approve" | "full";
export type BrowserAccess = "off" | "observe" | "control" | "full";

export interface ProjectPermissions {
  files: FileAccess;
  commands: CommandAccess;
  allowSensitiveFiles: boolean;
  /** Time-limited host command access: while set and in the future, commands run as "full"; afterwards as "approve". */
  commandsFullUntil?: string | null | undefined;
}

export interface Project {
  id: string;
  name: string;
  root: string;
  permissions: ProjectPermissions;
  createdAt: string;
}

export interface BridgeConfig {
  schemaVersion: 1;
  connectionEnabled: boolean;
  projects: Project[];
  http: { port: number; adminPort: number };
  browser: {
    access: BrowserAccess;
    allowedOrigins: string[];
    allowedLoopbackPorts: number[];
    acceptedReplSchemaHash: string | null;
    asideCli: string | null;
    account: string | null;
    /** Aside browser profile for `aside mcp --profile`; null uses the account's default profile. */
    profileId: string | null;
  };
  approvalTtlMinutes: number;
  commandDefaultTimeoutMinutes: number;
  relay: { url: string | null };
}

export const PRESETS: Record<string, ProjectPermissions> = {
  "read-only": { files: "read", commands: "off", allowSensitiveFiles: false },
  "files-only": { files: "write", commands: "off", allowSensitiveFiles: false },
  "tests-only": { files: "read", commands: "approve", allowSensitiveFiles: false },
  "full-write": { files: "write", commands: "approve", allowSensitiveFiles: false },
  "full-access": { files: "write", commands: "full", allowSensitiveFiles: false },
};

export function defaultConfig(): BridgeConfig {
  return {
    schemaVersion: 1,
    connectionEnabled: true,
    projects: [],
    http: { port: 47900, adminPort: 47901 },
    browser: { access: "control", allowedOrigins: ["*"], allowedLoopbackPorts: [], acceptedReplSchemaHash: null, asideCli: null, account: null, profileId: null },
    approvalTtlMinutes: 30,
    commandDefaultTimeoutMinutes: 30,
    relay: { url: null },
  };
}

function normalizePermissions(cfg: BridgeConfig): BridgeConfig {
  if (!["off", "observe", "control", "full"].includes(cfg.browser.access)) cfg.browser.access = "off";
  for (const project of cfg.projects) {
    const permissions = project.permissions;
    const validCommands = ["off", "approve", "full"].includes(permissions?.commands);
    project.permissions = {
      ...permissions,
      files: ["off", "read", "write"].includes(permissions?.files) ? permissions.files : "off",
      commands: validCommands ? permissions.commands : "off",
      allowSensitiveFiles: permissions?.allowSensitiveFiles === true,
      ...(!validCommands ? { commandsFullUntil: null } : {}),
    };
  }
  return cfg;
}

export class ConfigStore {
  private cfg: BridgeConfig;
  private mtimeMs = 0;
  constructor(readonly file: string = dataPath("config.json")) {
    this.cfg = this.load();
  }

  private load(): BridgeConfig {
    const base = defaultConfig();
    const raw = readJson<Partial<BridgeConfig>>(this.file, {});
    try {
      this.mtimeMs = statSync(this.file).mtimeMs;
    } catch {
      this.mtimeMs = 0;
    }
    return normalizePermissions({
      ...base,
      ...raw,
      http: { ...base.http, ...(raw.http ?? {}) },
      browser: { ...base.browser, ...(raw.browser ?? {}) },
      relay: { ...base.relay, ...(raw.relay ?? {}) },
      projects: raw.projects ?? [],
    });
  }

  get(): BridgeConfig {
    const current = statSync(this.file, { throwIfNoEntry: false })?.mtimeMs ?? 0;
    if (current !== this.mtimeMs) this.cfg = this.load();
    return this.cfg;
  }

  update(mutate: (cfg: BridgeConfig) => void): BridgeConfig {
    const cfg = structuredClone(this.get());
    mutate(cfg);
    normalizePermissions(cfg);
    writeJsonAtomic(this.file, cfg);
    this.cfg = cfg;
    this.mtimeMs = statSync(this.file).mtimeMs;
    return cfg;
  }

  project(id: string): Project {
    const p = this.get().projects.find((x) => x.id === id);
    if (!p) throw new BridgeError("PROJECT_NOT_FOUND", `unknown projectId '${id}'. Call project_list.`);
    return effectiveProject(p);
  }

  addProject(root: string, name: string | undefined, preset: string): Project {
    const perms = Object.hasOwn(PRESETS, preset) ? PRESETS[preset] : undefined;
    if (!perms) throw new BridgeError("INVALID_PRESET", `unknown preset '${preset}'. Use one of: ${Object.keys(PRESETS).join(", ")}`);
    let real: string;
    try {
      real = realpathSync.native(root);
      if (!statSync(real).isDirectory()) throw new Error("not a directory");
    } catch {
      throw new BridgeError("PROJECT_ROOT_INVALID", `'${root}' is not an existing directory`);
    }
    if (isWithin(real, appDataDir()) || isWithin(appDataDir(), real)) {
      throw new BridgeError("PROJECT_ROOT_PROTECTED", "a project cannot contain or live inside the bridge data folder");
    }
    const label = name?.trim() || basename(real) || real;
    const slug = label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 24) || "project";
    const project: Project = { id: `${slug}-${randomBytes(2).toString("hex")}`, name: label, root: real, permissions: { ...perms }, createdAt: nowIso() };
    this.update((c) => {
      if (c.projects.some((p) => p.root.toLowerCase() === real.toLowerCase())) throw new BridgeError("PROJECT_EXISTS", `'${real}' is already registered`);
      c.projects.push(project);
    });
    return project;
  }
}

/** Applies a time-limited Full grant: expired grants fall back to approval, never to the previous broader mode. */
export function effectiveProject(p: Project, now = Date.now()): Project {
  const until = p.permissions.commandsFullUntil;
  if (!until) return p;
  const active = Date.parse(until) > now;
  return { ...p, permissions: { ...p.permissions, commands: active ? "full" : "approve", commandsFullUntil: active ? until : null } };
}

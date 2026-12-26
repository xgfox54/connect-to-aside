import { mkdtempSync, readFileSync, readdirSync, rmSync, utimesSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

const original = process.env.CTA_DATA_DIR;
afterEach(() => {
  if (original === undefined) delete process.env.CTA_DATA_DIR;
  else process.env.CTA_DATA_DIR = original;
  vi.resetModules();
});

async function load(dir: string) {
  process.env.CTA_DATA_DIR = dir;
  vi.resetModules();
  return import("../../src/core/bridgeLog.js");
}

describe("bridge log", () => {
  it("appends one JSON line per event with pid, version and the event detail", async () => {
    const dir = mkdtempSync(join(tmpdir(), "cta-bridgelog-"));
    try {
      const { bridgeLog, errorDetail } = await load(dir);
      bridgeLog("start", { mode: "stdio" });
      bridgeLog("uncaught_exception", { mode: "stdio", ...errorDetail(new TypeError("fixture failure")) });
      const files = readdirSync(join(dir, "logs"));
      expect(files).toHaveLength(1);
      expect(files[0]).toMatch(/^bridge-\d{4}-\d{2}-\d{2}\.jsonl$/);
      const lines = readFileSync(join(dir, "logs", files[0]!), "utf8").trim().split("\n").map((line) => JSON.parse(line));
      expect(lines.map((line) => line.event)).toEqual(["start", "uncaught_exception"]);
      expect(lines[0]).toMatchObject({ pid: process.pid, mode: "stdio" });
      expect(typeof lines[0].version).toBe("string");
      expect(lines[1]).toMatchObject({ name: "TypeError", message: "fixture failure" });
      expect(lines[1].stack).toContain("fixture failure");
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  it("shortens long messages and describes values that are not errors", async () => {
    const { errorDetail } = await load(mkdtempSync(join(tmpdir(), "cta-bridgelog-")));
    expect(errorDetail(new Error("x".repeat(5000))).message).toHaveLength(2000);
    expect(errorDetail("plain reason")).toEqual({ message: "plain reason" });
    expect(errorDetail(undefined)).toEqual({ message: "undefined" });
  });

  it("removes bridge logs older than 14 days and keeps other files", async () => {
    const dir = mkdtempSync(join(tmpdir(), "cta-bridgelog-"));
    try {
      mkdirSync(join(dir, "logs"));
      const old = join(dir, "logs", "bridge-2020-01-01.jsonl");
      const other = join(dir, "logs", "tunnel-2020-01-01.log");
      writeFileSync(old, "{}\n");
      writeFileSync(other, "kept\n");
      const past = new Date(Date.now() - 20 * 86_400_000);
      utimesSync(old, past, past);
      utimesSync(other, past, past);
      const { bridgeLog } = await load(dir);
      bridgeLog("start");
      const names = readdirSync(join(dir, "logs"));
      expect(names).not.toContain("bridge-2020-01-01.jsonl");
      expect(names).toContain("tunnel-2020-01-01.log");
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  it("does not throw when the log directory cannot be created", async () => {
    const dir = mkdtempSync(join(tmpdir(), "cta-bridgelog-"));
    try {
      writeFileSync(join(dir, "logs"), "a file where the directory should be");
      const { bridgeLog } = await load(dir);
      expect(() => bridgeLog("start")).not.toThrow();
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});

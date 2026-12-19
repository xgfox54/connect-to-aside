import { describe, expect, it } from "vitest";
import { join, resolve } from "node:path";
import { checkReplSchema } from "../../src/adapters/aside/compat.js";
import { resolveAsideCli } from "../../src/adapters/aside/cliPath.js";

const base = { type: "object", properties: { title: { type: "string" }, code: { type: "string" } }, required: ["title", "code"] };
const check = (schema: unknown, hash: string | null = "other", accepted: string | null = null) => checkReplSchema(schema, hash, "verified-hash", accepted);

describe("repl schema compatibility", () => {
  it("marks the tested schema as verified", () => {
    expect(check(base, "verified-hash")).toMatchObject({ ok: true, mode: "verified" });
  });
  it("accepts added optional fields such as profile_id", () => {
    const schema = { ...base, properties: { ...base.properties, profile_id: { type: "string", minLength: 1 }, timeout: { type: "number" } } };
    expect(check(schema)).toEqual({ ok: true, mode: "compatible", optionalFields: ["profile_id", "timeout"] });
  });
  it("accepts the Aside CLI 2.26 schema with code minLength 1 and an optional title", () => {
    const cli226 = {
      type: "object",
      properties: {
        code: { type: "string", minLength: 1, description: "JS to run in Aside Browser." },
        profile_id: { description: "Profile ID from browser_profiles (omit to keep current).", type: "string", minLength: 1 },
        agent: { description: "Your app name.", type: "string" },
        title: { description: "Short task title.", type: "string" },
        session_title: { type: "string" },
      },
      required: ["code"], $schema: "http://json-schema.org/draft-07/schema#",
    };
    expect(check(cli226)).toEqual({ ok: true, mode: "compatible", optionalFields: ["agent", "profile_id", "session_title"] });
  });
  it.each([0, 1])("accepts minLength %s on title and code", (minLength) => {
    const schema = { ...base, properties: { title: { type: "string", minLength }, code: { type: "string", minLength } } };
    expect(check(schema).ok).toBe(true);
  });
  it.each([
    ["a new required field", { ...base, properties: { ...base.properties, session: { type: "string" } }, required: ["title", "code", "session"] }, "requires session"],
    ["code that is no longer a string", { ...base, properties: { ...base.properties, code: { type: "array" } } }, "'code' is no longer a string"],
    ["a removed title field", { ...base, properties: { code: { type: "string" } } }, "no longer accepts 'title'"],
    ["a code length limit", { ...base, properties: { ...base.properties, code: { type: "string", maxLength: 100 } } }, "limits the code length"],
    ["a title length limit", { ...base, properties: { ...base.properties, title: { type: "string", maxLength: 1 } } }, "title"],
    ["a minimum code length", { ...base, properties: { ...base.properties, code: { type: "string", minLength: 500 } } }, "code"],
    ["a code minLength of 2", { ...base, properties: { ...base.properties, code: { type: "string", minLength: 2 } } }, "'code' has an unsupported constraint 'minLength'"],
    ["a fractional title minLength", { ...base, properties: { ...base.properties, title: { type: "string", minLength: 0.5 } } }, "'title' has an unsupported constraint 'minLength'"],
    ["a non-numeric code minLength", { ...base, properties: { ...base.properties, code: { type: "string", minLength: "1" } } }, "'code' has an unsupported constraint 'minLength'"],
    ["a composed constraint", { ...base, allOf: [{ properties: { code: { maxLength: 1 } } }] }, "allOf"],
    ["a conditional constraint", { ...base, if: { required: ["code"] }, then: false }, "if"],
    ["a property dependency", { ...base, dependentRequired: { code: ["session"] } }, "dependentRequired"],
    ["a reference on code", { ...base, properties: { ...base.properties, code: { type: "string", $ref: "#/$defs/code" } } }, "$ref"],
    ["a restricted title", { ...base, properties: { ...base.properties, title: { type: "string", enum: ["x"] } } }, "'title' now restricts"],
    ["a non-object input", { type: "string" }, "no longer an object"],
    ["a missing required list", { type: "object", properties: base.properties }, "required list is missing"],
  ])("refuses %s", (_name, schema, reason) => {
    const result = check(schema);
    expect(result.ok).toBe(false);
    expect(result.ok ? "" : result.reason).toContain(reason);
  });
  it("lets the user accept a refused schema by hash", () => {
    const schema = { ...base, required: ["title", "code", "session"] };
    expect(check(schema, "h1", "h1")).toMatchObject({ ok: true, mode: "accepted" });
    expect(check(schema, "h1", "h2").ok).toBe(false);
  });
});

describe("Aside CLI location", () => {
  const local = resolve("fake-localappdata");
  const root = join(local, "Aside", "CLI");
  const files = (existing: string[], link: string | null, versions: string[] = []) => ({
    exists: (path: string) => existing.includes(path),
    readlink: (path: string) => { if (path === join(root, "current") && link) return link; throw new Error("EINVAL"); },
    list: (path: string) => { if (path === join(root, "versions", "win-x64")) return versions; throw new Error("ENOENT"); },
  });
  it("uses a configured path as is and reports it missing when the file is gone", () => {
    expect(resolveAsideCli("D:\\aside.exe", local, { fs: files(["D:\\aside.exe"], null) })).toEqual({ path: "D:\\aside.exe", via: "configured" });
    expect(resolveAsideCli("D:\\aside.exe", local, { fs: files([], null) })).toEqual({ path: "D:\\aside.exe", via: "missing" });
  });
  it("launches the junction target directly so Redirection Guard cannot hide it", () => {
    const target = join(root, "versions", "win-x64", "1.26.1023.1115");
    // Under Redirection Guard current\aside.exe does not exist for the process, but the target does.
    expect(resolveAsideCli(null, local, { fs: files([join(target, "aside.exe")], target) })).toEqual({ path: join(target, "aside.exe"), via: "current_link" });
  });
  it("resolves a relative junction target against the CLI folder", () => {
    const target = join(root, "versions", "win-x64", "2.0.0");
    expect(resolveAsideCli(null, local, { fs: files([join(target, "aside.exe")], join("versions", "win-x64", "2.0.0")) }).path).toBe(join(target, "aside.exe"));
  });
  it("uses current when it is a plain folder", () => {
    const plain = join(root, "current", "aside.exe");
    expect(resolveAsideCli(null, local, { fs: files([plain], null) })).toEqual({ path: plain, via: "current" });
  });
  it("falls back to the newest installed version", () => {
    const versions = join(root, "versions", "win-x64");
    const found = files([join(versions, "1.26.1022.0", "aside.exe"), join(versions, "1.26.1023.1115", "aside.exe"), join(versions, "1.9.0", "aside.exe")], null, ["1.9.0", "1.26.1022.0", "1.26.1023.1115", "notes"]);
    expect(resolveAsideCli(null, local, { fs: found, architecture: "x64" })).toEqual({ path: join(versions, "1.26.1023.1115", "aside.exe"), via: "versions" });
  });
  it("reports missing when nothing is installed", () => {
    expect(resolveAsideCli(null, local, { fs: files([], null) }).via).toBe("missing");
  });
  it("finds the native ARM64 CLI when current is missing", () => {
    const directory = join(root, "versions", "win-arm64");
    const executable = join(directory, "1.26.1107.24", "aside.exe");
    const fs = {
      exists: (path: string) => path === executable,
      readlink: () => { throw new Error("missing"); },
      list: (path: string) => path === directory ? ["1.26.1107.24"] : [],
    };
    expect(resolveAsideCli(null, local, { fs, architecture: "arm64" })).toEqual({ path: executable, via: "versions" });
  });
});

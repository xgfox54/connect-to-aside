import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AdminServer, adminToken } from "../../src/admin/server.js";
import { checkUrl } from "../../src/adapters/aside/urlPolicy.js";
import { ConfigStore } from "../../src/core/config.js";
import { Core } from "../../src/core/core.js";
import { dataPath } from "../../src/core/appdata.js";
import { LocalApprovalOAuth } from "../../src/security/oauth.js";
import { sandbox } from "../helpers.js";

let core: Core;
let admin: AdminServer;
beforeEach(async () => {
  sandbox();
  core = new Core();
  core.config.update(c => { c.browser.allowedLoopbackPorts = [3000]; });
  admin = new AdminServer(core, new LocalApprovalOAuth(dataPath("oauth.json")), 0);
  await admin.start();
});
afterEach(async () => {
  await admin.stop();
  await core.runner.cancelAll();
  await core.aside.close();
});
const save = (body: unknown, authenticated = true) => fetch(`http://127.0.0.1:${admin.port}/api/browser`, {
  method: "POST",
  headers: { "Content-Type": "application/json", ...(authenticated ? { "X-CTA-Admin": adminToken() } : {}) },
  body: JSON.stringify(body),
});
const policy = () => ({ ...core.config.get().browser, bridgePorts: [47900, 47901, admin.port] });

describe("local address settings", () => {
  it("saves OpenCodex plus existing ports, deduplicates, persists and applies the policy", async () => {
    const response = await save({ allowedLoopbackAddresses: ["http://localhost:3000", "http://127.0.0.1:10100/", "http://localhost:10100", "10100"] });
    expect(response.status).toBe(200);
    expect(new ConfigStore().get().browser.allowedLoopbackPorts).toEqual([3000, 10100]);
    expect(checkUrl("http://127.0.0.1:10100/", policy()).port).toBe("10100");
    expect(checkUrl("http://localhost:10100/", policy()).port).toBe("10100");
    expect(() => checkUrl("http://127.0.0.1:10101/", policy())).toThrow(expect.objectContaining({ code: "LOOPBACK_PORT_NOT_ALLOWED" }));
    const state = await fetch(`http://127.0.0.1:${admin.port}/api/state`, { headers: { "X-CTA-Admin": adminToken() } });
    expect((await state.json()).browserConfig.allowedLoopbackPorts).toEqual([3000, 10100]);
  });

  it("removes a saved address without changing other permissions", async () => {
    await save({ allowedLoopbackAddresses: ["3000", "10100"] });
    const originalAccess = core.config.get().browser.access;
    expect((await save({ allowedLoopbackAddresses: ["3000"] })).status).toBe(200);
    expect(core.config.get().browser.access).toBe(originalAccess);
    expect(() => checkUrl("http://localhost:10100/", policy())).toThrow(expect.objectContaining({ code: "LOOPBACK_PORT_NOT_ALLOWED" }));
    expect((await save({ allowedLoopbackAddresses: [] })).status).toBe(200);
    expect(core.config.get().browser.allowedLoopbackPorts).toEqual([]);
  });

  it.each([
    "http://127.0.0.1:47901", "http://localhost:47900", "http://[::ffff:127.0.0.1]:47901",
    "http://example.com:10100", "file:///C:/Windows", "http://localhost:0", "http://localhost:65536",
    "http://user:secret@localhost:10100", "http://localhost:10100/path", "http://localhost:10100/?token=secret",
    "http://localhost:10100/#fragment", "not a URL", 10100, null,
  ])("rejects invalid or protected entry %s without partially saving", async (entry) => {
    const original = structuredClone(core.config.get());
    const response = await save({ access: "full", allowedOrigins: [], allowedLoopbackAddresses: ["10100", entry] });
    expect(response.status).toBe(400);
    expect(core.config.get()).toEqual(original);
    expect(new ConfigStore().get()).toEqual(original);
  });

  it("blocks the active admin port even when it differs from the configured port", async () => {
    expect((await save({ allowedLoopbackAddresses: [`http://127.0.0.1:${admin.port}`] })).status).toBe(400);
  });

  it("requires local authentication and validates the list type", async () => {
    expect((await save({ allowedLoopbackAddresses: ["10100"] }, false)).status).toBe(401);
    expect((await save({ allowedLoopbackAddresses: "10100" })).status).toBe(400);
    expect((await save({ allowedLoopbackAddresses: Array.from({ length: 101 }, () => "10100") })).status).toBe(400);
    expect(core.config.get().browser.allowedLoopbackPorts).toEqual([3000]);
  });

  it("retains the previous port-list API and external wildcard behavior", async () => {
    expect((await save({ allowedLoopbackPorts: [10100], allowedOrigins: ["*"] })).status).toBe(200);
    expect(core.config.get().browser.allowedLoopbackPorts).toEqual([10100]);
    expect(checkUrl("https://example.com/", policy()).host).toBe("example.com");
    expect(() => checkUrl("http://localhost:8080/", policy())).toThrow(expect.objectContaining({ code: "LOOPBACK_PORT_NOT_ALLOWED" }));
  });
});

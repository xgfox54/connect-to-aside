import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Core } from "../../src/core/core.js";
import { AdminServer, adminToken } from "../../src/admin/server.js";
import { LocalApprovalOAuth } from "../../src/security/oauth.js";
import { buildMcpServer } from "../../src/mcp/tools.js";
import { dataPath } from "../../src/core/appdata.js";
import { BridgeError } from "../../src/core/util.js";
import { sandbox } from "../helpers.js";

let core: Core;
let admin: AdminServer;
let client: Client;
let closeServer: () => Promise<void>;
let projectId: string;
const tab = { targetId: "fixture-tab", title: "Fixture", url: "https://fixture.example/", active: true };
beforeEach(async () => {
  const { ws } = sandbox();
  core = new Core();
  projectId = core.config.addProject(ws, "health fixture", "full-access").id;
  const server = buildMcpServer(core);
  const [remote, local] = InMemoryTransport.createLinkedPair();
  client = new Client({ name: "browser-health-fixture", version: "1" });
  await server.connect(local); await client.connect(remote);
  closeServer = () => server.close();
  admin = new AdminServer(core, new LocalApprovalOAuth(dataPath("oauth.json")), 0);
  await admin.start();
});
afterEach(async () => {
  vi.restoreAllMocks();
  await client.close(); await closeServer(); await admin.stop();
  await core.runner.cancelAll(); await core.aside.close();
});
const call = (name: string, args: Record<string, unknown> = {}) => client.callTool({ name, arguments: args });
const post = (args: unknown, authed = true) => fetch(`http://127.0.0.1:${admin.port}/api/browser/probe`, {
  method: "POST", headers: { "Content-Type": "application/json", ...(authed ? { "X-CTA-Admin": adminToken() } : {}) }, body: JSON.stringify(args),
});

describe("cached state and authorized explicit probe", () => {
  it("keeps cached MCP and admin status independent of Aside calls", async () => {
    const aside = vi.spyOn(core.aside, "json");
    await call("runtime_status"); await call("browser_status");
    await fetch(`http://127.0.0.1:${admin.port}/api/state`, { headers: { "X-CTA-Admin": adminToken() } });
    expect(aside).not.toHaveBeenCalled();
    expect(core.aside.state.checkedAt).toBeNull();
  });
  it("coalesces overlapping probes into a nonchanging tab-list query", async () => {
    const entered = Promise.withResolvers<void>();
    const result = Promise.withResolvers<{ value: typeof tab[]; images: [] }>();
    const aside = vi.spyOn(core.aside, "json").mockImplementation(() => { entered.resolve(); return result.promise; });
    const first = call("browser_status", { probe: true });
    await entered.promise;
    const second = core.browserStatus(true);
    expect((await core.browserStatus()).browser.probe.status).toBe("running");
    expect(core.browserRequests.view()).toMatchObject({ attempted: 1, inFlight: 1, diagnosticRequests: 1 });
    result.resolve({ value: [tab], images: [] });
    const [one, two] = await Promise.all([first, second]);
    expect(one.isError).not.toBe(true);
    expect(two.browser.probe).toMatchObject({ status: "succeeded", scope: "allowed_tab_list", visibleTabs: 1 });
    expect(two.browser.probe.completedAt).toBeTypeOf("string");
    expect(aside).toHaveBeenCalledTimes(1);
    const options = aside.mock.calls[0]?.[2];
    expect(options).toMatchObject({ purpose: "diagnostic", timeoutMs: 10000 });
    expect(core.browserRequests.view()).toMatchObject({ succeeded: 1, inFlight: 0, diagnosticRequests: 1 });
    const code = aside.mock.calls[0]?.[1] ?? "";
    expect(code).toContain("listBrowserTabs()");
    expect(code).not.toMatch(/openTab|attachBrowserTab|\.click\(|\.goto\(/);
  });
  it("keeps actual failed probe distinct from an unconfirmed cached state", async () => {
    vi.spyOn(core.aside, "json").mockRejectedValue(new BridgeError("BROWSER_CALL_FAILED", "fixture transport timeout", { category: "timeout" }));
    const out = await call("browser_status", { probe: true });
    expect(out).toMatchObject({ isError: true, structuredContent: { status: "failed", error: { code: "BROWSER_CALL_FAILED", details: { probe: { status: "failed" } } } } });
    const cached = await core.browserStatus();
    expect(cached.browser.probe.status).toBe("failed");
    expect(cached.browser.probe.error?.details?.category).toBe("timeout");
  });
  it.each(["off", "connection"])("refuses explicit probe when %s permission disallows it", async (restriction) => {
    core.config.update(c => { if (restriction === "off") c.browser.access = "off"; else c.connectionEnabled = false; });
    const aside = vi.spyOn(core.aside, "json");
    const out = await call("browser_status", { probe: true });
    expect(out).toMatchObject({ isError: true, structuredContent: { error: { code: restriction === "off" ? "PERMISSION_DENIED" : "CONNECTION_DISABLED" } } });
    expect(aside).not.toHaveBeenCalled();
  });
  it("authenticates the new local route before performing a probe", async () => {
    const aside = vi.spyOn(core.aside, "json");
    expect((await post({}, false)).status).toBe(401);
    expect(aside).not.toHaveBeenCalled();
  });
  it("requires CSRF header even with a valid admin session cookie", async () => {
    const page = await fetch(`http://127.0.0.1:${admin.port}/`, { headers: { "Sec-Fetch-Site": "none" } });
    const cookie = (page.headers.get("set-cookie") ?? "").split(";")[0] ?? "";
    const aside = vi.spyOn(core.aside, "json");
    const response = await fetch(`http://127.0.0.1:${admin.port}/api/browser/probe`, { method: "POST", headers: { Cookie: cookie, "Content-Type": "application/json" }, body: "{}" });
    expect(response.status).toBe(401);
    expect(aside).not.toHaveBeenCalled();
  });
  it("rejects additional local probe parameters rather than exposing arbitrary code", async () => {
    const aside = vi.spyOn(core.aside, "json");
    expect((await post({ code: "fixture" })).status).toBe(400);
    expect(aside).not.toHaveBeenCalled();
  });
  it("performs an authorized local probe and includes its scoped result", async () => {
    vi.spyOn(core.aside, "json").mockResolvedValue({ value: [tab], images: [] });
    const response = await post({});
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ browser: { probe: { status: "succeeded", visibleTabs: 1, scope: "allowed_tab_list" } } });
  });
});

describe("public browser requests and independent local execution", () => {
  it("counts a successful request once despite multiple internal REPL calls", async () => {
    const snapshot = { ...tab, tree: "fixture tree", epoch: 1 };
    vi.spyOn(core.aside, "json").mockResolvedValueOnce({ value: [tab], images: [] }).mockResolvedValueOnce({ value: snapshot, images: [] });
    await call("browser_observe", { targetId: tab.targetId });
    expect(core.browserRequests.view()).toMatchObject({ attempted: 1, succeeded: 1, failed: 0, inFlight: 0, byTool: { browser_observe: { attempted: 1 } } });
  });
  it("records pending approval as a separate result instead of successful execution", async () => {
    const snapshotId = core.aside.recordSnapshot(tab.targetId, tab.url, 1);
    const out = await call("browser_act", { targetId: tab.targetId, snapshotId, action: "click", ref: "e1", effect: "external_submit", clientRequestId: "stats-pending-submit" });
    expect(out.structuredContent?.status).toBe("awaiting_approval");
    expect(core.browserRequests.view()).toMatchObject({ attempted: 1, succeeded: 0, failed: 0, awaitingApproval: 1 });
  });
  it("marks timeout failure and replays its receipt without repeating a change", async () => {
    const snapshotId = core.aside.recordSnapshot(tab.targetId, tab.url, 1);
    const aside = vi.spyOn(core.aside, "json").mockRejectedValue(new BridgeError("BROWSER_CALL_FAILED", "fixture timeout", { category: "timeout" }));
    const args = { targetId: tab.targetId, snapshotId, action: "click", ref: "e1", effect: "page_state", clientRequestId: "stats-timeout-change" };
    const first = await call("browser_act", args);
    const replay = await call("browser_act", args);
    expect(first.structuredContent).toMatchObject({ status: "failed", effectStatus: "unknown" });
    expect(replay.structuredContent).toMatchObject({ operationId: first.structuredContent?.operationId, replayed: true });
    expect(aside).toHaveBeenCalledTimes(1);
    expect(core.browserRequests.view()).toMatchObject({ attempted: 2, failed: 2, succeeded: 0 });
  });
  it("allows local files and commands to work while browser communication fails", async () => {
    vi.spyOn(core.aside, "json").mockRejectedValue(new BridgeError("BROWSER_UNAVAILABLE", "fixture unavailable"));
    await call("browser_tabs");
    const file = await call("file_create", { projectId, path: "independent.txt", content: "hello fixture", clientRequestId: "independent-file" });
    const start = await call("command_start", { projectId, argv: [process.execPath, "-e", "process.stdout.write('independent')"], clientRequestId: "independent-command" });
    const jobId = start.structuredContent?.jobId;
    if (typeof jobId !== "string") throw new TypeError("missing fixture jobId");
    await core.runner.get(jobId).done;
    const job = await call("command_status", { jobId });
    expect(file.structuredContent?.status).toBe("succeeded");
    expect(job.structuredContent).toMatchObject({ job: { status: "succeeded", stdout: "independent" } });
  });
});

describe("local profile management", () => {
  const request = (path: string, body?: unknown, authed = true) => fetch(`http://127.0.0.1:${admin.port}/api/browser/${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { "Content-Type": "application/json", ...(authed ? { "X-CTA-Admin": adminToken() } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  it("requires local authentication for listing and selecting profiles", async () => {
    expect((await request("profiles", undefined, false)).status).toBe(401);
    expect((await request("profile", { profileId: null }, false)).status).toBe(401);
  });
  it("rejects extra parameters without changing the selected profile", async () => {
    core.config.update((config) => { config.browser.profileId = "saved-profile"; });
    const response = await request("profile", { profileId: null, host: "remote" });
    expect(response.status).toBe(400);
    expect(core.config.get().browser.profileId).toBe("saved-profile");
  });
  it("resets an explicitly selected profile without connecting or running a model", async () => {
    core.config.update((config) => { config.browser.profileId = "saved-profile"; config.browser.account = "u1:inline-profile"; });
    const response = await request("profile", { profileId: null });
    expect(response.status).toBe(200);
    expect(core.config.get().browser).toMatchObject({ profileId: null, account: "u1" });
    expect(core.aside.state.checkedAt).toBeNull();
  });
  it("preserves the saved profile when the local CLI cannot list profiles", async () => {
    core.config.update((config) => { config.browser.profileId = "saved-profile"; config.browser.asideCli = "Z:\\missing-aside-cli.exe"; });
    const response = await request("profile", { profileId: "new-profile" });
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: "BROWSER_UNAVAILABLE" });
    expect(core.config.get().browser.profileId).toBe("saved-profile");
  });
});

import { afterEach, describe, expect, it, vi } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { AsideAdapter } from "../../src/adapters/aside/adapter.js";
import { tabsSchema, snapshotSchema, actSchema, batchSchema, downloadSchema, screenshotSchema } from "../../src/adapters/aside/result-schemas.js";
import { defaultConfig } from "../../src/core/config.js";
import { BridgeError, sha256, stableStringify } from "../../src/core/util.js";
import { templates } from "../../src/adapters/aside/templates.js";

describe("read template boundaries", () => {
  async function run(kind: "observe" | "screenshot" | "download", options: { changingSize?: boolean; initialUrl?: string; changeDuringRead?: boolean } = {}) {
    let url = options.initialUrl ?? "https://fixture.test/";
    let tick = 0;
    const output = vi.fn();
    const capture = vi.fn(async () => { if (options.changeDuringRead) url = "https://changed.test/"; return "image"; });
    const show = vi.fn(async (_method: string, tab: { targetId: string }) => ({ created: false, targetId: tab.targetId }));
    const pg = { targetId: "tab", url: () => url, title: async () => "fixture", ensureAccess: async () => undefined,
      _sendToTarget: show, evaluate: async () => options.changingSize ? String(tick++) : "100x100", screenshot: capture };
    const read = vi.fn(async () => { if (options.changeDuringRead) url = "https://changed.test/"; return { tree: "fixture" }; });
    const fetcher = vi.fn(async () => { if (options.changeDuringRead) url = "https://changed.test/"; return new Response("fixture"); });
    const code = templates[kind]({ targetId: "tab", interactive: true, fullPage: false, url: "/file", maxBytes: 100, expectUrl: "https://fixture.test/" } as never);
    const execute = new Function("page", "attachBrowserTab", "snapshot", "listBrowserTabs", "sleep", "display", "console", "fetch", "Buffer", "Date", `return (async () => { ${code} })()`);
    let clock = 0;
    const result = execute(pg, async () => undefined, read, async () => [{ active: true, targetId: "previous", url: "https://fixture.test/previous" }], async (ms: number) => { clock += ms; }, output, { log: output }, fetcher, Buffer, { now: () => clock });
    return { result, capture, show, read, fetcher, output };
  }
  it("refuses capture when viewport never stays stable and restores previous tab", async () => {
    const r = await run("screenshot", { changingSize: true });
    await expect(r.result).rejects.toThrow("CTA_UNSTABLE");
    expect(r.capture).not.toHaveBeenCalled();
    expect(r.show).toHaveBeenLastCalledWith("Aside.controlTab", expect.objectContaining({ targetId: "previous" }), expect.anything());
  });
  it("captures a stable viewport and restores previous tab", async () => {
    const r = await run("screenshot"); await r.result;
    expect(r.capture).toHaveBeenCalledTimes(1);
    expect(r.show).toHaveBeenCalledTimes(2);
  });
  it.each(["observe", "screenshot", "download"] as const)("blocks changed URL before %s", async (kind) => {
    const r = await run(kind, { initialUrl: "https://changed.test/" });
    await expect(r.result).rejects.toThrow("CTA_STALE");
    expect(r.capture).not.toHaveBeenCalled(); expect(r.read).not.toHaveBeenCalled(); expect(r.fetcher).not.toHaveBeenCalled();
  });
  it.each(["observe", "screenshot", "download"] as const)("discards %s result when URL changes during read", async (kind) => {
    const r = await run(kind, { changeDuringRead: true });
    await expect(r.result).rejects.toThrow("CTA_STALE");
    expect(r.output).not.toHaveBeenCalled();
  });
});

const schema = { type: "object" as const, properties: { title: { type: "string" }, code: { type: "string" } }, required: ["title", "code"] };
// Fake CLI folders: the adapter must not look at the real Aside installation during tests.
const present = { exists: () => true, readlink: () => "C:\\Aside\\CLI\\versions\\win-x64\\1.0.0", list: () => [] };
const absent = { exists: () => false, readlink: () => { throw new Error("not a link"); }, list: () => [] };
const adapters: AsideAdapter[] = [];
const servers: Server[] = [];
const text = (value: string) => ({ content: [{ type: "text" as const, text: value }] });
function fixture(response: () => Promise<ReturnType<typeof text> & { isError?: boolean }> = async () => text("@@CTA@@[]"), toolSchema: object = schema) {
  const config = defaultConfig();
  config.browser.acceptedReplSchemaHash = sha256(stableStringify(schema));
  const calls: string[] = [];
  const launches: string[][] = [];
  const transports: InMemoryTransport[] = [];
  const clients: Client[] = [];
  const adapter = new AsideAdapter(() => config, { fs: present, create: (_cli, args) => {
    launches.push(args);
    const [transport, peer] = InMemoryTransport.createLinkedPair();
    transports.push(peer);
    const server = new Server({ name: "fixture", version: "1" }, { capabilities: { tools: {} } });
    server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: [{ name: "repl", inputSchema: toolSchema }, { name: "exec", inputSchema: schema }] }) as never);
    server.setRequestHandler(CallToolRequestSchema, async (request) => { calls.push(request.params.name); return response(); });
    void server.connect(peer);
    servers.push(server);
    const client = new Client({ name: "test", version: "1" });
    clients.push(client);
    return { client, transport };
  } });
  adapters.push(adapter);
  return { adapter, config, calls, transports, clients, launches };
}
afterEach(async () => {
  await Promise.all(adapters.splice(0).map((adapter) => adapter.close()));
  await Promise.all(servers.splice(0).map((server) => server.close()));
  vi.useRealTimers();
});
describe("Aside adapter using SDK wire transport", () => {
  it.each([
    "Failed to request daemon auth challenge: fetch failed\nAside isn't running on this machine.\nprivate-payload",
    "Aside Browser is not running on this PC. private-payload",
  ])("reports a stopped Aside browser and reconnects after it starts: %s", async (output) => {
    let responses = 0;
    const { adapter, clients } = fixture(async () => ++responses === 1 ? { ...text(output), isError: true } : text("@@CTA@@[]"));
    await expect(adapter.json("tabs", "fixed-template", { schema: tabsSchema })).rejects.toMatchObject({
      code: "BROWSER_NOT_RUNNING", details: { category: "connection", recovery: expect.stringContaining("Aside Browser") },
    });
    expect(adapter.state.state).toBe("degraded");
    expect(JSON.stringify(adapter.state.lastError)).not.toContain("private-payload");
    expect(adapter.state.lastError?.recovery).not.toContain("operation result");
    await adapter.json("tabs after browser start", "fixed-template", { schema: tabsSchema });
    expect(clients).toHaveLength(2);
    expect(adapter.state.state).toBe("ready");
  });
  it("does not treat a successful page title about a stopped browser as a connection failure", async () => {
    const tabs = [{ targetId: "fixture", title: "Aside isn't running on this machine.", url: "https://fixture.test/", active: true }];
    const { adapter } = fixture(async () => text("@@CTA@@" + JSON.stringify(tabs)));
    expect((await adapter.json("tabs", "fixed-template", { schema: tabsSchema })).value).toEqual(tabs);
  });
  it.each([["Page.captureScreenshot timed out; private payload", "timeout"], ["CDP connection not ready; private payload", "connection"]])("classifies browser backend failure without exposing output: %s", async (output, category) => {
    let responses = 0;
    const { adapter, calls, clients } = fixture(async () => ++responses === 1 ? { ...text(output), isError: true } : text("@@CTA@@[]"));
    await expect(adapter.json("screenshot", "fixed-template", { schema: screenshotSchema })).rejects.toMatchObject({ code: "BROWSER_CALL_FAILED", details: { category } });
    expect(adapter.state.state).toBe("degraded");
    expect(adapter.state.replStats).toMatchObject({ attempted: 1, succeeded: 0, failed: 1 });
    expect(JSON.stringify(adapter.state.lastError)).not.toContain("private payload");
    expect(calls).toEqual(["repl"]);
    expect(adapter.state.lastError?.source).toBe("browser_task");
    await adapter.json("tabs after task failure", "fixed-template", { schema: tabsSchema });
    expect(clients).toHaveLength(1);
    expect(calls).toEqual(["repl", "repl"]);
  });
  it("rechecks policy after connecting before any REPL dispatch", async () => {
    const { adapter, calls } = fixture();
    await expect(adapter.json("tabs", "fixed-template", { schema: tabsSchema, beforeCall: () => { throw new BridgeError("CONNECTION_DISABLED", "private policy payload"); } })).rejects.toMatchObject({ code: "CONNECTION_DISABLED" });
    expect(calls).toEqual([]);
    expect(adapter.state.replStats.attempted).toBe(0);
    expect(JSON.stringify(adapter.state.lastError)).not.toContain("private");
  });
  it("reports missing CLI without starting a client or attempting REPL", async () => {
    const adapter = new AsideAdapter(defaultConfig, { fs: absent, create: () => { throw new Error("must not create"); } });
    adapters.push(adapter);
    await expect(adapter.json("tabs", "fixed-template", { schema: tabsSchema })).rejects.toMatchObject({ code: "BROWSER_UNAVAILABLE", details: { category: "cli_missing" } });
    expect(adapter.state.state).toBe("blocked");
    expect(adapter.state.replStats.attempted).toBe(0);
  });
  it("bounds connection initialization and closes its transport", async () => {
    vi.useFakeTimers();
    const [transport] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: "timeout-test", version: "1" });
    const adapter = new AsideAdapter(defaultConfig, { fs: present, create: () => ({ client, transport }) });
    adapters.push(adapter);
    const result = adapter.json("tabs", "fixed-template", { schema: tabsSchema, timeoutMs: 50 });
    const assertion = expect(result).rejects.toMatchObject({ details: { category: "timeout" } });
    await vi.advanceTimersByTimeAsync(50);
    await assertion;
    expect(client.transport).toBeUndefined();
    expect(adapter.state.replStats.attempted).toBe(0);
  });
  it("keeps status passive and records validated diagnostic calls separately", async () => {
    const { adapter, calls } = fixture();
    expect(adapter.state.checkedAt).toBeNull();
    expect(calls).toEqual([]);
    await adapter.json("tabs", "fixed-template", { schema: tabsSchema, purpose: "diagnostic" });
    const checkedAt = adapter.state.checkedAt;
    await adapter.json("tabs", "fixed-template", { schema: tabsSchema });
    expect(adapter.state.checkedAt).toBe(checkedAt);
    expect(adapter.callCounts.repl).toBe(2);
    expect(adapter.state.replStats).toMatchObject({ attempted: 2, succeeded: 2, failed: 0, inFlight: 0, diagnostic: { attempted: 1, succeeded: 1, failed: 0, inFlight: 0 } });
    expect(adapter.state.lastSuccessAt).not.toBeNull();
    expect(calls).toEqual(["repl", "repl"]);
  });
  it.each([
    ["secret page token", "missing_result"], ["@@CTA@@{secret", "json_parse"], ["@@CTA@@{}", "result_shape"],
    ['@@CTA@@[{"targetId":"a","title":"x"}]', "result_shape"],
  ])("rejects invalid result %s before counting success", async (output, category) => {
    const { adapter } = fixture(async () => text(output));
    await expect(adapter.json("tabs", "secret script", { schema: tabsSchema })).rejects.toMatchObject({ details: { category } });
    expect(adapter.state.replStats).toMatchObject({ attempted: 1, succeeded: 0, failed: 1, inFlight: 0 });
    expect(adapter.state.lastSuccessAt).toBeNull();
    expect(JSON.stringify(adapter.state.lastError)).not.toContain("secret");
  });
  it.each([["CTA_STALE: secret", "task", "STALE_SNAPSHOT"], ["element not found secret", "task", "BROWSER_ELEMENT_NOT_FOUND"], ["No tab found secret", "task", "BROWSER_TAB_NOT_FOUND"], ["permission denied secret", "permission", "BROWSER_SCRIPT_ERROR"]])("keeps task failure connected: %s", async (output, category, code) => {
    const { adapter } = fixture(async () => ({ ...text(output), isError: true }));
    await expect(adapter.json("action", "fixed-template", { schema: tabsSchema })).rejects.toMatchObject({ code, details: { category } });
    expect(adapter.state.state).toBe("ready");
    expect(adapter.state.lastError?.message).not.toContain("secret");
    if (code === "STALE_SNAPSHOT") expect(adapter.state.lastError?.reason).toBe("stale_snapshot");
    if (code === "BROWSER_TAB_NOT_FOUND") expect(adapter.state.lastError?.reason).toBe("tab_not_found");
    if (code === "BROWSER_ELEMENT_NOT_FOUND") expect(adapter.state.lastError?.reason).toBe("target_not_found");
    expect(adapter.state.replStats.failed).toBe(1);
  });
  it("disconnect invalidates snapshots and the next request reconnects; stale callbacks do not close the new client", async () => {
    const { adapter, transports, clients, calls } = fixture();
    await adapter.json("tabs", "fixed-template", { schema: tabsSchema });
    const staleClose = clients[0]?.onclose;
    adapter.recordSnapshot("tab", "https://fixture.test", 1);
    await transports[0]?.close();
    expect(adapter.state.lastError?.category).toBe("connection_closed");
    expect(adapter.snapshots.size).toBe(0);
    await adapter.json("tabs", "fixed-template", { schema: tabsSchema });
    staleClose?.();
    expect(adapter.state.state).toBe("ready");
    expect(transports).toHaveLength(2);
    expect(calls).toEqual(["repl", "repl"]);
  });
  it("times out a mutation once, clears snapshots, and recovers only on a new request", async () => {
    vi.useFakeTimers();
    let resolveCall: (() => void) | undefined;
    const started = new Promise<void>((resolve) => { resolveCall = resolve; });
    let hang = true;
    const { adapter, calls } = fixture(async () => {
      resolveCall?.();
      if (hang) return new Promise<never>(() => undefined);
      return text("@@CTA@@[]");
    });
    adapter.recordSnapshot("tab", "https://fixture.test", 1);
    const result = adapter.json("click", "fixed-template", { schema: tabsSchema, timeoutMs: 100 });
    const assertion = expect(result).rejects.toMatchObject({ details: { category: "timeout" } });
    await started;
    expect(adapter.state.replStats.inFlight).toBe(1);
    await vi.advanceTimersByTimeAsync(100);
    await assertion;
    expect(calls).toEqual(["repl"]);
    expect(adapter.snapshots.size).toBe(0);
    expect(adapter.state.state).toBe("degraded");
    hang = false;
    await adapter.json("tabs", "fixed-template", { schema: tabsSchema });
    expect(calls).toEqual(["repl", "repl"]);
    expect(adapter.state.replStats).toMatchObject({ attempted: 2, succeeded: 1, failed: 1, inFlight: 0 });
  });
  it("blocks changed schemas before REPL and closes failed clients", async () => {
    const changed = { ...schema, properties: { ...schema.properties, session: { type: "string" } }, required: ["title", "code", "session"] };
    const { adapter, config, calls, clients } = fixture(undefined, changed);
    config.browser.acceptedReplSchemaHash = null;
    await expect(adapter.json("tabs", "fixed-template", { schema: tabsSchema })).rejects.toMatchObject({ code: "BROWSER_BLOCKED", message: expect.stringContaining("requires session") });
    expect(adapter.state.state).toBe("blocked");
    expect(adapter.state.replStats.attempted).toBe(0);
    expect(clients[0]?.transport).toBeUndefined();
    expect(calls).toEqual([]);
  });
  it("still allows an accept-schema override for a refused schema", async () => {
    const changed = { ...schema, required: ["title", "code", "session"], properties: { ...schema.properties, session: { type: "string" } } };
    const { adapter, config } = fixture(undefined, changed);
    config.browser.acceptedReplSchemaHash = sha256(stableStringify(changed));
    await adapter.json("tabs", "fixed-template", { schema: tabsSchema });
    expect(adapter.state.replCompatibility).toBe("accepted");
  });
  it("works with a newer Aside CLI that only adds optional repl fields", async () => {
    const withProfile = { ...schema, properties: { ...schema.properties, profile_id: { type: "string", minLength: 1 } } };
    const { adapter, config, calls } = fixture(undefined, withProfile);
    config.browser.acceptedReplSchemaHash = null;
    await adapter.json("tabs", "fixed-template", { schema: tabsSchema });
    expect(calls).toEqual(["repl"]);
    expect(adapter.state).toMatchObject({ state: "ready", replCompatibility: "compatible", replOptionalFields: ["profile_id"], cliResolvedVia: "current_link" });
  });
  it("connects to the Aside CLI 2.26 repl schema without accept-schema", async () => {
    const cli226 = { type: "object" as const, required: ["code"], properties: {
      code: { type: "string", minLength: 1 }, title: { type: "string" }, profile_id: { type: "string", minLength: 1 }, agent: { type: "string" }, session_title: { type: "string" } } };
    const { adapter, config, calls } = fixture(undefined, cli226);
    config.browser.acceptedReplSchemaHash = null;
    await adapter.json("tabs", "fixed-template", { schema: tabsSchema });
    expect(calls).toEqual(["repl"]);
    expect(adapter.state).toMatchObject({ state: "ready", replCompatibility: "compatible", replOptionalFields: ["agent", "profile_id", "session_title"] });
  });
  it("refuses an empty title or code before sending anything to Aside", async () => {
    const { adapter, calls } = fixture();
    await expect(adapter.repl("", "fixed")).rejects.toMatchObject({ code: "BROWSER_CALL_FAILED", details: { category: "task" } });
    await expect(adapter.repl("title", "")).rejects.toMatchObject({ code: "BROWSER_CALL_FAILED", details: { category: "task" } });
    expect(calls).toEqual([]);
    expect(adapter.state.replStats.attempted).toBe(0);
  });
  it("passes account and profile to aside mcp and reconnects when they change", async () => {
    const { adapter, config, launches } = fixture();
    await adapter.json("tabs", "fixed-template", { schema: tabsSchema });
    config.browser.account = "u1";
    config.browser.profileId = "work-profile";
    await adapter.json("tabs", "fixed-template", { schema: tabsSchema });
    await adapter.json("tabs", "fixed-template", { schema: tabsSchema });
    expect(launches).toEqual([["mcp", "--host", "local"], ["mcp", "--host", "local", "--account", "u1", "--profile", "work-profile"]]);
    expect(adapter.state.profile).toEqual({ account: "u1", profileId: "work-profile" });
  });
  it("counts a missing screenshot image as failure", async () => {
    const { adapter } = fixture(async () => text('@@CTA@@{"url":"https://fixture.test","title":"fixture"}'));
    await expect(adapter.json("screenshot", "fixed-template", { schema: screenshotSchema, requireImage: true })).rejects.toMatchObject({ code: "BROWSER_NO_IMAGE", details: { category: "result_shape" } });
    expect(adapter.state.replStats.succeeded).toBe(0);
  });
});
describe("fixed template result schemas", () => {
  const snap = { targetId: "tab", url: "https://fixture.test", title: "fixture", epoch: 1, tree: "button" };
  it("accepts snapshot and closed action outcomes while rejecting missing fields", () => {
    expect(snapshotSchema.safeParse(snap).success).toBe(true);
    expect(actSchema.safeParse({ closed: true }).success).toBe(true);
    expect(actSchema.safeParse({ closed: false }).success).toBe(false);
    expect(snapshotSchema.safeParse({ ...snap, tree: 4 }).success).toBe(false);
  });
  it("validates batch stops and download byte counts", () => {
    expect(batchSchema.safeParse({ ...snap, executed: [0], stopped: { index: 1, reason: "page_changed" } }).success).toBe(true);
    expect(batchSchema.safeParse({ ...snap, executed: [0], stopped: { index: 1, reason: "unknown" } }).success).toBe(false);
    expect(downloadSchema.safeParse({ url: "https://fixture.test/a", contentType: null, size: 1, base64: "YQ==" }).success).toBe(true);
    expect(downloadSchema.safeParse({ url: "https://fixture.test/a", contentType: null, size: 2, base64: "YQ==" }).success).toBe(false);
    expect(downloadSchema.safeParse({ url: "", contentType: null, size: 0, base64: "" }).success).toBe(false);
    expect(downloadSchema.safeParse({ url: "https://fixture.test/a", contentType: null, size: 26 * 1024 * 1024, base64: "" }).success).toBe(false);
  });
});

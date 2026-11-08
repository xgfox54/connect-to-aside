import { afterEach, describe, expect, it, vi } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { AsideAdapter } from "../../src/adapters/aside/adapter.js";
import { defaultConfig } from "../../src/core/config.js";

const adapters: AsideAdapter[] = [];
const servers: Server[] = [];
function fixture(onCall: (title: string) => Promise<void> = async () => undefined) {
  const config = defaultConfig();
  const install = { version: "1.0.0" };
  const dispatched: string[] = [];
  const adapter = new AsideAdapter(() => config, {
    fs: { exists: () => true, readlink: () => `C:\\Aside\\CLI\\versions\\win-x64\\${install.version}`, list: () => [] },
    create: (cli, args) => {
      const version = cli.includes("2.0.0") ? "2.0.0" : "1.0.0";
      const host = args[args.indexOf("--host") + 1] === "local" ? "local" : "saved-remote-host";
      const [transport, peer] = InMemoryTransport.createLinkedPair();
      const server = new Server({ name: "fixture", version }, { capabilities: { tools: {} } });
      server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: [{ name: "repl", inputSchema: {
        type: "object", properties: { title: { type: "string" }, code: { type: "string" } }, required: ["title", "code"],
      } }] }));
      server.setRequestHandler(CallToolRequestSchema, async (request) => {
        const title = String(request.params.arguments?.title);
        dispatched.push(title);
        await onCall(title);
        return { content: [{ type: "text", text: `${host}:${version}` }] };
      });
      void server.connect(peer);
      servers.push(server);
      return { client: new Client({ name: "lifecycle-test", version: "1" }), transport };
    },
  });
  adapters.push(adapter);
  return { adapter, install, config, dispatched };
}
afterEach(async () => {
  await Promise.all(adapters.splice(0).map((adapter) => adapter.close()));
  await Promise.all(servers.splice(0).map((server) => server.close()));
  vi.useRealTimers();
});

describe("Aside CLI update lifecycle", () => {
  it("uses the installed CLI on the next request and reports pending replacement without connecting", async () => {
    const { adapter, install, dispatched } = fixture();
    expect((await adapter.repl("first", "fixed")).texts).toEqual(["local:1.0.0"]);
    const old = adapter.recordSnapshot("tab", "https://fixture.test", 1);
    install.version = "2.0.0";
    expect(adapter.installation()).toMatchObject({ version: "2.0.0", updatePending: true });
    expect(dispatched).toEqual(["first"]);
    expect((await adapter.repl("second", "fixed")).texts).toEqual(["local:2.0.0"]);
    expect(() => adapter.requireSnapshot("tab", old)).toThrow(/snapshotId/);
    expect(adapter.installation().updatePending).toBe(false);
  });
  it("finishes the active request before switching and never replays it", async () => {
    const entered = Promise.withResolvers<void>();
    const finish = Promise.withResolvers<void>();
    const { adapter, install, dispatched } = fixture(async (title) => {
      if (title === "active") { entered.resolve(); await finish.promise; }
    });
    const active = adapter.repl("active", "fixed");
    await entered.promise;
    install.version = "2.0.0";
    const next = adapter.repl("next", "fixed");
    finish.resolve();
    expect((await active).texts).toEqual(["local:1.0.0"]);
    expect((await next).texts).toEqual(["local:2.0.0"]);
    expect(dispatched).toEqual(["active", "next"]);
  });
  it("rejects a mutation prepared with the previous connection before dispatch", async () => {
    const { adapter, install, dispatched } = fixture();
    await adapter.repl("observe", "fixed");
    const id = adapter.recordSnapshot("tab", "https://fixture.test", 1);
    const snapshot = adapter.requireSnapshot("tab", id);
    install.version = "2.0.0";
    await expect(adapter.repl("click", "fixed", { generation: snapshot.generation })).rejects.toMatchObject({ code: "STALE_SNAPSHOT" });
    expect(dispatched).toEqual(["observe"]);
  });
  it("does not execute a queued mutation after its timeout", async () => {
    vi.useFakeTimers();
    const entered = Promise.withResolvers<void>();
    const finish = Promise.withResolvers<void>();
    const { adapter, dispatched } = fixture(async (title) => {
      if (title === "active") { entered.resolve(); await finish.promise; }
    });
    const active = adapter.repl("active", "fixed");
    await entered.promise;
    const expired = expect(adapter.repl("expired-click", "fixed", { timeoutMs: 50 })).rejects.toMatchObject({ details: { category: "timeout" } });
    await vi.advanceTimersByTimeAsync(50);
    await expired;
    finish.resolve();
    await active;
    await adapter.repl("after", "fixed");
    expect(dispatched).toEqual(["active", "after"]);
  });
  it("refuses queued work when the selected profile changes", async () => {
    const entered = Promise.withResolvers<void>();
    const finish = Promise.withResolvers<void>();
    const { adapter, config, dispatched } = fixture(async (title) => {
      if (title === "active") { entered.resolve(); await finish.promise; }
    });
    const active = adapter.repl("active", "fixed");
    await entered.promise;
    const queued = expect(adapter.repl("old-profile-click", "fixed")).rejects.toMatchObject({ code: "STALE_SNAPSHOT" });
    config.browser.profileId = "different-profile";
    finish.resolve();
    await active;
    await queued;
    expect(dispatched).toEqual(["active"]);
  });
});

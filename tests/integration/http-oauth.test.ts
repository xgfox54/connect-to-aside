import { createHash, randomBytes } from "node:crypto";
import { request } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sandbox } from "../helpers.js";
import { Core } from "../../src/core/core.js";
import { LocalApprovalOAuth } from "../../src/security/oauth.js";
import { HttpBridge } from "../../src/transports/http.js";
import { dataPath } from "../../src/core/appdata.js";

let PORT = 0;
let base: string;
let http: HttpBridge;
let oauth: LocalApprovalOAuth;
let projectId: string;

beforeAll(async () => {
  const { ws } = sandbox();
  const core = new Core();
  projectId = core.config.addProject(ws, "http", "full-access").id;
  oauth = new LocalApprovalOAuth(dataPath("oauth.json"));
  http = new HttpBridge(core, oauth, PORT);
  await http.start();
  PORT = http.port;
  base = `http://127.0.0.1:${PORT}`;
});
afterAll(() => http.stop());

async function rpc(token: string | null, method: string, params: unknown, id = 1) {
  const res = await fetch(`${base}/mcp`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
  });
  return { status: res.status, headers: res.headers, body: res.status === 200 ? await res.json() : await res.text() };
}

describe("OAuth-protected MCP over HTTP", () => {
  it("rejects unauthenticated MCP calls with a resource-metadata challenge", async () => {
    const r = await rpc(null, "tools/list", {});
    expect(r.status).toBe(401);
    expect(r.headers.get("www-authenticate")).toContain("oauth-protected-resource");
  });

  it("rejects foreign Host headers", async () => {
    const status = (host: string) =>
      new Promise<number>((resolve, reject) => {
        const req = request({ host: "127.0.0.1", port: PORT, path: "/healthz", headers: { host } }, (res) => {
          res.resume();
          resolve(res.statusCode ?? 0);
        });
        req.once("error", reject);
        req.end();
      });
    expect(await status("evil.example")).toBe(421);
    expect(await status(`127.0.0.1:${PORT}`)).toBe(200);
  });

  it("completes DCR + PKCE + local approval and serves tools", async () => {
    const meta = await (await fetch(`${base}/.well-known/oauth-authorization-server`)).json();
    const reg = await (await fetch(meta.registration_endpoint, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ client_name: "test client", redirect_uris: ["https://chatgpt.com/connector_platform_oauth_redirect"], token_endpoint_auth_method: "none", grant_types: ["authorization_code", "refresh_token"], response_types: ["code"] }) })).json();
    const verifier = randomBytes(32).toString("base64url");
    const challenge = createHash("sha256").update(verifier).digest("base64url");
    const auth = new URL(meta.authorization_endpoint);
    Object.entries({ response_type: "code", client_id: reg.client_id, redirect_uri: "https://chatgpt.com/connector_platform_oauth_redirect", code_challenge: challenge, code_challenge_method: "S256", state: "st-1", resource: `${base}/mcp` }).forEach(([k, v]) => auth.searchParams.set(k, v));
    const page = await (await fetch(auth)).text();
    expect(page).toContain("connect to aside 연결 요청");
    const pending = oauth.listPending()[0];
    expect(pending?.status).toBe("pending");
    expect(oauth.poll(pending!.id).redirectTo).toBeNull();
    const decided = oauth.decide(pending!.id, true);
    const redirect = new URL(decided.redirectTo!);
    expect(redirect.searchParams.get("state")).toBe("st-1");
    const code = redirect.searchParams.get("code")!;
    const bad = await fetch(meta.token_endpoint, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "authorization_code", code, code_verifier: "wrong-verifier-wrong-verifier-wrong-verifier-00", client_id: reg.client_id, redirect_uri: "https://chatgpt.com/connector_platform_oauth_redirect" }) });
    expect(bad.status).toBe(400);
    const tok = await (await fetch(meta.token_endpoint, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "authorization_code", code, code_verifier: verifier, client_id: reg.client_id, redirect_uri: "https://chatgpt.com/connector_platform_oauth_redirect" }) })).json();
    expect(tok.access_token).toMatch(/^cta_at_/);

    const init = await rpc(tok.access_token, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } });
    expect(init.status).toBe(200);
    const list = await rpc(tok.access_token, "tools/list", {}, 2);
    const names = (list.body as { result: { tools: { name: string }[] } }).result.tools.map((t) => t.name);
    expect(names).toEqual(expect.arrayContaining(["file_read", "file_patch", "command_start", "browser_act"]));
    expect(names).not.toContain("approval_accept");
    const created = await rpc(tok.access_token, "tools/call", { name: "file_create", arguments: { projectId, path: "via-http.txt", content: "hello", clientRequestId: "http-0000001" } }, 3);
    const sc = (created.body as { result: { structuredContent: Record<string, unknown> } }).result.structuredContent;
    expect(sc.status).toBe("succeeded");
    expect(sc.executionMode).toBe("chat_direct");
    expect(sc.bridgeInferenceBackend).toBe("none");

    const refreshed = await (await fetch(meta.token_endpoint, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: tok.refresh_token, client_id: reg.client_id }) })).json();
    expect(refreshed.access_token).toMatch(/^cta_at_/);
    oauth.revokeAll();
    expect((await rpc(refreshed.access_token, "tools/list", {}, 4)).status).toBe(401);
  });
});

import { randomBytes, randomInt } from "node:crypto";
import type { Response } from "express";
import type { OAuthRegisteredClientsStore } from "@modelcontextprotocol/sdk/server/auth/clients.js";
import { InvalidGrantError, InvalidTokenError } from "@modelcontextprotocol/sdk/server/auth/errors.js";
import type { AuthorizationParams, OAuthServerProvider } from "@modelcontextprotocol/sdk/server/auth/provider.js";
import type { AuthInfo } from "@modelcontextprotocol/sdk/server/auth/types.js";
import type { OAuthClientInformationFull, OAuthTokenRevocationRequest, OAuthTokens } from "@modelcontextprotocol/sdk/shared/auth.js";
import { readJson, writeJsonAtomic } from "../core/store.js";
import { BridgeError, nowIso, sha256 } from "../core/util.js";

const ACCESS_TTL_S = 3600;
const REFRESH_TTL_S = 30 * 86400;
const PENDING_TTL_MS = 10 * 60_000;
const CODE_TTL_MS = 5 * 60_000;

export interface PendingAuthorization {
  id: string;
  clientId: string;
  clientName: string;
  redirectUri: string;
  codeChallenge: string;
  state: string | undefined;
  scopes: string[];
  resource: string | null;
  userCode: string;
  status: "pending" | "approved" | "denied" | "expired";
  redirectTo: string | null;
  createdAt: string;
  expiresAt: number;
}

interface CodeRecord {
  clientId: string;
  codeChallenge: string;
  redirectUri: string;
  scopes: string[];
  resource: string | null;
  expiresAt: number;
}

interface TokenRecord {
  hash: string;
  kind: "access" | "refresh";
  clientId: string;
  scopes: string[];
  resource: string | null;
  expiresAt: number;
  issuedAt: string;
}

interface OAuthState {
  clients: Record<string, OAuthClientInformationFull>;
  tokens: TokenRecord[];
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);

export class LocalApprovalOAuth implements OAuthServerProvider {
  private state: OAuthState;
  private readonly pending = new Map<string, PendingAuthorization>();
  private readonly codes = new Map<string, CodeRecord>();

  constructor(private readonly file: string) {
    this.state = readJson<OAuthState>(file, { clients: {}, tokens: [] });
  }

  private save(): void {
    const now = Date.now() / 1000;
    this.state.tokens = this.state.tokens.filter((t) => t.expiresAt > now);
    writeJsonAtomic(this.file, this.state);
  }

  get clientsStore(): OAuthRegisteredClientsStore {
    return {
      getClient: (id) => this.state.clients[id],
      registerClient: (client) => {
        const full = client as OAuthClientInformationFull;
        this.state.clients[full.client_id] = full;
        this.save();
        return full;
      },
    };
  }

  async authorize(client: OAuthClientInformationFull, params: AuthorizationParams, res: Response): Promise<void> {
    const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    const code = Array.from({ length: 6 }, () => alphabet[randomInt(alphabet.length)]).join("");
    const p: PendingAuthorization = {
      id: randomBytes(24).toString("base64url"),
      clientId: client.client_id,
      clientName: client.client_name ?? client.client_id,
      redirectUri: params.redirectUri,
      codeChallenge: params.codeChallenge,
      state: params.state,
      scopes: params.scopes ?? [],
      resource: params.resource?.href ?? null,
      userCode: `${code.slice(0, 3)}-${code.slice(3)}`,
      status: "pending",
      redirectTo: null,
      createdAt: nowIso(),
      expiresAt: Date.now() + PENDING_TTL_MS,
    };
    this.pending.set(p.id, p);
    const nonce = randomBytes(16).toString("base64");
    res.setHeader("Content-Security-Policy", `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'`);
    res.setHeader("Cache-Control", "no-store");
    res.status(200).type("html").send(consentPage(p, nonce));
  }

  listPending(): PendingAuthorization[] {
    const now = Date.now();
    for (const p of this.pending.values()) {
      if (p.status === "pending" && p.expiresAt <= now) p.status = "expired";
      if (p.expiresAt + PENDING_TTL_MS <= now) this.pending.delete(p.id);
    }
    return [...this.pending.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  poll(id: string): { status: string; redirectTo: string | null } {
    const p = this.listPending().find((x) => x.id === id);
    return p ? { status: p.status, redirectTo: p.status === "pending" ? null : p.redirectTo } : { status: "expired", redirectTo: null };
  }

  decide(id: string, approve: boolean): PendingAuthorization {
    const p = this.listPending().find((x) => x.id === id);
    if (!p) throw new BridgeError("OAUTH_REQUEST_NOT_FOUND", "unknown or expired connection request");
    if (p.status !== "pending") throw new BridgeError("OAUTH_REQUEST_DONE", `request is already ${p.status}`);
    const target = new URL(p.redirectUri);
    if (approve) {
      const code = randomBytes(32).toString("base64url");
      this.codes.set(code, { clientId: p.clientId, codeChallenge: p.codeChallenge, redirectUri: p.redirectUri, scopes: p.scopes, resource: p.resource, expiresAt: Date.now() + CODE_TTL_MS });
      target.searchParams.set("code", code);
      p.status = "approved";
    } else {
      target.searchParams.set("error", "access_denied");
      target.searchParams.set("error_description", "denied in the local connect to aside admin window");
      p.status = "denied";
    }
    if (p.state !== undefined) target.searchParams.set("state", p.state);
    p.redirectTo = target.href;
    return p;
  }

  private liveCode(client: OAuthClientInformationFull, code: string): CodeRecord {
    const rec = this.codes.get(code);
    if (!rec || rec.clientId !== client.client_id || rec.expiresAt < Date.now()) throw new InvalidGrantError("invalid or expired authorization code");
    return rec;
  }

  async challengeForAuthorizationCode(client: OAuthClientInformationFull, code: string): Promise<string> {
    return this.liveCode(client, code).codeChallenge;
  }

  async exchangeAuthorizationCode(client: OAuthClientInformationFull, code: string, _verifier?: string, redirectUri?: string): Promise<OAuthTokens> {
    const rec = this.liveCode(client, code);
    this.codes.delete(code);
    if (redirectUri && redirectUri !== rec.redirectUri) throw new InvalidGrantError("redirect_uri does not match the authorization request");
    return this.issue(client.client_id, rec.scopes, rec.resource);
  }

  async exchangeRefreshToken(client: OAuthClientInformationFull, refreshToken: string): Promise<OAuthTokens> {
    const hash = sha256(refreshToken);
    const rec = this.state.tokens.find((t) => t.hash === hash && t.kind === "refresh");
    if (!rec || rec.clientId !== client.client_id || rec.expiresAt < Date.now() / 1000) throw new InvalidGrantError("invalid or expired refresh token");
    this.state.tokens = this.state.tokens.filter((t) => t !== rec);
    return this.issue(client.client_id, rec.scopes, rec.resource);
  }

  private issue(clientId: string, scopes: string[], resource: string | null): OAuthTokens {
    const access = `cta_at_${randomBytes(32).toString("base64url")}`;
    const refresh = `cta_rt_${randomBytes(32).toString("base64url")}`;
    const now = Math.floor(Date.now() / 1000);
    this.state.tokens.push(
      { hash: sha256(access), kind: "access", clientId, scopes, resource, expiresAt: now + ACCESS_TTL_S, issuedAt: nowIso() },
      { hash: sha256(refresh), kind: "refresh", clientId, scopes, resource, expiresAt: now + REFRESH_TTL_S, issuedAt: nowIso() },
    );
    this.save();
    return { access_token: access, token_type: "bearer", expires_in: ACCESS_TTL_S, refresh_token: refresh, ...(scopes.length ? { scope: scopes.join(" ") } : {}) };
  }

  async verifyAccessToken(token: string): Promise<AuthInfo> {
    const hash = sha256(token);
    const rec = this.state.tokens.find((t) => t.hash === hash && t.kind === "access");
    if (!rec || rec.expiresAt < Date.now() / 1000) throw new InvalidTokenError("invalid or expired access token");
    return { token, clientId: rec.clientId, scopes: rec.scopes, expiresAt: rec.expiresAt, ...(rec.resource ? { resource: new URL(rec.resource) } : {}) };
  }

  async revokeToken(_client: OAuthClientInformationFull, request: OAuthTokenRevocationRequest): Promise<void> {
    const hash = sha256(request.token);
    this.state.tokens = this.state.tokens.filter((t) => t.hash !== hash);
    this.save();
  }

  connections(): { clientId: string; clientName: string; activeTokens: number; lastIssuedAt: string | null }[] {
    const now = Date.now() / 1000;
    return Object.values(this.state.clients).map((c) => {
      const toks = this.state.tokens.filter((t) => t.clientId === c.client_id && t.expiresAt > now);
      return { clientId: c.client_id, clientName: c.client_name ?? c.client_id, activeTokens: toks.length, lastIssuedAt: toks.map((t) => t.issuedAt).sort().at(-1) ?? null };
    });
  }

  revokeAll(): number {
    const n = this.state.tokens.length;
    this.state.tokens = [];
    this.save();
    return n;
  }
}

function consentPage(p: PendingAuthorization, nonce: string): string {
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>connect to aside 연결 승인</title>
<style>body{font-family:"Malgun Gothic",system-ui,sans-serif;max-width:560px;margin:48px auto;padding:0 20px;color:#1c2733;line-height:1.6}
.code{font:700 34px/1.2 Consolas,monospace;letter-spacing:4px;color:#0173bc;border:2px solid #0173bc;border-radius:10px;padding:14px 20px;display:inline-block;margin:8px 0}
.muted{color:#51606f;font-size:14px}#st{font-weight:600}</style></head><body>
<h1>connect to aside 연결 요청</h1>
<p><b>${escapeHtml(p.clientName)}</b>이(가) 이 PC의 connect to aside에 연결하려고 합니다.</p>
<p>PC에서 <b>connect to aside 관리창</b>을 열고 아래 코드가 같은지 확인한 뒤 <b>연결 승인</b>을 누르세요.</p>
<div class="code">${escapeHtml(p.userCode)}</div>
<p id="st" role="status">PC 관리창의 승인을 기다리는 중입니다… (10분 안에 승인)</p>
<p class="muted">승인하면 이 연결은 등록된 프로젝트의 파일을 읽고 쓰며, 설정에 따라 로컬 명령과 Aside 브라우저를 사용할 수 있습니다. 본인이 시작한 요청이 아니면 관리창에서 거부하세요.</p>
<script nonce="${nonce}">
const id = ${JSON.stringify(p.id)};
const st = document.getElementById("st");
async function tick() {
  try {
    const r = await fetch("/oauth/pending/" + encodeURIComponent(id), { cache: "no-store" });
    const j = await r.json();
    if (j.redirectTo) { st.textContent = j.status === "approved" ? "승인되었습니다. ChatGPT로 돌아갑니다…" : "거부되었습니다."; location.replace(j.redirectTo); return; }
    if (j.status === "expired") { st.textContent = "요청이 만료되었습니다. ChatGPT에서 다시 연결하세요."; return; }
  } catch {}
  setTimeout(tick, 2000);
}
tick();
</script></body></html>`;
}

import { DurableObject } from "cloudflare:workers";

const enc = new TextEncoder();
let cached = { value: null, at: 0 };

export class UpstreamStore extends DurableObject {
  async read() {
    return (await this.ctx.storage.get("upstream")) ?? null;
  }
  async write(origin) {
    await this.ctx.storage.put("upstream", origin);
    return origin;
  }
}

async function hmacHex(secret, message) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(message)));
  return [...mac].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function sameBytes(a, b) {
  const x = enc.encode(a);
  const y = enc.encode(b);
  return x.byteLength === y.byteLength && crypto.subtle.timingSafeEqual(x, y);
}

const store = (env) => env.UPSTREAM.get(env.UPSTREAM.idFromName("main"));

async function setUpstream(request, env) {
  if (request.method !== "POST") return new Response(null, { status: 405 });
  const body = await request.text();
  const ts = request.headers.get("x-cta-timestamp") ?? "";
  const sig = request.headers.get("x-cta-signature") ?? "";
  if (!/^\d+$/.test(ts) || Math.abs(Date.now() / 1000 - Number(ts)) > 300) return Response.json({ error: "stale" }, { status: 401 });
  if (!env.RELAY_SECRET || !sameBytes(await hmacHex(env.RELAY_SECRET, ts + "." + body), sig)) return Response.json({ error: "bad_signature" }, { status: 401 });
  let upstream;
  try {
    upstream = new URL(JSON.parse(body).upstream);
  } catch {
    return Response.json({ error: "bad_request" }, { status: 400 });
  }
  if (upstream.protocol !== "https:" || !upstream.hostname.endsWith(".trycloudflare.com") || upstream.pathname !== "/") {
    return Response.json({ error: "upstream_not_allowed" }, { status: 400 });
  }
  await store(env).write(upstream.origin);
  cached = { value: upstream.origin, at: Date.now() };
  return Response.json({ ok: true, upstream: upstream.origin });
}

async function currentUpstream(env) {
  if (cached.value && Date.now() - cached.at < 5000) return cached.value;
  cached = { value: await store(env).read(), at: Date.now() };
  return cached.value;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/__cta/upstream") return setUpstream(request, env);
    const upstream = await currentUpstream(env);
    if (!upstream) return Response.json({ error: "bridge_offline", message: "Connect to Aside is not running" }, { status: 503 });
    const headers = new Headers(request.headers);
    headers.set("x-forwarded-host", url.host);
    const hasBody = request.method !== "GET" && request.method !== "HEAD";
    try {
      const target = new URL(upstream);
      const origin = target.origin;
      target.pathname = url.pathname;
      target.search = url.search;
      if (target.origin !== origin) throw new Error("upstream origin changed");
      // iron-laws: ignore[IL-506] the target origin is only set through the HMAC-signed /__cta/upstream call and must be https://*.trycloudflare.com/; requests can change the path only
      return await fetch(target, { method: request.method, headers, body: hasBody ? request.body : undefined, redirect: "manual" });
    } catch {
      return Response.json({ error: "bridge_unreachable", message: "Connect to Aside tunnel is restarting; retry shortly" }, { status: 502 });
    }
  },
};

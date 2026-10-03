import { BridgeError } from "../../core/util.js";

export interface UrlPolicy {
  allowedOrigins: string[];
  allowedLoopbackPorts: number[];
  bridgePorts: number[];
}

const METADATA_HOSTS = new Set(["169.254.169.254", "metadata.google.internal", "metadata", "100.100.100.200", "fd00:ec2::254"]);

function networkHost(host: string): string {
  const normalized = host.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
  const mapped = /^::ffff:([\da-f]{1,4}):([\da-f]{1,4})$/.exec(normalized);
  if (!mapped?.[1] || !mapped[2]) return normalized;
  const upper = Number.parseInt(mapped[1], 16);
  const lower = Number.parseInt(mapped[2], 16);
  return `${upper >>> 8}.${upper & 255}.${lower >>> 8}.${lower & 255}`;
}

export function isLoopbackHost(host: string): boolean {
  const normalized = networkHost(host);
  return normalized === "localhost" || normalized.endsWith(".localhost") || /^127\./.test(normalized) || normalized === "::1" || normalized === "::" || normalized === "0.0.0.0";
}

export function checkUrl(raw: string, policy: UrlPolicy): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new BridgeError("URL_INVALID", `'${raw}' is not an absolute URL`);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new BridgeError("URL_SCHEME_BLOCKED", `${url.protocol} URLs are blocked; only http and https are allowed`);
  const host = networkHost(url.hostname);
  if (METADATA_HOSTS.has(host) || host.startsWith("169.254.") || /^fe[89ab][\da-f]:/.test(host)) throw new BridgeError("URL_BLOCKED", "cloud metadata and link-local addresses are blocked");
  const port = Number(url.port || (url.protocol === "https:" ? 443 : 80));
  if (isLoopbackHost(host)) {
    if (policy.bridgePorts.includes(port)) throw new BridgeError("URL_BLOCKED", "the bridge's own admin/MCP ports cannot be opened in the browser");
    if (!policy.allowedLoopbackPorts.includes(port)) throw new BridgeError("LOOPBACK_PORT_NOT_ALLOWED", `localhost port ${port} is not allowed; add it in the local admin window`);
    return url;
  }
  if (!policy.allowedOrigins.includes("*") && !policy.allowedOrigins.includes(url.origin)) throw new BridgeError("ORIGIN_NOT_ALLOWED", `${url.origin} is not in the allowed origin list`);
  return url;
}

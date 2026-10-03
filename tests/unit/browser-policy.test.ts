import { createServer, type Server } from "node:http";
import { once } from "node:events";
import { runInNewContext } from "node:vm";
import { afterEach, describe, expect, it } from "vitest";
import { templates } from "../../src/adapters/aside/templates.js";
import { checkUrl, type UrlPolicy } from "../../src/adapters/aside/urlPolicy.js";

const policy: UrlPolicy = { allowedOrigins: ["*"], allowedLoopbackPorts: [5173], bridgePorts: [47821] };

describe("URL network boundaries", () => {
  it.each(["localhost.", "APP.LOCALHOST.", "[::ffff:127.0.0.1]", "[::ffff:7f01:203]", "127.1", "0x7f000001", "[::]"])("blocks bridge ports when the host is %s", (host) => {
    // Given a wildcard origin policy and a loopback spelling.
    const url = `http://${host}:47821/`;
    // When / Then the bridge port remains blocked.
    expect(() => checkUrl(url, policy)).toThrow(expect.objectContaining({ code: "URL_BLOCKED" }));
  });

  it.each(["localhost.", "app.localhost.", "[::ffff:127.0.0.1]"])("requires an allowed loopback port when the host is %s", (host) => {
    // Given / When / Then wildcard origins do not authorize a local port.
    expect(() => checkUrl(`http://${host}:9999/`, policy)).toThrow(expect.objectContaining({ code: "LOOPBACK_PORT_NOT_ALLOWED" }));
  });

  it.each(["localhost.", "app.localhost.", "[::ffff:127.0.0.1]"])("accepts an explicitly allowed loopback port when the host is %s", (host) => {
    // Given / When / Then a configured local fixture port is usable.
    expect(checkUrl(`http://${host}:5173/`, policy).port).toBe("5173");
  });

  it.each(["metadata.google.internal.", "metadata.", "[fe80::1]", "[febf:ffff::1]", "[fd00:ec2::254]", "[::ffff:169.254.1.2]", "[::ffff:100.100.100.200]"])("blocks metadata or link-local targets when the host is %s", (host) => {
    // Given / When / Then an unrestricted origin list cannot bypass literal network exclusions.
    expect(() => checkUrl(`http://${host}/`, policy)).toThrow(expect.objectContaining({ code: "URL_BLOCKED" }));
  });

  it.each(["[2001:4860:4860::8888]", "[::ffff:8.8.8.8]", "example.com"])("allows a public address when the host is %s", (host) => {
    // Given / When / Then public destinations still follow the allowed origin policy.
    expect(checkUrl(`https://${host}/`, policy).protocol).toBe("https:");
  });
});

const servers: Server[] = [];

async function listen(server: Server): Promise<string> {
  servers.push(server);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Expected a TCP address");
  return `http://127.0.0.1:${address.port}`;
}

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => new Promise<void>((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
    server.closeAllConnections();
  })));
});

async function download(args: { readonly pageUrl: string; readonly url: string; readonly maxBytes: number }, hostFetch: typeof fetch = fetch): Promise<unknown[]> {
  const output: unknown[] = [];
  const source = templates.download({ targetId: "fixture", url: args.url, maxBytes: args.maxBytes });
  // Execute the exact generated template; only the browser attachment and output sink are substituted.
  const execution: unknown = runInNewContext(`(async () => { ${source}; })()`, {
    attachBrowserTab: async () => undefined,
    page: { url: () => args.pageUrl },
    console: { log: (line: string) => output.push(JSON.parse(line.slice("@@CTA@@".length))) },
    fetch: hostFetch, URL, Buffer,
  });
  await execution;
  return output;
}

describe("generated download template with real HTTP", () => {
  it("returns exact bytes when a same-origin response fits the limit", async () => {
    // Given a real local endpoint.
    const bytes = Buffer.from("fixture 한글");
    const origin = await listen(createServer((_request, response) => {
      response.setHeader("content-type", "text/plain");
      response.end(bytes);
    }));
    // When the limit is exactly the payload length.
    const result = await download({ pageUrl: origin, url: "/file", maxBytes: bytes.length });
    // Then the output retains exact bytes and metadata.
    expect(result).toEqual([{ url: `${origin}/file`, contentType: "text/plain", size: bytes.length, base64: bytes.toString("base64") }]);
  });

  it.each([301, 302, 303, 307, 308])("never contacts a redirected target when the response status is %s", async (status) => {
    // Given two independent HTTP origins.
    let targetRequests = 0;
    const target = await listen(createServer((_request, response) => { targetRequests++; response.end("private"); }));
    const origin = await listen(createServer((_request, response) => { response.writeHead(status, { location: `${target}/private` }); response.end(); }));
    // When the generated template receives the redirect.
    const result = download({ pageUrl: origin, url: "/redirect", maxBytes: 100 });
    // Then rejection precedes any request to the target.
    await expect(result).rejects.toThrow(/CTA_REDIRECT/);
    expect(targetRequests).toBe(0);
  });

  it("never contacts another origin when the initial URL is cross-origin", async () => {
    // Given a second local server.
    let requests = 0;
    const target = await listen(createServer((_request, response) => { requests++; response.end("private"); }));
    // When / Then validation stops the request.
    await expect(download({ pageUrl: "https://example.test/", url: target, maxBytes: 100 })).rejects.toThrow(/CTA_CROSS_ORIGIN/);
    expect(requests).toBe(0);
  });

  it("stops reading when a chunked response exceeds the limit before ending", async () => {
    // Given an oversized stream that deliberately never finishes.
    const origin = await listen(createServer((_request, response) => {
      response.writeHead(200, { "content-type": "application/octet-stream" });
      response.write(Buffer.alloc(1024));
    }));
    // When / Then the size limit rejects without waiting for EOF.
    await expect(download({ pageUrl: origin, url: "/stream", maxBytes: 8 })).rejects.toThrow(/CTA_TOO_LARGE/);
  }, 1000);

  it("rejects an oversized content-length before reading the body", async () => {
    // Given headers declaring an oversized body that never arrives.
    const origin = await listen(createServer((_request, response) => {
      response.writeHead(200, { "content-length": "1024" });
      response.flushHeaders();
    }));
    // When / Then headers are sufficient to reject the download.
    await expect(download({ pageUrl: origin, url: "/headers", maxBytes: 8 })).rejects.toThrow(/CTA_TOO_LARGE/);
  }, 1000);

  it("aborts a stalled response when the host REPL deadline expires", async () => {
    // Given a real HTTP response that stalls and Aside's host-injected abort signal.
    const server = createServer((_request, response) => { response.write("x"); });
    const origin = await listen(server);
    const controller = new AbortController();
    const requested = once(server, "request");
    const hostFetch: typeof fetch = (input, init) => fetch(input, { ...init, signal: controller.signal });
    // When the deadline signal fires after the server receives the request.
    const result = download({ pageUrl: origin, url: "/stall", maxBytes: 8 }, hostFetch);
    const rejection = expect(result).rejects.toMatchObject({ name: "AbortError" });
    await requested;
    controller.abort();
    // Then native fetch honors the host's cancellation.
    await rejection;
  }, 1000);
});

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

// Models the Aside behavior behind the timeout: an agent tab that is not shown in its window never yields a frame.
function screenshotHost(options: { denyRead?: boolean; failCapture?: boolean; createdInstead?: boolean; userTab?: boolean; resizeDuringCapture?: boolean; privateProtocol?: boolean; noProtocol?: boolean; focusTab?: boolean; focusFails?: boolean } = {}) {
  let shown = options.userTab === false ? "fixture" : "user-tab";
  let captures = 0;
  let width = 1392;
  let panelOpening = false;
  const images: Buffer[] = [];
  const opened: string[] = [];
  const focused: string[] = [];
  const bytes = Buffer.from("fixture image");
  const page = {
    targetId: "fixture", url: () => "https://fixture.test/", title: async () => "fixture",
    ensureAccess: async () => { if (options.denyRead) throw new Error("read denied"); },
    evaluate: async () => {
      const seen = `${width}x910`;
      if (panelOpening) { panelOpening = false; width = 1392; }
      return seen;
    },
    _sendToTarget: async (method: string, args: { action?: string; targetId?: string }) => {
      if (options.privateProtocol) throw new Error("Browser protocol methods are private.");
      if (method !== "Aside.controlTab" || args.action !== "open" || !args.targetId) throw new Error("unexpected CDP command");
      opened.push(args.targetId);
      if (options.createdInstead) return { success: true, action: "open", created: true, targetId: "new-tab" };
      if (args.targetId === "fixture" && shown !== "fixture") { width = 1912; panelOpening = true; }
      shown = args.targetId;
      return { success: true, action: "open", created: false, targetId: args.targetId };
    },
    screenshot: async (capture: { fullPage: boolean }) => {
      captures++;
      // Without any way to show the tab the template captures directly; that model lets the capture succeed.
      const direct = (options.privateProtocol || options.noProtocol) && !options.focusTab;
      if (shown !== "fixture" && !direct) throw new Error("page.screenshot: browser CDP command timed out while capturing viewport screenshot");
      if (capture.fullPage && (panelOpening || width !== 1392)) throw new Error("full-page capture tiled during the side panel resize");
      if (options.failCapture) throw new Error("capture failed");
      if (options.resizeDuringCapture) width = 1600;
      return bytes;
    },
  };
  if (options.noProtocol) delete (page as Partial<typeof page>)._sendToTarget;
  const focusTab = async (target: { targetId: string }) => {
    focused.push(target.targetId);
    if (options.focusFails) throw new Error("Could not confirm that the tab and its window are in front.");
    if (target.targetId === "fixture" && shown !== "fixture") { width = 1912; panelOpening = true; }
    shown = target.targetId;
  };
  let output: unknown;
  const run = async (fullPage = false) => {
    const execution: unknown = runInNewContext(`(async () => { ${templates.screenshot({ targetId: "fixture", fullPage })}; })()`, {
      attachBrowserTab: async (targetId: string) => targetId === "fixture" ? undefined : { targetId }, page, sleep: async () => undefined,
      ...(options.focusTab ? { focusTab } : {}),
      listBrowserTabs: async () => [{ targetId: "user-tab", url: "https://user.test/", active: shown === "user-tab" }, { targetId: "fixture", url: "https://fixture.test/", active: shown === "fixture" }],
      display: async (image: Buffer) => { images.push(image); }, console: { log: (line: string) => { output = JSON.parse(line.replace("@@CTA@@", "")); } },
    });
    await execution;
  };
  return { run, images, opened, focused, bytes, shown: () => shown, captures: () => captures, width: () => width, output: () => output };
}

describe("generated screenshot template", () => {
  it.each([["refuses private protocol methods", { privateProtocol: true, focusTab: true }], ["has no protocol access", { noProtocol: true, focusTab: true }]] as const)(
    "shows the tab with focusTab and returns to the user's tab when Aside %s (CLI 2.26)", async (_name, options) => {
      const host = screenshotHost(options);
      await host.run();
      await host.run(true);
      expect(host.images).toEqual([host.bytes, host.bytes]);
      expect(host.opened).toEqual([]);
      expect(host.focused).toEqual(["fixture", "user-tab", "fixture", "user-tab"]);
      expect(host.shown()).toBe("user-tab");
      expect(host.output()).toMatchObject({ url: "https://fixture.test/", restoredPreviousTab: true });
    });
  it("does not capture when focusTab cannot confirm the tab is in front", async () => {
    const host = screenshotHost({ privateProtocol: true, focusTab: true, focusFails: true });
    await expect(host.run()).rejects.toThrow("Could not confirm");
    expect(host.captures()).toBe(0);
    expect(host.focused).toEqual(["fixture", "user-tab"]);
  });
  it.each([["refuses private protocol methods", { privateProtocol: true }], ["has no protocol access", { noProtocol: true }]] as const)(
    "captures without switching tabs when Aside %s and has no focusTab", async (_name, options) => {
      const host = screenshotHost(options);
      await host.run();
      await host.run(true);
      expect(host.images).toEqual([host.bytes, host.bytes]);
      expect(host.opened).toEqual([]);
      expect(host.shown()).toBe("user-tab");
      expect(host.output()).toMatchObject({ url: "https://fixture.test/", restoredPreviousTab: null });
    });
  it("captures a background agent tab repeatedly and returns the window to the user's tab", async () => {
    const host = screenshotHost();
    await host.run();
    await host.run(true);
    expect(host.images).toEqual([host.bytes, host.bytes]);
    expect(host.opened).toEqual(["fixture", "user-tab", "fixture", "user-tab"]);
    expect(host.shown()).toBe("user-tab");
  });
  it("waits for Aside's side panel to finish resizing the tab before a full-page capture", async () => {
    const host = screenshotHost();
    await host.run(true);
    expect(host.images).toEqual([host.bytes]);
    expect(host.captures()).toBe(1);
  });
  it("reports an unstable capture instead of publishing an image taken while the tab resized", async () => {
    const host = screenshotHost({ resizeDuringCapture: true });
    await expect(host.run(true)).rejects.toThrow("CTA_UNSTABLE");
    expect(host.images).toEqual([]);
    expect(host.shown()).toBe("user-tab");
  });
  it("leaves the tab shown when it was already the active tab", async () => {
    const host = screenshotHost({ userTab: false });
    await host.run();
    expect(host.opened).toEqual(["fixture"]);
    expect(host.images).toEqual([host.bytes]);
  });
  it("returns to the user's tab and publishes nothing when capture fails", async () => {
    const host = screenshotHost({ failCapture: true });
    await expect(host.run()).rejects.toThrow("capture failed");
    expect(host.shown()).toBe("user-tab");
    expect(host.images).toEqual([]);
  });
  it("refuses to capture when Aside shows a different tab than the requested one", async () => {
    const host = screenshotHost({ createdInstead: true });
    await expect(host.run()).rejects.toThrow("CTA_TARGET");
    expect(host.captures()).toBe(0);
  });
  it("denies read access before showing the tab or capturing pixels", async () => {
    const host = screenshotHost({ denyRead: true });
    await expect(host.run()).rejects.toThrow("read denied");
    expect(host.opened).toEqual([]);
    expect(host.captures()).toBe(0);
  });
});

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

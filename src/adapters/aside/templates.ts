const PRELUDE = 'const out = (v) => console.log("@@CTA@@" + JSON.stringify(v));';
// performance.timeOrigin identifies the current document: it changes on navigation and reload even when the URL does not.
const EPOCH = "const epochOf = async () => { try { return await pg.evaluate(() => performance.timeOrigin); } catch { return null; } };";
const ATTACH = "await attachBrowserTab(A.targetId); const pg = page; " + EPOCH + " if (A.expectUrl && pg.url() !== A.expectUrl) throw new Error('CTA_STALE: tab URL changed since the snapshot'); if (A.expectEpoch != null) { const e = await epochOf(); if (e !== null && e !== A.expectEpoch) throw new Error('CTA_STALE: the page was reloaded or replaced since the snapshot'); }";
const SNAP = "const s = await snapshot(pg, { interactive: A.interactive !== false }); out({ targetId: pg.targetId, url: pg.url(), title: await pg.title(), epoch: await epochOf(), tree: s.tree });";

function wrap(args: unknown, body: string): string {
  return `await (async () => { const A = ${JSON.stringify(args)}; ${PRELUDE} ${body} })()`;
}

export type BrowserAction = "click" | "dblclick" | "fill" | "press" | "select" | "check" | "uncheck" | "hover" | "navigate" | "back" | "forward" | "reload" | "wait" | "close";
export type BatchAction = "click" | "dblclick" | "fill" | "press" | "select" | "check" | "uncheck" | "hover" | "wait";
export interface BatchStep {
  action: BatchAction;
  ref?: string | undefined;
  selector?: string | undefined;
  value?: string | undefined;
}

export const templates = {
  tabs: () => wrap({}, "const t = await listBrowserTabs(); out(t.map((x) => ({ targetId: x.targetId, title: x.title, url: x.url, active: x.active })));"),
  observe: (a: { targetId: string; interactive: boolean; selector?: string | undefined }) =>
    wrap(a, `${ATTACH} const s = await snapshot(pg, A.selector ? { interactive: A.interactive, selector: A.selector } : { interactive: A.interactive }); out({ targetId: pg.targetId, url: pg.url(), title: await pg.title(), epoch: await epochOf(), tree: s.tree });`),
  open: (a: { url: string }) => wrap(a, `const pg = await openTab(A.url); ${EPOCH} ${SNAP}`),
  act: (a: { targetId: string; expectUrl: string; expectEpoch?: number | null | undefined; action: BrowserAction; ref?: string | undefined; selector?: string | undefined; value?: string | undefined }) =>
    wrap(
      a,
      `${ATTACH}
      const loc = () => { if (A.ref) return pg.locator(A.ref); if (A.selector) return pg.locator(A.selector); throw new Error("CTA_TARGET: ref or selector is required"); };
      switch (A.action) {
        case "click": await loc().click(); break;
        case "dblclick": await loc().dblclick(); break;
        case "fill": await loc().fill(A.value ?? ""); break;
        case "press": if (A.ref || A.selector) await loc().press(A.value); else await pg.keyboard.press(A.value); break;
        case "select": await loc().selectOption(A.value); break;
        case "check": await loc().check(); break;
        case "uncheck": await loc().uncheck(); break;
        case "hover": await loc().hover(); break;
        case "navigate": await pg.goto(A.value); break;
        case "back": await pg.goBack(); break;
        case "forward": await pg.goForward(); break;
        case "reload": await pg.reload(); break;
        case "wait": await sleep(Math.min(Number(A.value) || 1000, 15000)); break;
        case "close": await closeTab(pg); out({ closed: true }); return;
        default: throw new Error("CTA_ACTION: unsupported action");
      }
      ${SNAP}`,
    ),
  screenshot: (a: { targetId: string; fullPage: boolean }) =>
    // Aside opens agent tabs in the background, where the renderer stops producing frames and CDP capture waits until it
    // times out. Show the tab in its window for the capture, then give the window back to the tab the user had open.
    wrap(a, `${ATTACH} await pg.ensureAccess("read", pg.url());
      const previous = (await listBrowserTabs()).find((t) => t.active && t.targetId !== pg.targetId);
      const shown = await pg._sendToTarget("Aside.controlTab", { action: "open", targetId: pg.targetId, url: pg.url() }, { timeoutMs: 3000 });
      if (shown?.created !== false || shown.targetId !== pg.targetId) throw new Error("CTA_TARGET: Aside could not show the requested tab");
      // Showing an agent tab opens Aside's side panel, which narrows the viewport about 100ms later; capturing during
      // that resize tiles full-page images, so wait until the size has held for 300ms (at most 2s).
      let size = ""; let steadySince = Date.now(); const settleBy = Date.now() + 2000;
      while (Date.now() < settleBy) {
        const now = await pg.evaluate(() => innerWidth + "x" + innerHeight);
        if (now !== size) { size = now; steadySince = Date.now(); } else if (Date.now() - steadySince >= 300) break;
        await sleep(50);
      }
      let image;
      try {
        image = await pg.screenshot({ fullPage: A.fullPage, timeout: 10000 });
        if (await pg.evaluate(() => innerWidth + "x" + innerHeight) !== size) throw new Error("CTA_UNSTABLE: the tab was resized during the capture; take the screenshot again");
      } finally {
        // Returning to the user's tab is best effort; a failure there must not discard or fake the capture result.
        if (previous) await pg._sendToTarget("Aside.controlTab", { action: "open", targetId: previous.targetId, url: previous.url }, { timeoutMs: 3000 }).catch(() => undefined);
      }
      await display(image); out({ url: pg.url(), title: await pg.title() });`),
  /**
   * Several ChatGPT-chosen steps on one stable document. Before each targeted step the ref must match exactly one
   * element; after each step the batch stops if the URL or document changed, so later refs are never used on a new page.
   */
  actBatch: (a: { targetId: string; expectUrl: string; expectEpoch?: number | null | undefined; steps: BatchStep[]; settleMs: number }) =>
    wrap(
      a,
      `${ATTACH}
      const startUrl = pg.url();
      const startEpoch = await epochOf();
      const executed = [];
      let stopped = null;
      for (let i = 0; i < A.steps.length; i++) {
        const st = A.steps[i];
        const target = st.ref ? pg.locator(st.ref) : st.selector ? pg.locator(st.selector) : null;
        if (st.action !== "wait" && !(st.action === "press" && !target)) {
          if (!target) throw new Error("CTA_TARGET: step " + i + " needs ref or selector");
          let n = 0;
          try { n = await target.count(); } catch { n = 0; }
          if (n !== 1) { stopped = { index: i, reason: n === 0 ? "target_not_found" : "target_ambiguous", matches: n }; break; }
        }
        switch (st.action) {
          case "click": await target.click(); break;
          case "dblclick": await target.dblclick(); break;
          case "fill": await target.fill(st.value ?? ""); break;
          case "press": if (target) await target.press(st.value); else await pg.keyboard.press(st.value); break;
          case "select": await target.selectOption(st.value); break;
          case "check": await target.check(); break;
          case "uncheck": await target.uncheck(); break;
          case "hover": await target.hover(); break;
          case "wait": await sleep(Math.min(Number(st.value) || 500, 15000)); break;
          default: throw new Error("CTA_ACTION: unsupported batch action");
        }
        executed.push(i);
        if (st.action !== "wait" && st.action !== "hover" && st.action !== "fill") await sleep(A.settleMs);
        const changed = pg.url() !== startUrl || (startEpoch !== null && (await epochOf()) !== startEpoch);
        if (changed) { if (i < A.steps.length - 1) stopped = { index: i + 1, reason: "page_changed" }; break; }
      }
      const s = await snapshot(pg, { interactive: true });
      out({ targetId: pg.targetId, url: pg.url(), title: await pg.title(), epoch: await epochOf(), tree: s.tree, executed, stopped });`,
    ),
  upload: (a: { targetId: string; expectUrl: string; expectEpoch?: number | null | undefined; ref: string; name: string; mimeType: string; base64: string }) =>
    wrap(a, `${ATTACH} await pg.locator(A.ref).setInputFiles([{ name: A.name, mimeType: A.mimeType, buffer: Buffer.from(A.base64, "base64") }]); ${SNAP}`),
  download: (a: { targetId: string; url: string; maxBytes: number }) =>
    wrap(
      a,
      `${ATTACH}
      const u = new URL(A.url, pg.url());
      if (u.origin !== new URL(pg.url()).origin) throw new Error("CTA_CROSS_ORIGIN: only same-origin downloads are allowed");
      const r = await fetch(u.href, { redirect: "manual" });
      const reader = r.body?.getReader();
      try {
        if (r.type === "opaqueredirect" || (r.status >= 300 && r.status < 400)) throw new Error("CTA_REDIRECT: download redirects are blocked");
        if (!r.ok) throw new Error("CTA_HTTP: download failed with status " + r.status);
        if (Number(r.headers.get("content-length")) > A.maxBytes) throw new Error("CTA_TOO_LARGE: download exceeds byte limit");
        const chunks = [];
        let size = 0;
        if (reader) {
          while (true) {
            const chunk = await reader.read();
            if (chunk.done) break;
            size += chunk.value.byteLength;
            if (size > A.maxBytes) throw new Error("CTA_TOO_LARGE: download exceeds byte limit");
            chunks.push(Buffer.from(chunk.value));
          }
        }
        const b = Buffer.concat(chunks, size);
        out({ url: u.href, contentType: r.headers.get("content-type"), size, base64: b.toString("base64") });
      } finally {
        await reader?.cancel();
      }`,
    ),
};

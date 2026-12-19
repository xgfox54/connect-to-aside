// A background agent tab produces no frames, so page.screenshot can wait for one that never comes. The tab is shown
// first and the user's tab is shown again afterwards. Aside CLI 1.26 offered Aside.controlTab for this; CLI 2.26.1213
// and later refuse it ("Browser protocol methods are private") and provide the REPL global focusTab(page) instead.
// Background captures on 2.26 still time out about every second attempt, so focusTab is used whenever it exists.
// Showing the user's tab again also keeps the agent tab in Aside's Agent Tabs group, so closeTab still closes it.
export const SCREENSHOT_BODY = `
  await pg.ensureAccess("read", pg.url());
  const canFocus = typeof focusTab === "function";
  let mode = typeof pg._sendToTarget === "function" ? "control" : canFocus ? "focus" : "none";
  const showTab = async (tab) => {
    if (mode === "control") {
      const shown = await pg._sendToTarget("Aside.controlTab", { action: "open", targetId: tab.targetId, url: tab.url }, { timeoutMs: 3000 });
      if (shown?.created !== false || shown.targetId !== tab.targetId) throw new Error("CTA_TARGET: Aside could not show the requested tab");
      return;
    }
    const target = tab.targetId === pg.targetId ? pg : await attachBrowserTab(tab.targetId);
    if (!target || target.targetId !== tab.targetId) throw new Error("CTA_TARGET: Aside could not attach the requested tab");
    await focusTab(target);
  };
  const previous = mode !== "none" ? (await listBrowserTabs()).find((t) => t.active && t.targetId !== pg.targetId) : undefined;
  let restoredPreviousTab = previous ? false : null;
  let image;
  try {
    if (mode !== "none") {
      try { await showTab({ targetId: pg.targetId, url: pg.url() }); }
      catch (error) {
        if (mode !== "control" || !/protocol methods are private/i.test(String(error && error.message || error))) throw error;
        mode = canFocus ? "focus" : "none";
        if (mode === "focus") await showTab({ targetId: pg.targetId, url: pg.url() });
        else restoredPreviousTab = null;
      }
    }
    let size = "";
    let steadySince = Date.now();
    let stable = false;
    const settleBy = Date.now() + 2000;
    while (Date.now() < settleBy) {
      const now = await pg.evaluate(() => innerWidth + "x" + innerHeight);
      if (now !== size) { size = now; steadySince = Date.now(); }
      else if (Date.now() - steadySince >= 300) { stable = true; break; }
      await sleep(50);
    }
    if (!stable) throw new Error("CTA_UNSTABLE: the tab viewport did not stabilize before capture");
    checkUrl();
    image = await pg.screenshot({ fullPage: A.fullPage, timeout: 10000 });
    if (await pg.evaluate(() => innerWidth + "x" + innerHeight) !== size) throw new Error("CTA_UNSTABLE: the tab was resized during the capture; take the screenshot again");
  } finally {
    if (previous && mode !== "none") restoredPreviousTab = await showTab(previous).then(() => true, () => false);
  }
  const title = await pg.title();
  checkUrl();
  await display(image);
  checkUrl();
  out({ url: pg.url(), title, restoredPreviousTab });`;

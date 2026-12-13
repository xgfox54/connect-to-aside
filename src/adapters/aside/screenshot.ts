export const SCREENSHOT_BODY = `
  await pg.ensureAccess("read", pg.url());
  if (typeof pg._sendToTarget !== "function") throw new Error("CTA_CAPABILITY: Aside tab activation is unavailable");
  const showTab = async (tab) => {
    const shown = await pg._sendToTarget("Aside.controlTab", { action: "open", targetId: tab.targetId, url: tab.url }, { timeoutMs: 3000 });
    if (shown?.created !== false || shown.targetId !== tab.targetId) throw new Error("CTA_TARGET: Aside could not show the requested tab");
  };
  const previous = (await listBrowserTabs()).find((t) => t.active && t.targetId !== pg.targetId);
  let restoredPreviousTab = previous ? false : null;
  let image;
  try {
    await showTab({ targetId: pg.targetId, url: pg.url() });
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
    if (previous) restoredPreviousTab = await showTab(previous).then(() => true, () => false);
  }
  const title = await pg.title();
  checkUrl();
  await display(image);
  checkUrl();
  out({ url: pg.url(), title, restoredPreviousTab });`;

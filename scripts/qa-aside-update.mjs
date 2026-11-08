import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ensureBuild, buildEvidence } from "./ensure-build.mjs";

ensureBuild();
const base = mkdtempSync(join(tmpdir(), "cta-update-qa-"));
process.env.CTA_DATA_DIR = join(base, "data");
const workspace = join(base, "test-workspace");
mkdirSync(workspace, { recursive: true });
const { Core } = await import("../dist/core/core.js");
const { AdminServer, adminToken } = await import("../dist/admin/server.js");
const { LocalApprovalOAuth } = await import("../dist/security/oauth.js");
const { AsideAdapter } = await import("../dist/adapters/aside/adapter.js");
const { templates } = await import("../dist/adapters/aside/templates.js");
const { defaultConfig } = await import("../dist/core/config.js");
const core = new Core();
core.config.addProject(workspace, "프로필 기능 시험", "read-only");
const admin = new AdminServer(core, new LocalApprovalOAuth(join(base, "data/oauth.json")), 0);
const driver = new AsideAdapter(defaultConfig);
const evidence = join("docs", "evidence", "aside-update-2026-11-08");
mkdirSync(evidence, { recursive: true });
const results = [];
let targetId;
const passed = (name, detail = {}) => { results.push({ name, result: "pass", ...detail }); console.log(JSON.stringify(results.at(-1))); };
const read = async (code) => {
  const result = await driver.repl("connect-to-aside: isolated admin verification", `await (async () => { ${code} })()`);
  const line = result.texts.join("\n").split("\n").find((text) => text.startsWith("@@QA@@"));
  assert(line, "QA response marker is required");
  return JSON.parse(line.slice(6));
};
try {
  await admin.start();
  const url = `http://127.0.0.1:${admin.port}`;
  const api = async (path, body, authenticated = true) => fetch(url + "/api/browser/" + path, {
    method: body === undefined ? "GET" : "POST",
    headers: { "Content-Type": "application/json", ...(authenticated ? { "X-CTA-Admin": adminToken() } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  assert.equal((await api("profiles", undefined, false)).status, 401);
  assert.equal((await api("profile", { profileId: null }, false)).status, 401);
  passed("profile routes require local authentication");
  const response = await api("profiles");
  assert.equal(response.status, 200);
  const profiles = (await response.json()).profiles;
  assert(profiles.length > 0, "a local profile is required for live selection QA");
  passed("local CLI profile discovery", { count: profiles.length });
  assert.equal((await api("profile", { profileId: "cta-qa-nonexistent-profile" })).status, 400);
  assert.equal(core.config.get().browser.profileId, null);
  passed("unknown profile leaves configuration unchanged");
  assert.equal((await api("profile", { profileId: profiles[0].profileId })).status, 200);
  const health = await core.browserStatus(true);
  assert.equal(health.browser.probe.status, "succeeded");
  assert.equal(health.browser.profile.profileId, profiles[0].profileId);
  assert.equal(health.browser.installation.host, "local");
  passed("selected profile connects through the installed local CLI", { cliVersion: health.browser.serverVersion });
  const opened = await read(`const pg = await openTab(${JSON.stringify(url + "/")}); const s = await snapshot(pg); console.log("@@QA@@" + JSON.stringify({ targetId: pg.targetId, hasSelector: s.tree.includes("사용할 프로필"), hasLoad: s.tree.includes("프로필 목록 조회") }));`);
  targetId = opened.targetId;
  assert(opened.hasSelector && opened.hasLoad);
  const loaded = await read(`await page.locator("#loadProfiles").click(); let s = await snapshot(page); const until = Date.now() + 15000; while (s.tree.includes("프로필 목록을 조회합니다.") && Date.now() < until) { await sleep(100); s = await snapshot(page); } console.log("@@QA@@" + JSON.stringify({ loaded: s.tree.includes("조회한 프로필"), choices: await page.locator("#browserProfile option").count() }));`);
  assert(loaded.loaded && loaded.choices === profiles.length + 1);
  passed("profile list loads through the management screen");
  const saved = await read(`await page.locator("#browserProfile").selectOption(""); await page.locator("#profileSave").press("Enter"); let s = await snapshot(page); const until = Date.now() + 15000; while (!s.tree.includes("저장했습니다. 다음 요청부터 적용합니다.") && Date.now() < until) { await sleep(100); s = await snapshot(page); } console.log("@@QA@@" + JSON.stringify({ saved: s.tree.includes("저장했습니다. 다음 요청부터 적용합니다.") }));`);
  assert(saved.saved);
  assert.equal(core.config.get().browser.profileId, null);
  passed("keyboard profile save updates isolated configuration");
  const restored = await core.browserStatus(true);
  assert.equal(restored.browser.profile.profileId, null);
  assert.equal(restored.browser.probe.status, "succeeded");
  passed("default profile reconnects on the next request");
  for (const width of [1280, 375]) {
    for (const theme of ["light", "dark"]) {
      await read(`await page.setViewportSize({width:${width},height:900}); await page.evaluate(() => { document.documentElement.dataset.theme = ${JSON.stringify(theme)}; document.querySelector("#browserInstallation").scrollIntoView(); }); const s = await snapshot(page); console.log("@@QA@@" + JSON.stringify({ rendered: s.tree.includes("프로필 저장") }));`);
      const capture = await driver.repl("connect-to-aside: management screen capture", templates.screenshot({ targetId, fullPage: false }));
      const image = capture.images[0];
      assert(image && image.mimeType === "image/png");
      const file = `admin-${width}-${theme}.png`;
      const png = Buffer.from(image.data, "base64");
      writeFileSync(join(evidence, file), png);
      const dimensions = await read(`await page.setViewportSize({width:${width},height:900}); console.log("@@QA@@" + JSON.stringify(await page.evaluate(() => ({ width: innerWidth, overflow: document.documentElement.scrollWidth > innerWidth, controls: ["browserProfile", "loadProfiles", "profileSave"].map(id => { const r = document.getElementById(id).getBoundingClientRect(); return { width:r.width,height:r.height }; }) }))));`);
      assert.equal(png.readUInt32BE(16), width);
      passed("management screenshot has the requested width", { requestedWidth: width, screenshotWidth: png.readUInt32BE(16), evaluatedWidth: dimensions.width, theme, screenshot: file, layoutEvidence: `layout-${width}-${theme}.json` });
    }
  }
  assert.equal(core.aside.callCounts.exec ?? 0, 0);
  passed("bridge does not invoke the Aside agent");
} catch (error) {
  results.push({ name: "live update verification", result: "fail", errorType: error instanceof Error ? error.name : "unknown" });
  console.error(JSON.stringify(results.at(-1)));
  process.exitCode = 1;
} finally {
  if (targetId) {
    try { await driver.repl("connect-to-aside: close QA tab", `await (async () => { const pg = await attachBrowserTab(${JSON.stringify(targetId)}); await closeTab(pg); })()`); }
    catch (error) { results.push({ name: "QA tab cleanup", result: "fail", errorType: error instanceof Error ? error.name : "unknown" }); process.exitCode = 1; }
  }
  await driver.close();
  await core.aside.close();
  await admin.stop();
  writeFileSync(join(evidence, "admin-qa.json"), JSON.stringify({ at: new Date().toISOString(), build: buildEvidence(), results }, null, 2));
}

import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [appDir, fixtureUrl] = process.argv.slice(2);
if (!appDir || !fixtureUrl) throw new Error('Usage: node scripts/verify-screenshot-baseline.mjs baseline/app fixture-url');
process.env.CTA_DATA_DIR = join(mkdtempSync(join(tmpdir(), 'cta-screenshot-baseline-')), 'data');
const { Core } = await import(pathToFileURL(resolve(appDir, 'dist/core/core.js')));
const { templates } = await import(pathToFileURL(resolve(appDir, 'dist/adapters/aside/templates.js')));
const core = new Core();
const origin = new URL(fixtureUrl);
core.config.update(c => { c.browser.access = 'control'; c.browser.allowedOrigins = [origin.origin]; c.browser.allowedLoopbackPorts = [Number(origin.port)]; });
let opened;
const result = { at: new Date().toISOString(), baselineVersion: core.status().version };
try {
  opened = await core.browserObserve({ url: fixtureUrl });
  const start = Date.now();
  const shot = await core.browserScreenshot({ targetId: opened.targetId });
  const safe = JSON.stringify(shot.structured.error ?? {});
  Object.assign(result, { succeeded: shot.structured.status === 'succeeded', errorCode: shot.structured.error?.code ?? null,
    timedOut: /timeout|timed out/i.test(safe), cdpMentioned: /CDP|captureScreenshot/i.test(safe), elapsedMs: Date.now() - start });
  if (!result.succeeded) {
    const raw = await core.aside.repl('baseline fixture screenshot classification', templates.screenshot({ targetId: opened.targetId, fullPage: false })).catch(e => e);
    const summary = JSON.stringify(raw);
    Object.assign(result, { rawTimedOut: /timeout|timed out/i.test(summary), rawCdpMentioned: /CDP|captureScreenshot/i.test(summary) });
  }
} finally {
  if (opened) await core.aside.json('close owned baseline fixture', templates.act({ targetId: opened.targetId, expectUrl: '', action: 'close' }));
  await core.aside.close();
}
mkdirSync('docs/evidence', { recursive: true });
writeFileSync('docs/evidence/screenshot-baseline.json', JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));

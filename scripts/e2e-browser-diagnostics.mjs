// Controlled local tabs only. Baseline mode deliberately widens the shared-page race window.
import { createServer } from 'node:http';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { once } from 'node:events';
import { ensureBuild, buildEvidence } from './ensure-build.mjs';

const baseline = process.argv.includes('--baseline');
if (!baseline) ensureBuild();
const { Core } = await import('../dist/core/core.js');
const { templates } = await import('../dist/adapters/aside/templates.js');
process.env.CTA_DATA_DIR = join(mkdtempSync(join(tmpdir(), 'cta-diagnostics-e2e-')), 'data');
const server = createServer((req, res) => {
  const marker = new URL(req.url, 'http://fixture').pathname === '/a' ? 'fixture-a' : 'fixture-b';
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  res.end('<!doctype html><html><head><title>' + marker + '</title></head><body><h1>' + marker + '</h1><input aria-label="Fixture input"><button onclick="document.getElementById(\'count\').textContent=++window.clicks">Fixture click</button><p id="count">0</p><script>window.clicks=0</script></body></html>');
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const port = server.address().port;
const origin = 'http://127.0.0.1:' + port;
const core = new Core();
core.config.update(c => { c.browser.access = 'full'; c.browser.allowedOrigins = [origin]; c.browser.allowedLoopbackPorts = [port]; });
const opened = [];
const results = [];
const check = (name, ok, detail) => { results.push({ name, ok, detail }); console.log(ok ? 'PASS' : 'FAIL', name, JSON.stringify(detail ?? null)); };
try {
  const a = await core.browserObserve({ url: origin + '/a' }); opened.push(a.targetId);
  const b = await core.browserObserve({ url: origin + '/b' }); opened.push(b.targetId);
  const pairs = [];
  for (let i = 0; i < 3; i++) {
    const observe = (targetId) => templates.observe({ targetId, interactive: true }).replace('const pg = page;', 'await sleep(100); const pg = page;');
    const pair = await Promise.all([core.aside.json('diagnostic race fixture a', observe(a.targetId)), core.aside.json('diagnostic race fixture b', observe(b.targetId))]);
    pairs.push(pair.map(x => x.value.title));
  }
  check('shared REPL delayed concurrent attachment preserves each target', pairs.every(x => x[0] === 'fixture-a' && x[1] === 'fixture-b'), pairs);
  if (!baseline) {
    const before = core.aside.callCounts.repl;
    await core.browserStatus(); core.status();
    check('cached status makes no REPL calls', core.aside.callCounts.repl === before);
    const probes = await Promise.all([core.browserStatus(true), core.browserStatus(true)]);
    check('explicit duplicate probes coalesce to one tabs-only call', core.aside.callCounts.repl === before + 1 && probes.every(x => x.browser.probe.status === 'succeeded'));
    const observations = await Promise.all([core.browserObserve({ targetId: a.targetId }), core.browserObserve({ targetId: b.targetId })]);
    check('concurrent bridge observations preserve target and title', observations[0].targetId === a.targetId && observations[0].title === 'fixture-a' && observations[1].targetId === b.targetId && observations[1].title === 'fixture-b');
    const same = await core.browserObserve({ targetId: a.targetId });
    const ref = same.tree.match(/button "Fixture click" \[ref=(e\d+)\]/)?.[1];
    if (!ref) throw new Error('fixture click ref missing');
    const request = { targetId: a.targetId, snapshotId: same.snapshotId, action: 'click', ref, effect: 'page_state' };
    const actions = await Promise.all([core.browserAct({ ...request, clientRequestId: 'race-snapshot-first' }), core.browserAct({ ...request, clientRequestId: 'race-snapshot-second' })]);
    check('same snapshot admits one changing request', actions.filter(x => x.structured.status === 'succeeded').length === 1 && actions.some(x => x.structured.error?.code === 'STALE_SNAPSHOT'));
    const final = await core.aside.json('read owned fixture click count', 'await (async () => { await attachBrowserTab(' + JSON.stringify(a.targetId) + '); const pg = page; console.log("@@CTA@@" + JSON.stringify(await pg.evaluate(() => document.getElementById("count").textContent))); })()');
    check('only one fixture click executed', final.value === '1', final.value);
    const backend = core.status().browser;
    check('validated real browser health and scoped diagnostic stats', backend.backend === 'aside_repl' && backend.lastSuccessAt !== null && backend.replStats.diagnostic.succeeded === 1, { backend: backend.backend, lastSuccessAt: backend.lastSuccessAt, probe: backend.probe, replStats: backend.replStats });
  }
} catch (err) {
  check('diagnostics fixture execution', false, { name: err.name, code: err.code, message: err.message });
} finally {
  for (const targetId of opened) {
    try { await core.aside.json('close owned diagnostic fixture', templates.act({ targetId, expectUrl: '', action: 'close' })); }
    catch (err) { check('close owned fixture', false, { code: err.code, name: err.name }); }
  }
  await core.aside.close();
  await new Promise((resolve, reject) => server.close(err => err ? reject(err) : resolve()));
}
mkdirSync('docs/evidence', { recursive: true });
writeFileSync('docs/evidence/browser-diagnostics-' + (baseline ? 'baseline' : 'improved') + '.json', JSON.stringify({ at: new Date().toISOString(), baseline, build: buildEvidence(), results }, null, 2));
process.exit(results.every(x => x.ok) ? 0 : 1);

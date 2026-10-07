import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ensureBuild, buildEvidence } from './ensure-build.mjs';

ensureBuild();
const root = join(import.meta.dirname, '..');
const { VERSION } = await import('../dist/core/version.js');
const lock = JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8'));
const build = buildEvidence();
if (VERSION !== build.version || lock.version !== VERSION || lock.packages[''].version !== VERSION) throw new Error('Version mismatch');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
function files(directory) {
  const result = [];
  for (const entry of readdirSync(join(root, directory), { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const path = directory + '/' + entry.name;
    if (entry.isDirectory()) result.push(...files(path));
    else result.push({ path, sha256: hash(readFileSync(join(root, path))) });
  }
  return result;
}
const sources = [...files('src'), ...['package.json', 'package-lock.json', 'tsconfig.json'].map(path => ({ path, sha256: hash(readFileSync(join(root, path))) }))];
const dist = files('dist');
const screenshots = readdirSync(join(root, 'output/playwright')).filter(x => x.endsWith('.png')).sort().map(name => {
  const path = 'output/playwright/' + name;
  const bytes = readFileSync(join(root, path));
  if (!bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) throw new Error('Invalid PNG: ' + name);
  return { path, sha256: hash(bytes), width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
});
if (screenshots.length !== 20) throw new Error('Expected 20 UI captures');
const out = { at: new Date().toISOString(), build, baselineCommit: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(),
  branch: execFileSync('git', ['branch', '--show-current'], { cwd: root, encoding: 'utf8' }).trim(),
  sourceManifestSha256: hash(JSON.stringify(sources)), distManifestSha256: hash(JSON.stringify(dist)), sources, dist, screenshots,
  scope: 'Local TypeScript build only; no installer, installed replacement, signing or release publication.' };
mkdirSync(join(root, 'outputs'), { recursive: true });
writeFileSync(join(root, 'outputs/verification.json'), JSON.stringify(out, null, 2));
console.log(JSON.stringify({ ...out, sources: sources.length, dist: dist.length, screenshots: screenshots.length }, null, 2));

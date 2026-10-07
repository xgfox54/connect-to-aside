import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { ensureBuild, buildEvidence } from './ensure-build.mjs';

const baselineCli = process.argv[2];
if (!baselineCli) throw new Error('Usage: node scripts/verify-browser-contract.mjs path/to/baseline/cli.js');
ensureBuild();
const stable = value => value === null || typeof value !== 'object' ? JSON.stringify(value)
  : Array.isArray(value) ? '[' + value.map(stable).join(',') + ']'
  : '{' + Object.keys(value).filter(k => value[k] !== undefined).sort().map(k => JSON.stringify(k) + ':' + stable(value[k])).join(',') + '}';
async function manifest(cli) {
  const base = mkdtempSync(join(tmpdir(), 'cta-contract-'));
  mkdirSync(join(base, 'data'));
  writeFileSync(join(base, 'data/config.json'), JSON.stringify({ http: { port: 0, adminPort: 0 } }));
  const client = new Client({ name: 'browser-contract-check', version: '1' });
  try {
    await client.connect(new StdioClientTransport({ command: process.execPath, args: [resolve(cli), 'stdio'], env: { ...process.env, CTA_DATA_DIR: join(base, 'data') }, stderr: 'pipe' }));
    const { tools } = await client.listTools();
    const cached = await client.callTool({ name: 'browser_status', arguments: {} });
    return { server: client.getServerVersion(), tools, cachedCompatible: cached.isError !== true };
  } finally { await client.close(); }
}
const baseline = await manifest(baselineCli);
const candidate = await manifest('dist/cli.js');
const changes = [];
if (baseline.tools.length !== 34 || candidate.tools.length !== 34) changes.push('tool count differs from 34');
for (const old of baseline.tools) {
  const current = candidate.tools.find(t => t.name === old.name);
  if (!current) { changes.push('missing ' + old.name); continue; }
  const input = structuredClone(current.inputSchema);
  if (old.name === 'browser_status') {
    if (input.properties?.probe?.type !== 'boolean' || input.required?.includes('probe')) changes.push('probe is not optional boolean');
    delete input.properties.probe;
  }
  if (stable(input) !== stable(old.inputSchema) || stable(current.annotations) !== stable(old.annotations)
    || stable(current.outputSchema) !== stable(old.outputSchema)) changes.push('incompatible contract ' + old.name);
}
const out = { at: new Date().toISOString(), build: buildEvidence(), baseline: baseline.server, candidate: candidate.server,
  count: candidate.tools.length, cachedCompatible: baseline.cachedCompatible && candidate.cachedCompatible,
  schemaChange: 'browser_status optional probe:boolean only', changes,
  manifestSha256: createHash('sha256').update(stable(candidate.tools)).digest('hex') };
mkdirSync('docs/evidence', { recursive: true });
writeFileSync('docs/evidence/browser-contract.json', JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
process.exit(changes.length === 0 && out.cachedCompatible ? 0 : 1);

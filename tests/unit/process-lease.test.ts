import { spawn, type ChildProcess } from 'node:child_process';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { beforeAll, beforeEach, afterEach, expect, it } from 'vitest';
import { acquireProcessLease } from '../../src/core/processLease.js';
import { sandbox } from '../helpers.js';

let data: string;
const children: ChildProcess[] = [];
beforeAll(() => execFileSync(process.execPath, ['node_modules/typescript/bin/tsc', '-p', 'tsconfig.json']), 30000);
beforeEach(() => { data = sandbox().data; });
afterEach(async () => {
  await Promise.all(children.splice(0).map(child => new Promise<void>(done => {
    if (child.exitCode !== null || child.signalCode !== null) return done();
    child.once('exit', () => done()); child.kill();
  })));
});

function contender(): Promise<{ child: ChildProcess; outcome: Promise<string> }> {
  const moduleUrl = pathToFileURL(resolve('dist/core/processLease.js')).href;
  const code = `import {acquireCoreLease} from ${JSON.stringify(moduleUrl)};
    process.send('waiting'); process.once('message',async()=>{
      try {await acquireCoreLease('fixture');process.send('acquired');}
      catch(error){process.send(error.code);process.exit(2);}
    });`;
  const child = spawn(process.execPath, ['--input-type=module', '-e', code], { env: { ...process.env, CTA_DATA_DIR: data }, windowsHide: true, stdio: ['ignore', 'ignore', 'ignore', 'ipc'] });
  children.push(child);
  return new Promise((ready, reject) => {
    child.once('error', reject);
    child.once('message', () => ready({ child, outcome: new Promise(resolve => child.once('message', value => resolve(String(value)))) }));
  });
}

it('admits exactly one simultaneous Core and recovers after its process is killed', async () => {
  const contenders = await Promise.all(Array.from({ length: 6 }, () => contender()));
  for (const item of contenders) item.child.send('start');
  const outcomes = await Promise.all(contenders.map(item => item.outcome));
  expect(outcomes.filter(value => value === 'acquired')).toHaveLength(1);
  expect(outcomes.filter(value => value === 'PROCESS_LEASE_BUSY')).toHaveLength(5);
  const winner = contenders[outcomes.indexOf('acquired')];
  if (!winner) throw new Error('Missing winner');
  await new Promise<void>(done => { winner.child.once('exit', () => done()); winner.child.kill(); });
  const next = await contender(); next.child.send('start');
  expect(await next.outcome).toBe('acquired');
}, 15000);

it('refuses a start during an update without deleting the existing runtime record', async () => {
  const runtime = join(data, 'runtime.json');
  writeFileSync(runtime, JSON.stringify({ fixture: true }));
  const release = await acquireProcessLease('update');
  try {
    const next = await contender(); next.child.send('start');
    expect(await next.outcome).toBe('PROCESS_LEASE_BUSY');
    expect(JSON.parse(readFileSync(runtime, 'utf8'))).toEqual({ fixture: true });
  } finally { await release(); }
});

it('does not replace the live PID lock of an earlier installed version', async () => {
  writeFileSync(join(data, 'core.lock'), JSON.stringify({ pid: process.pid }));
  const next = await contender(); next.child.send('start');
  expect(await next.outcome).toBe('PROCESS_LEASE_BUSY');
  expect(JSON.parse(readFileSync(join(data, 'core.lock'), 'utf8'))).toEqual({ pid: process.pid });
});

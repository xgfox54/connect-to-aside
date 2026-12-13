import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { ConfigStore, PRESETS } from '../../src/core/config.js';

let root: string;
let data: string;
let file: string;
let id: string;
beforeAll(() => {
  const built = spawnSync(process.execPath, ['node_modules/typescript/bin/tsc', '-p', 'tsconfig.json'], { encoding: 'utf8' });
  expect(built.status, built.stdout + built.stderr).toBe(0);
}, 30_000);
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'cta-cli-permissions-'));
  data = join(root, 'appdata');
  mkdirSync(data);
  mkdirSync(join(root, 'test-workspace'));
  file = join(data, 'config.json');
  vi.stubEnv('CTA_DATA_DIR', data);
  const store = new ConfigStore(file);
  id = store.addProject(join(root, 'test-workspace'), 'fixture', 'full-write').id;
});
afterEach(() => { vi.unstubAllEnvs(); rmSync(root, { recursive: true, force: true }); });
const cli = (...args: string[]) => spawnSync(process.execPath, [resolve('dist/cli.js'), ...args], {
  encoding: 'utf8', env: { ...process.env, CTA_DATA_DIR: data }, timeout: 10_000,
});

it.each(['--files', '--commands', '--sensitive', '--preset', '--access'])('rejects invalid %s without changing configuration bytes', (flag) => {
  const before = readFileSync(file);
  const result = flag === '--access' ? cli('browser', 'set', flag, 'typo') : cli('project', 'set', id, flag, 'typo');
  expect(result.status).toBe(1);
  expect(result.stderr).toContain('INVALID_ARGUMENT');
  expect(readFileSync(file)).toEqual(before);
});

it.each(['--files', '--commands', '--sensitive', '--preset', '--access'])('rejects missing %s value without writing', (flag) => {
  const before = readFileSync(file);
  const result = flag === '--access' ? cli('browser', 'set', flag) : cli('project', 'set', id, flag);
  expect(result.status).toBe(1);
  expect(result.stderr).toContain('INVALID_ARGUMENT');
  expect(readFileSync(file)).toEqual(before);
});

it.each(['off', 'approve', 'full'])('applies explicit command mode %s and clears a temporary grant', (mode) => {
  new ConfigStore(file).update(cfg => { cfg.projects[0]!.permissions.commandsFullUntil = '2099-01-01T00:00:00Z'; });
  expect(cli('project', 'set', id, '--commands', mode).status).toBe(0);
  const permissions = new ConfigStore(file).project(id).permissions;
  expect(permissions.commands).toBe(mode);
  expect(permissions.commandsFullUntil).toBeNull();
});

it.each(['off', 'read', 'write'])('accepts file mode %s', (mode) => {
  expect(cli('project', 'set', id, '--files', mode).status).toBe(0);
  expect(new ConfigStore(file).project(id).permissions.files).toBe(mode);
});

it.each(['allow', 'block'])('accepts sensitive mode %s', (mode) => {
  expect(cli('project', 'set', id, '--sensitive', mode).status).toBe(0);
  expect(new ConfigStore(file).project(id).permissions.allowSensitiveFiles).toBe(mode === 'allow');
});

it.each(['off', 'observe', 'control', 'full'])('accepts browser mode %s', (mode) => {
  expect(cli('browser', 'set', '--access', mode).status).toBe(0);
  expect(new ConfigStore(file).get().browser.access).toBe(mode);
});

it.each(Object.keys(PRESETS))('accepts preset %s', (preset) => {
  expect(cli('project', 'set', id, '--preset', preset).status).toBe(0);
  expect(new ConfigStore(file).project(id).permissions).toEqual(PRESETS[preset]);
});

it('rejects an unknown add preset before changing configuration', () => {
  const before = readFileSync(file);
  const result = cli('project', 'add', join(root, 'test-workspace'), '--preset', 'typo');
  expect(result.status).toBe(1);
  expect(result.stderr).toContain('INVALID_ARGUMENT');
  expect(readFileSync(file)).toEqual(before);
});

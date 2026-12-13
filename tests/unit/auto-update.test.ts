import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { bridgeBusy, readUpdateState, runUpdate, setAutoUpdate, updateStateProblem } from '../../src/update/autoUpdate.js';
import { sandbox } from '../helpers.js';
import { acquireProcessLease } from '../../src/core/processLease.js';
import { BridgeError } from '../../src/core/util.js';

const installerBytes = Buffer.from('fake installer for 9.9.9');
const releaseKey = generateKeyPairSync('ed25519');
const otherKey = generateKeyPairSync('ed25519');
const publicKeys = [releaseKey.publicKey.export({ format: 'der', type: 'spki' }).toString('base64')];
let server: Server;
let base: string;
let release: { tag_name: string; assets: { links: { name: string; url: string }[] } };
let githubRelease: { tag_name: string; assets: { name: string; browser_download_url: string }[] };
let sums: string;
let signature: string;
let downloads: string[];
let dir: string;
const signSums = (key = releaseKey.privateKey) => sign(null, Buffer.from(sums), key).toString('base64');

beforeEach(async () => {
  dir = sandbox().data;
  downloads = [];
  server = createServer((req, res) => {
    const url = decodeURIComponent(req.url ?? '');
    if (url === '/releases/permalink/latest') return res.end(JSON.stringify(release));
    if (url === '/repos/o/r/releases/latest') return res.end(JSON.stringify(githubRelease));
    if (url.startsWith('/maintenance/')) {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.end('<!doctype html><title>공공 GitLab 점검 안내</title>');
    }
    downloads.push(url);
    if (url.endsWith('/SHA256SUMS.txt')) return res.end(sums);
    if (url.endsWith('/SHA256SUMS.txt.sig')) return res.end(signature);
    if (url.endsWith('.exe')) return res.end(installerBytes);
    res.statusCode = 404;
    res.end();
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const folder = `${base}/packages/generic/connect-to-aside/9.9.9/`;
  release = { tag_name: 'v9.9.9', assets: { links: [
    { name: 'connect-to-aside-setup-9.9.9.exe', url: folder + 'connect-to-aside-setup-9.9.9.exe' },
    { name: 'SHA256SUMS.txt', url: folder + 'SHA256SUMS.txt' },
    { name: 'SHA256SUMS.txt.sig', url: folder + 'SHA256SUMS.txt.sig' },
  ] } };
  const githubFolder = `${base}/o/r/releases/download/v9.9.9/`;
  githubRelease = { tag_name: 'v9.9.9', assets: ['connect-to-aside-setup-9.9.9.exe', 'SHA256SUMS.txt', 'SHA256SUMS.txt.sig'].map((name) => ({ name, browser_download_url: githubFolder + name })) };
  sums = createHash('sha256').update(installerBytes).digest('hex') + '  connect-to-aside-setup-9.9.9.exe\n';
  signature = signSums();
});
afterEach(() => new Promise<void>((resolve) => server.close(() => resolve())));

const update = (extra: Partial<Parameters<typeof runUpdate>[0]> = {}) => {
  const launched: string[] = [];
  const run = runUpdate({ mode: 'install', apiBase: base, currentVersion: '1.2.0', downloadDir: dir, publicKeys, isBusy: async () => false, launch: (p) => launched.push(p), ...extra });
  return { run, launched };
};

describe('automatic update', () => {
  it('holds the update reservation through installer execution and releases it on launch failure', async () => {
    let reservedDuringLaunch = false;
    const { run } = update({ launch: async () => {
      try { const release = await acquireProcessLease('update'); await release(); }
      catch (error) {
        if (!(error instanceof BridgeError)) throw error;
        reservedDuringLaunch = error.code === 'PROCESS_LEASE_BUSY';
      }
      throw new Error('Fixture installer launch failed');
    } });
    expect((await run).result).toBe('failed');
    expect(reservedDuringLaunch).toBe(true);
    const release = await acquireProcessLease('update'); await release();
  });
  it('waits if work starts during verified download', async () => {
    let checks = 0;
    const { run, launched } = update({ isBusy: async () => ++checks > 1 });
    expect((await run).result).toBe('waiting');
    expect(checks).toBe(2);
    expect(downloads).toHaveLength(3);
    expect(launched).toEqual([]);
  });

  it('does not launch when the final busy check fails', async () => {
    let checks = 0;
    const { run, launched } = update({ isBusy: async () => {
      if (++checks > 1) throw new Error('fake busy check failure');
      return false;
    } });
    expect((await run).result).toBe('failed');
    expect(launched).toEqual([]);
  });

  it('keeps dry run verified without launching or rechecking busy', async () => {
    let checks = 0;
    const { run, launched } = update({ dryRun: true, isBusy: async () => ++checks > 1 });
    expect((await run).result).toBe('verified');
    expect(checks).toBe(1);
    expect(launched).toEqual([]);
  });

  it('downloads a newer verified installer and starts it', async () => {
    // Given a newer release whose installer matches its checksum list.
    setAutoUpdate(true);
    // When the updater installs.
    const { run, launched } = update();
    const outcome = await run;
    // Then the verified installer is saved and launched, and the user's choice stays on.
    expect(outcome).toMatchObject({ result: 'installing', latestVersion: '9.9.9' });
    expect(launched).toEqual([join(dir, 'connect-to-aside-setup-9.9.9.exe')]);
    expect(readFileSync(launched[0] ?? '')).toEqual(installerBytes);
    expect(readUpdateState()).toMatchObject({ enabled: true, lastResult: 'installing', latestVersion: '9.9.9' });
  });

  it('does nothing when the installed version is already the latest', async () => {
    // Given the installed version equals the latest release.
    const { run, launched } = update({ currentVersion: '9.9.9' });
    // Then nothing is downloaded or launched.
    expect((await run).result).toBe('up_to_date');
    expect(downloads).toEqual([]);
    expect(launched).toEqual([]);
  });

  it('refuses an installer that does not match the checksum list', async () => {
    // Given a checksum list that does not match the served installer.
    sums = '0'.repeat(64) + '  connect-to-aside-setup-9.9.9.exe\n';
    signature = signSums();
    const { run, launched } = update();
    // Then the installer is neither saved nor run.
    expect((await run).result).toBe('failed');
    expect(launched).toEqual([]);
    expect(existsSync(join(dir, 'connect-to-aside-setup-9.9.9.exe'))).toBe(false);
  });

  it('refuses a release without a signature before downloading anything', async () => {
    // Given a release that has no SHA256SUMS.txt.sig.
    release.assets.links = release.assets.links.filter((link) => link.name !== 'SHA256SUMS.txt.sig');
    const { run, launched } = update();
    // Then nothing is downloaded or run.
    expect((await run).result).toBe('failed');
    expect(downloads).toEqual([]);
    expect(launched).toEqual([]);
  });

  it('refuses checksums signed by a key the app does not trust', async () => {
    // Given an attacker who can publish releases but does not hold the release key.
    signature = signSums(otherKey.privateKey);
    const { run, launched } = update();
    // Then the installer is never downloaded or run.
    const outcome = await run;
    expect(outcome.result).toBe('failed');
    expect(outcome.detail).toMatch(/signature/);
    expect(downloads.some((url) => url.endsWith('.exe'))).toBe(false);
    expect(launched).toEqual([]);
  });

  it('refuses a validly signed list whose content was changed afterwards', async () => {
    // Given a signature made for different checksum content.
    signature = signSums();
    sums = sums.replace(/^./, (c) => (c === 'a' ? 'b' : 'a'));
    const { run, launched } = update();
    // Then nothing is installed.
    expect((await run).result).toBe('failed');
    expect(launched).toEqual([]);
  });

  it('refuses download links outside the release package folder', async () => {
    // Given a release whose installer link points somewhere else.
    release.assets.links[0] = { name: 'connect-to-aside-setup-9.9.9.exe', url: 'https://example.com/connect-to-aside-setup-9.9.9.exe' };
    const { run, launched } = update();
    // Then nothing is downloaded or run.
    expect((await run).result).toBe('failed');
    expect(downloads).toEqual([]);
    expect(launched).toEqual([]);
  });

  it('accepts links that name the package folder by its encoded release tag', async () => {
    // Given links in the form GitLab uses for tagged uploads, with encoded dots.
    release.assets.links = release.assets.links.map((link) => ({ ...link, url: `${base}/packages/generic/connect-to-aside/v9%2E9%2E9/${link.name.replace(/\./g, '%2E')}` }));
    const { run, launched } = update();
    // Then the installer is verified and launched.
    expect((await run).result).toBe('installing');
    expect(launched).toHaveLength(1);
  });

  it('refuses encoded links that climb out of the package folder', async () => {
    // Given an encoded path that tries to leave the version folder.
    release.assets.links[0] = { name: 'connect-to-aside-setup-9.9.9.exe', url: `${base}/packages/generic/connect-to-aside/9.9.9/..%2F..%2Fother%2Fconnect-to-aside-setup-9.9.9.exe` };
    const { run, launched } = update();
    // Then nothing is downloaded or run.
    expect((await run).result).toBe('failed');
    expect(downloads).toEqual([]);
    expect(launched).toEqual([]);
  });

  it('waits while ChatGPT work is running or awaiting approval', async () => {
    // Given the bridge reports active work.
    const { run, launched } = update({ isBusy: async () => true });
    // Then installation is postponed without downloading.
    expect((await run).result).toBe('waiting');
    expect(downloads).toEqual([]);
    expect(launched).toEqual([]);
  });

  it('reports a newer release in check mode without downloading', async () => {
    // When only checking.
    const outcome = await runUpdate({ mode: 'check', apiBase: base, currentVersion: '1.2.0' });
    // Then the new version is reported and nothing is downloaded.
    expect(outcome).toMatchObject({ result: 'available', latestVersion: '9.9.9' });
    expect(downloads).toEqual([]);
  });

  it('keeps the user choice when switching automatic updates on and off', () => {
    // When the setting is toggled.
    expect(setAutoUpdate(true).enabled).toBe(true);
    expect(setAutoUpdate(false).enabled).toBe(false);
    // Then the stored file follows the last choice.
    expect(readUpdateState().enabled).toBe(false);
  });

  it('reports a damaged settings file instead of treating it as off', () => {
    // Given a settings file that is not valid JSON.
    writeFileSync(join(dir, 'auto-update.json'), '{ broken');
    // Then the problem is reported and saving a choice repairs it.
    expect(updateStateProblem()).not.toBeNull();
    setAutoUpdate(true);
    expect(updateStateProblem()).toBeNull();
    expect(readUpdateState().enabled).toBe(true);
  });
});

describe('busy check before installing', () => {
  const bridge = async (respond: (res: import('node:http').ServerResponse) => void) => {
    const srv = createServer((_req, res) => respond(res));
    await new Promise<void>((resolve) => srv.listen(0, '127.0.0.1', resolve));
    writeFileSync(join(dir, 'runtime.json'), JSON.stringify({ adminPort: (srv.address() as AddressInfo).port }));
    writeFileSync(join(dir, 'admin-token'), 'token');
    return srv;
  };
  const close = (srv: Server) => new Promise<void>((resolve) => srv.close(() => resolve()));

  it('treats a bridge that never started as idle', async () => {
    expect(await bridgeBusy()).toBe(false);
  });

  it('treats a bridge that is not listening as idle', async () => {
    // Given runtime information for a port nobody listens on.
    const srv = await bridge((res) => res.end('{}'));
    await close(srv);
    expect(await bridgeBusy()).toBe(false);
  });

  it('treats an error answer as busy so running work is not cut off', async () => {
    const srv = await bridge((res) => { res.statusCode = 500; res.end(); });
    expect(await bridgeBusy()).toBe(true);
    await close(srv);
  });

  it('reports running commands or pending approvals as busy and nothing as idle', async () => {
    let status = { runningJobs: 1, pendingApprovals: 0, runningWorkflows: 0 };
    const srv = await bridge((res) => res.end(JSON.stringify({ status })));
    expect(await bridgeBusy()).toBe(true);
    status = { runningJobs: 0, pendingApprovals: 1, runningWorkflows: 0 };
    expect(await bridgeBusy()).toBe(true);
    status = { runningJobs: 0, pendingApprovals: 0, runningWorkflows: 1 };
    expect(await bridgeBusy()).toBe(true);
    status = { runningJobs: 0, pendingApprovals: 0, runningWorkflows: 0 };
    expect(await bridgeBusy()).toBe(false);
    await close(srv);
  });
});

describe('release sources', () => {
  const run = (apiBases: string[], extra: Partial<Parameters<typeof runUpdate>[0]> = {}) => {
    const launched: string[] = [];
    const outcome = runUpdate({ mode: 'install', apiBases, currentVersion: '1.2.0', downloadDir: dir, publicKeys, isBusy: async () => false, launch: (p) => launched.push(p), ...extra });
    return { outcome, launched };
  };

  it('installs from GitHub when GitLab returns its maintenance page', async () => {
    const { outcome, launched } = run([`${base}/maintenance/api/v4/projects/1`, `${base}/repos/o/r`]);
    expect(await outcome).toMatchObject({ result: 'installing', latestVersion: '9.9.9' });
    expect(downloads).toContain('/o/r/releases/download/v9.9.9/connect-to-aside-setup-9.9.9.exe');
    expect(readFileSync(launched[0] ?? '')).toEqual(installerBytes);
  });

  it('reports maintenance instead of a JSON parse error when every source is down', async () => {
    const { outcome, launched } = run([`${base}/maintenance/a`, `${base}/maintenance/b`]);
    const result = await outcome;
    expect(result.result).toBe('failed');
    expect(result.detail).toContain('web page instead of release data');
    expect(result.detail).not.toContain('Unexpected token');
    expect(launched).toEqual([]);
  });

  it('refuses GitHub assets from another repository', async () => {
    githubRelease.assets = githubRelease.assets.map((asset) => ({ ...asset, browser_download_url: asset.browser_download_url.replace('/o/r/', '/evil/r/') }));
    const { outcome, launched } = run([`${base}/repos/o/r`]);
    const result = await outcome;
    expect(result.result).toBe('failed');
    expect(result.detail).toContain('refusing download');
    expect(launched).toEqual([]);
  });

  it('uses the source with the higher version when both answer', async () => {
    release.tag_name = 'v1.2.5';
    const { outcome } = run([base, `${base}/repos/o/r`], { mode: 'check' });
    expect(await outcome).toMatchObject({ result: 'available', latestVersion: '9.9.9' });
  });
});


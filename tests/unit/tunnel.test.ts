import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
const mocked = vi.hoisted(() => ({ spawn: vi.fn() }));
vi.mock('node:child_process', () => ({ spawn: mocked.spawn }));
vi.mock('node:fs', () => ({ existsSync: () => true }));
import { QuickTunnel } from '../../src/transports/tunnel.js';

function child() {
  return Object.assign(new EventEmitter(), { stdout: new EventEmitter(), stderr: new EventEmitter(), kill: vi.fn() });
}
beforeEach(() => { vi.useFakeTimers(); mocked.spawn.mockReset(); });
afterEach(() => vi.useRealTimers());

it('clears URL on stop and ignores old events after restart', async () => {
  const old = child(); const next = child();
  mocked.spawn.mockReturnValueOnce(old).mockReturnValueOnce(next);
  const tunnel = new QuickTunnel();
  const first = tunnel.start(1234);
  const delayedData = old.stdout.listeners('data')[0]!;
  const delayedExit = old.listeners('exit')[0]!;
  old.stdout.emit('data', Buffer.from('https://first.trycloudflare.com'));
  expect(await first).toBe('https://first.trycloudflare.com');
  tunnel.stop();
  expect(tunnel.url).toBeNull();
  const second = tunnel.start(1234);
  delayedExit(0);
  delayedData(Buffer.from('https://stale.trycloudflare.com'));
  old.emit('exit', 0);
  old.stdout.emit('data', Buffer.from('https://stale.trycloudflare.com'));
  expect(tunnel.state).toBe('starting');
  next.stderr.emit('data', Buffer.from('https://second.trycloudflare.com'));
  expect(await second).toBe('https://second.trycloudflare.com');
  expect(tunnel.state).toBe('up');
  tunnel.onDown = vi.fn();
  next.emit('exit', 1);
  expect(tunnel.url).toBeNull();
  expect(tunnel.state).toBe('down');
  expect(tunnel.onDown).toHaveBeenCalledOnce();
  next.emit('close', 1);
  expect(next.listenerCount('error')).toBe(0);
  expect(next.listenerCount('exit')).toBe(0);
});

it.each(['error', 'exit', 'timeout', 'stop'] as const)('settles startup on %s and ignores late URL', async (event) => {
  const process = child(); mocked.spawn.mockReturnValue(process);
  const tunnel = new QuickTunnel();
  const outcome = tunnel.start(1234, 100).catch((error: { code: string }) => error.code);
  if (event === 'timeout') await vi.advanceTimersByTimeAsync(100);
  else if (event === 'stop') tunnel.stop();
  else process.emit(event, event === 'error' ? new Error('fake spawn failure') : 1);
  await vi.advanceTimersByTimeAsync(100);
  expect(await outcome).toBe(event === 'timeout' ? 'TUNNEL_TIMEOUT' : 'TUNNEL_FAILED');
  if (event === 'timeout' || event === 'stop') expect(process.kill).toHaveBeenCalledOnce();
  process.stdout.emit('data', Buffer.from('https://late.trycloudflare.com'));
  expect(tunnel.url).toBeNull();
  expect(tunnel.state).toBe(event === 'stop' ? 'stopped' : 'down');
  expect(vi.getTimerCount()).toBe(0);
  expect(process.stdout.listenerCount('data')).toBe(0);
  expect(process.stderr.listenerCount('data')).toBe(0);
  process.emit('close', 1);
  expect(process.listenerCount('error')).toBe(0);
  expect(process.listenerCount('exit')).toBe(0);
});

it('rejects synchronous spawn failure and permits another start', async () => {
  mocked.spawn.mockImplementationOnce(() => { throw new Error('fake spawn failure'); });
  const tunnel = new QuickTunnel();
  await expect(tunnel.start(1234)).rejects.toMatchObject({ code: 'TUNNEL_FAILED' });
  expect(tunnel.state).toBe('down');
  const next = child(); mocked.spawn.mockReturnValue(next);
  const started = tunnel.start(1234);
  next.stdout.emit('data', Buffer.from('https://next.trycloudflare.com'));
  expect(await started).toBe('https://next.trycloudflare.com');
  tunnel.stop();
});

it('reports a running process error once and stops its child', async () => {
  const process = child(); mocked.spawn.mockReturnValue(process);
  const tunnel = new QuickTunnel();
  tunnel.onDown = vi.fn();
  const started = tunnel.start(1234);
  process.stdout.emit('data', Buffer.from('https://running.trycloudflare.com'));
  await started;
  process.emit('error', new Error('fake process error'));
  process.emit('exit', 1);
  process.emit('close', 1);
  expect(tunnel.onDown).toHaveBeenCalledOnce();
  expect(process.kill).toHaveBeenCalledOnce();
  expect(tunnel.url).toBeNull();
  expect(tunnel.state).toBe('down');
});

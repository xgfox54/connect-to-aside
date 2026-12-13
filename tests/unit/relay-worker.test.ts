import { readFileSync } from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';

function worker() {
  const source = readFileSync(new URL('../../relay/worker.js', import.meta.url), 'utf8')
    .replace('import { DurableObject } from "cloudflare:workers";', 'class DurableObject {}')
    .replace('export class UpstreamStore', 'class UpstreamStore')
    .replace('export default', 'return');
  return new Function(source)() as { fetch(request: Request, env: unknown): Promise<Response> };
}
const env = (origin: string | null) => ({ UPSTREAM: { idFromName: () => 'main', get: () => ({ read: async () => origin }) } });
afterEach(() => vi.unstubAllGlobals());
it.each(['/mcp?x=1', '//attacker.invalid/x', '/%2f%2fattacker.invalid/x', '/\\attacker.invalid/x'])('preserves upstream origin for %s', async (path) => {
  const fetch = vi.fn(async () => new Response('ok'));
  vi.stubGlobal('fetch', fetch);
  const request = new Request('https://relay.invalid' + path, { method: 'POST', body: 'payload' });
  expect((await worker().fetch(request, env('https://bridge.trycloudflare.com'))).status).toBe(200);
  const target = fetch.mock.calls[0] as unknown as [URL, RequestInit];
  expect(target[0].origin).toBe('https://bridge.trycloudflare.com');
  expect(target[0].pathname).toBe(new URL(request.url).pathname);
  expect(target[0].search).toBe(new URL(request.url).search);
  expect(target[1]).toMatchObject({ method: 'POST', redirect: 'manual', body: request.body });
});
it('returns bridge_offline without fetching when upstream is absent', async () => {
  const fetch = vi.fn(); vi.stubGlobal('fetch', fetch);
  const response = await worker().fetch(new Request('https://relay.invalid/mcp'), env(null));
  expect(response.status).toBe(503);
  expect(await response.json()).toMatchObject({ error: 'bridge_offline' });
  expect(fetch).not.toHaveBeenCalled();
});

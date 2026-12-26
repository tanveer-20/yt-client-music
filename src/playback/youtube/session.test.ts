import { expect, it, vi } from 'vitest';
// Real youtubei.js session code + real session.ts; only network and the on-disk cache are faked.
const disk = vi.hoisted(() => new Map<string, ArrayBuffer>());
vi.mock('youtubei.js/web', async (orig) => {
  const real = await orig<typeof import('youtubei.js/web')>();
  class UniversalCache { cache_dir = ''; async get(k: string) { return disk.get(k); } async set(k: string, v: ArrayBuffer) { disk.set(k, v); } async remove(k: string) { disk.delete(k); } }
  return { ...real, UniversalCache, Innertube: { create: (o: object) => real.Innertube.create({ ...o, retrieve_player: false }) } };
});
it('the refused session is not used again after an app restart', async () => {
  let n = 0;
  vi.stubGlobal('fetch', async (u: URL | string) => {
    if (String(u).includes('sw.js_data')) {
      const d: unknown[] = []; d[0] = 'en'; d[1] = 'US'; d[13] = `visitor-${++n}`; d[16] = '2.0';
      return new Response(`)]}'\n${JSON.stringify([[null, null, [[d], 'key']]])}`);
    }
    return new Response('{}');
  });
  const id = async (p: Promise<{ session: { context: { client: { visitorData?: string } } } } | null>) => (await p)!.session.context.client.visitorData;
  const a = await import('./session');
  const first = await id(a.getInnertube());
  const fresh = await id(a.replaceInnertube(await a.getInnertube()));
  vi.resetModules(); // app restart
  const b = await import('./session');
  const restarted = await id(b.getInnertube());
  expect(fresh).not.toBe(first);
  expect(restarted).toBe(fresh);
}, 20_000);

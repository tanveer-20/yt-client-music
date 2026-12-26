import { beforeEach, expect, it, vi } from 'vitest';

// Real youtubei.js session code + real session.ts, on a phone whose native
// requests share one cookie jar (Capacitor's CookieHandler).
const phone = vi.hoisted(() => ({
  disk: new Map<string, ArrayBuffer>(),
  jar: null as string | null,
  visitors: 0,
  requests: [] as string[],
  lateCookie: null as string | null,
}));
vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => true },
  CapacitorCookies: {
    clearAllCookies: async () => {
      phone.jar = phone.lateCookie;
      phone.lateCookie = null;
    },
  },
}));
vi.mock('youtubei.js/web', async (orig) => {
  const real = await orig<typeof import('youtubei.js/web')>();
  class UniversalCache {
    cache_dir = '';
    async get(k: string) { return phone.disk.get(k); }
    async set(k: string, v: ArrayBuffer) { phone.disk.set(k, v); }
    async remove(k: string) { phone.disk.delete(k); }
  }
  return { ...real, UniversalCache };
});

/** A visitor id as YouTube encodes it: 2 bytes of header, 11 of id, then a timestamp. */
const visitorData = (id: string) => btoa(`\n\x0b${id}(${Math.random()}`);
const idOf = (yt: { session: { context: { client: { visitorData?: string } } } } | null) =>
  atob(yt!.session.context.client.visitorData!).slice(2, 13);

// Loading the real youtubei.js can take seconds on a busy machine.
vi.setConfig({ testTimeout: 20_000 });

beforeEach(() => {
  vi.resetModules();
  phone.disk.clear();
  Object.assign(phone, { jar: null, visitors: 0, requests: [], lateCookie: null });
  vi.stubGlobal('fetch', async (u: URL | string) => {
    const url = new URL(String(u));
    phone.requests.push(url.pathname);
    if (url.pathname !== '/sw.js_data') return new Response('{}');
    phone.jar ??= `visit${++phone.visitors}-abcd`;
    const d: unknown[] = [];
    d[0] = 'en'; d[1] = 'US'; d[13] = visitorData(phone.jar); d[16] = '2.0';
    return new Response(`)]}'\n${JSON.stringify([[null, null, [[d], 'key']]])}`);
  });
});

it('starts a session with one request, without YouTube\'s player script', async () => {
  const { getInnertube } = await import('./session');
  await getInnertube();
  expect(phone.requests).toEqual(['/sw.js_data']);
});

it('gets a new visitor although the phone keeps YouTube\'s cookies', async () => {
  const { getInnertube, replaceInnertube } = await import('./session');
  const refused = await getInnertube();
  expect(idOf(await replaceInnertube(refused))).not.toBe(idOf(refused));
});

it('asks again when a late answer put the refused visitor\'s cookie back', async () => {
  const { getInnertube, replaceInnertube } = await import('./session');
  const refused = await getInnertube();
  phone.lateCookie = idOf(refused);
  expect(idOf(await replaceInnertube(refused))).not.toBe(idOf(refused));
});

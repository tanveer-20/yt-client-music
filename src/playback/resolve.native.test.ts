import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Track } from '@/types';

// Real source.ts, resolver.ts, session.ts. Only YouTube itself is faked.
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => true, getPlatform: () => 'android' } }));
const yt = vi.hoisted(() => ({ n: 0, refused: new Set<string>(), hangFrom: 99, log: [] as string[] }));
vi.mock('youtubei.js/web', () => ({
  Platform: { shim: {} },
  UniversalCache: class { async remove() {} },
  Innertube: {
    create: async () => {
      const n = yt.n++;
      yt.log.push(`create#${n}`);
      if (n >= yt.hangFrom) await new Promise(() => {});
      return {
        session: { player: {} },
        getBasicInfo: async (id: string, { client }: { client: string }) => {
          yt.log.push(`${id}:${client}@session${n}`);
          if (yt.refused.has(`${n}:${client}`) || (client === 'VISIONOS' && yt.refused.has(id))) throw new Error('LOGIN_REQUIRED');
          return { streaming_data: { adaptive_formats: [{ itag: 251, has_audio: true, has_video: false, mime_type: 'audio/webm',
            decipher: async () => `https://rr1.googlevideo.com/videoplayback?id=${id}&c=${client}&s=${n}` }] } };
        },
      };
    },
  },
}));
const t = (id: string): Track => ({ id, title: id, artist: '', thumbnail: '', duration: 100 });
let server: () => Response;
beforeEach(() => {
  vi.resetModules();
  Object.assign(yt, { n: 0, hangFrom: 99, log: [] });
  yt.refused.clear();
  server = () => new Response('{"error":"bot"}', { status: 502 });
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.stubGlobal('fetch', vi.fn(async (u: string, init: { headers: Record<string, string> }) => {
    if (!String(u).includes('googlevideo.com')) return server();
    return new Response(null, { status: String(u).includes('c=VISIONOS') ? 206 : 403 });
  }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
const src = async () => { const s = await import('./source'); await s.probeDirectPlayback(); return s; };
const settle = (p: Promise<string>) => p.then((v) => v, (e: Error) => `REJECTED ${e.message}`);

it('control: one song, refused session', async () => {
  yt.refused.add('0:VISIONOS');
  const s = await src();
  expect(await settle(s.resolvePlaybackUrl(t('current')))).toContain('c=VISIONOS&s=1');
});
it('next song is prefetched first, as engine.load does', async () => {
  yt.refused.add('0:VISIONOS');
  const s = await src();
  s.prefetchDirectUrl('next');
  const r = await settle(s.resolvePlaybackUrl(t('current')));
  expect(r).toContain('c=VISIONOS&s=1');
});
it('one unplayable song must not take a working session away', async () => {
  yt.refused.add('blocked');
  yt.hangFrom = 1;
  const s = await src();
  expect(await settle(s.resolvePlaybackUrl(t('good1')))).toContain('c=VISIONOS&s=0');
  vi.useFakeTimers();
  s.prefetchDirectUrl('blocked');
  await vi.advanceTimersByTimeAsync(10);
  const p = settle(s.resolvePlaybackUrl(t('good2')));
  await vi.advanceTimersByTimeAsync(25_000);
  const r = await Promise.race([p, Promise.resolve().then(() => 'STILL PENDING')]);
  expect(r).toContain('c=VISIONOS&s=0');
});
it('server URL in the app that refuses the whole song', async () => {
  for (const n of [0, 1, 2, 3]) yt.refused.add(`${n}:VISIONOS`);
  server = () => new Response(JSON.stringify({ url: 'https://rr1.googlevideo.com/videoplayback?c=IOS&s=server' }), { status: 200 });
  const s = await src();
  const r = await settle(s.resolvePlaybackUrl(t('current')));
  expect(r).toMatch(/^REJECTED.*server: refused this device.*HTTP 403/);
});
it('a timeout says what the app was waiting for', async () => {
  yt.hangFrom = 0;
  vi.useFakeTimers();
  const s = await src();
  const p = settle(s.resolvePlaybackUrl(t('song')));
  await vi.advanceTimersByTimeAsync(25_000);
  expect(await p).toMatch(/timed out.*starting a YouTube session.*; server: /);
});
it('a timeout names the attempts that already failed', async () => {
  yt.refused.add('0:VISIONOS');
  yt.hangFrom = 1;
  vi.useFakeTimers();
  const s = await src();
  const p = settle(s.resolvePlaybackUrl(t('song')));
  await vi.advanceTimersByTimeAsync(25_000);
  expect(await p).toMatch(/VISIONOS: LOGIN_REQUIRED/);
});

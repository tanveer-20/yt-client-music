import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Track } from '@/types';
import { usePlayerStore } from '@/state/player';
import { useUIStore } from '@/state/ui';
import type { EmbedHandlers } from './embed';

const env = vi.hoisted(() => ({ native: true, n: 0, refused: new Set<string>(), log: [] as string[], capped: false }));
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => env.native, getPlatform: () => (env.native ? 'android' : 'web') } }));
vi.mock('@/data/music/api', () => ({ fetchSuggestions: async () => [] }));
vi.mock('@/bridge', () => ({ isExtensionMarked: () => true }));
vi.mock('youtubei.js/web', () => ({
  Platform: { shim: {} }, UniversalCache: class { async remove() {} },
  Innertube: { create: async () => { const n = env.n++; return { session: { player: {} },
    getBasicInfo: async (id: string, { client }: { client: string }) => {
      if (env.refused.has(`${n}:${client}`)) throw new Error('LOGIN_REQUIRED');
      return { streaming_data: { adaptive_formats: [{ itag: 251, has_audio: true, has_video: false, mime_type: 'audio/webm',
        decipher: async () => `https://rr1.googlevideo.com/videoplayback?id=${id}&c=${client}&s=${n}` }] } };
    } }; } },
}));
vi.mock('./embed', () => ({ YouTubeEmbed: class {
  constructor(private h: EmbedHandlers) {}
  async load(id: string) { env.log.push(`EMBED ${id}`); queueMicrotask(() => this.h.onStateChange(1)); }
  play() { env.log.push('embed.play'); } pause() {} seek() {} setVolume() {} setPlaybackRate() {} currentTime() { return 0; } duration() { return 100; } playerState() { return 1; } destroy() {}
} }));

type El = HTMLMediaElement & { _rej?: (e: Error) => void; _paused?: boolean };
const songOf = (el: El) => new URL(new URL(el.src).searchParams.get('u') ?? el.src).searchParams.get('id') + '/' + new URL(new URL(el.src).searchParams.get('u') ?? el.src).searchParams.get('c');
let play: (el: El) => Promise<void>;
let engine: { destroy(): void };
const t = (id: string): Track => ({ id, title: id, artist: '', thumbnail: '', duration: 100 });
const wait = (ms = 60) => new Promise((r) => setTimeout(r, ms));
const deck = () => document.getElementById('rem-deck-a') as El;
const st = () => usePlayerStore.getState();
const play_ = (...ids: string[]) => { const q = ids.map(t); st().playTrack(q[0], q); };

async function start() {
  vi.resetModules();
  // keep the same store instances the test holds
  vi.doMock('@/state/player', () => ({ usePlayerStore })); vi.doMock('@/state/ui', () => ({ useUIStore }));
  const { PlaybackEngine } = await import('./engine');
  const e = new PlaybackEngine(); e.init(); engine = e;
}
beforeEach(async () => {
  Object.assign(env, { native: true, n: 0, log: [], capped: false }); env.refused.clear();
  document.body.innerHTML = '';
  st().clearQueue();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(useUIStore.getState(), 'showNotice');
  vi.stubGlobal('fetch', vi.fn(async (u: string) => String(u).includes('googlevideo.com')
    ? new Response(null, { status: String(u).includes('c=VISIONOS') ? 206 : 403 }) : new Response('{}', { status: 502 })));
  // Chromium: load()/pause() abort a pending play().
  const abort = (el: El) => { el._rej?.(new DOMException('interrupted', 'AbortError')); el._rej = undefined; };
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(function (this: El) { abort(this); });
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(function (this: El) { this._paused = true; abort(this); });
  vi.spyOn(HTMLMediaElement.prototype, 'paused', 'get').mockImplementation(function (this: El) { return this._paused ?? true; });
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(function (this: El) { this._paused = false; env.log.push(`play ${songOf(this)}`); return play(this); });
  await start();
});
afterEach(() => { engine.destroy(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
const pendingPlay = (el: El) => new Promise<void>((_, rej) => { el._rej = rej; });
// Real Chrome fires `error` first, then rejects (chromium.mjs).
const fail = (el: El) => { const r = el._rej; el._rej = undefined; el.dispatchEvent(new Event('error')); r?.(new DOMException('no supported source', 'NotSupportedError')); };

it('single song with a refused session plays its stream', async () => {
  env.refused.add('0:VISIONOS'); play = async () => {};
  play_('current'); await wait();
  expect(env.log).toEqual(['play current/VISIONOS']);
});
it('song with a next song in the queue, refused session', async () => {
  env.refused.add('0:VISIONOS'); play = async () => {};
  play_('current', 'next'); await wait();
  expect(env.log).toEqual(['play current/VISIONOS']);
});
it('pause while the element is still loading, then that load fails', async () => {
  play = pendingPlay;
  play_('song', 'next'); await wait();
  st().pause(); await wait();
  play = async () => {};
  fail(deck()); await wait();
  expect(st().state).toBe('paused');
});
it('pause after the first retry; second failure must not start the embed', async () => {
  play = pendingPlay;
  play_('song', 'next'); await wait();
  fail(deck()); await wait();
  st().pause(); await wait();
  fail(deck()); await wait();
  expect(env.log).not.toContain('EMBED song'); expect(st().state).toBe('paused');
});
it('stream starts, then breaks partway every time', async () => {
  play = async (el) => { setTimeout(() => el.dispatchEvent(new Event('error')), 20); };
  play_('song', 'next'); await wait(1500);
  expect(env.log).toContain('EMBED song');
});
it('user pauses while loading: no failure notice', async () => {
  play = pendingPlay;
  play_('song'); await wait();
  st().pause(); await wait();
  const n = vi.mocked(useUIStore.getState().showNotice).mock.calls.map((c) => c[0]);
  expect(n).toEqual([]);
});
it('one failure left over from an earlier visit', async () => {
  play = pendingPlay;
  play_('song', 'other'); await wait();
  fail(deck()); await wait(3);
  play_('other'); await wait();
  env.log.length = 0;
  play_('song', 'other'); await wait();
  fail(deck()); await wait();
  expect(env.log).toEqual(['play song/VISIONOS', 'play song/VISIONOS']);
});
it('pause+play while loading, then the load fails twice', async () => {
  play = pendingPlay;
  play_('song', 'next'); await wait();
  st().pause(); await wait(); st().play(); await wait();
  fail(deck()); await wait(); fail(deck()); await wait();
  expect(env.log).toContain('EMBED song'); expect(st().state).toBe('playing');
});
it('pause+play while loading, then the load fails once', async () => {
  play = pendingPlay;
  play_('song', 'next'); await wait();
  st().pause(); await wait(); st().play(); await wait();
  play = async () => {};
  fail(deck()); await wait();
  expect(st().state).toBe('playing');
});

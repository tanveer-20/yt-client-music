import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import type { Track } from '@/types';
import { usePlayerStore } from '@/state/player';
import type { EmbedHandlers } from './embed';
import { PlaybackEngine } from './engine';

vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => true, getPlatform: () => 'android' },
}));
vi.mock('@/data/music/api', () => ({ fetchSuggestions: vi.fn(async () => []) }));

const calls = vi.hoisted(() => ({ embed: vi.fn(), resolve: vi.fn() }));
vi.mock('./source', () => ({
  cachedDirectUrl: () => null,
  directMode: () => 'extension',
  directUsesCors: () => false,
  invalidateDirectUrl: () => {},
  prefetchDirectUrl: () => {},
  probeDirectPlayback: async () => true,
  playableSrc: (url: string) => url,
  resolvePlaybackUrl: async (track: Track) => {
    calls.resolve(track.id);
    return `https://localhost/_rem_stream_?u=${track.id}`;
  },
}));
vi.mock('./embed', () => ({
  YouTubeEmbed: class {
    constructor(private handlers: EmbedHandlers) {}
    async load(id: string) {
      calls.embed(id);
      queueMicrotask(() => this.handlers.onStateChange(1));
    }
    play() {}
    pause() {}
    seek() {}
    setVolume() {}
    setPlaybackRate() {}
    currentTime() {
      return 0;
    }
    duration() {
      return 100;
    }
    playerState() {
      return 1;
    }
    destroy() {}
  },
}));

let engine: PlaybackEngine;
beforeAll(() => {
  // Like WebView with a refused stream: play() rejects and `error` fires.
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(function (this: HTMLMediaElement) {
    setTimeout(() => this.dispatchEvent(new Event('error')));
    return Promise.reject(new DOMException('no supported source was found', 'NotSupportedError'));
  });
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  engine = new PlaybackEngine();
  engine.init();
});
afterAll(() => {
  engine.destroy();
  vi.restoreAllMocks();
});

it('plays the song in the YouTube player when its stream will not load', async () => {
  const song: Track = { id: 'frosty', title: 'Frosty', artist: 'Clay Walker', thumbnail: '', duration: 100 };
  usePlayerStore.getState().playTrack(song, [song, { ...song, id: 'next' }]);
  await vi.waitFor(() => expect(calls.embed).toHaveBeenCalledWith('frosty'));
  await vi.waitFor(() => expect(usePlayerStore.getState().state).toBe('playing'));
  expect(calls.resolve.mock.calls.flat()).toEqual(['frosty', 'frosty']);
  expect(usePlayerStore.getState().currentTrack?.id).toBe('frosty');
});

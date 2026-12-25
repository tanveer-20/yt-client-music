import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Track } from '@/types';
import { initAndroidShell } from '@/native/android';
import { fetchSuggestions } from '@/data/music/api';
import { usePlayerStore } from '@/state/player';
import { useSettingsStore } from '@/state/settings';
import { useUIStore } from '@/state/ui';
import type { EmbedHandlers } from './embed';
import { PlaybackEngine } from './engine';

type Update = { title: string; playing: boolean; loading: boolean; position: number; duration: number };
type Action = { action: string; position?: number };

const phone = vi.hoisted(() => ({
  native: true,
  updates: [] as Update[],
  tap: (() => {}) as (action: Action) => void,
  /** Songs whose own stream can be had; the rest need the YouTube player. */
  streams: new Set<string>(),
  resolving: null as Promise<void> | null,
  prefetched: false,
}));
const embed = vi.hoisted(() => ({
  handlers: null as unknown as EmbedHandlers,
  starts: true,
  error: 0,
  broken: false,
  time: 0,
  state: -1,
  load: vi.fn(),
  play: vi.fn(),
  pause: vi.fn(),
  seek: vi.fn(),
}));

vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => phone.native, getPlatform: () => (phone.native ? 'android' : 'web') },
  registerPlugin: () => ({
    update: async (update: Update) => void phone.updates.push(update),
    clear: async () => {},
    addListener: async (_: string, handler: (action: Action) => void) => (phone.tap = handler),
  }),
}));
vi.mock('@capacitor/app', () => ({ App: { addListener: async () => {} } }));
vi.mock('@/routes', () => ({ router: {} }));
vi.mock('@/data/music/api', () => ({ fetchSuggestions: vi.fn() }));
vi.mock('./source', () => ({
  cachedDirectUrl: (id: string) => (phone.prefetched ? `https://localhost/_rem_stream_?u=${id}` : null),
  directMode: () => 'extension',
  directUsesCors: () => false,
  invalidateDirectUrl: () => {},
  prefetchDirectUrl: () => {},
  probeDirectPlayback: async () => true,
  playableSrc: (url: string) => url,
  resolvePlaybackUrl: async ({ id }: Track) => {
    await phone.resolving;
    if (!phone.streams.has(id)) throw new Error('VISIONOS: LOGIN_REQUIRED');
    return `https://localhost/_rem_stream_?u=${id}`;
  },
}));
vi.mock('./embed', () => ({
  YouTubeEmbed: class {
    constructor(handlers: EmbedHandlers) {
      embed.handlers = handlers;
    }
    async load(id: string) {
      embed.load(id);
      if (embed.broken) throw new Error('YouTube IFrame API failed to load');
      embed.time = 0;
      embed.state = -1;
      queueMicrotask(() => (embed.error ? embed.handlers.onError(embed.error) : embed.starts && emit(1)));
    }
    play() {
      embed.play();
    }
    pause() {
      embed.pause();
    }
    seek(seconds: number) {
      embed.seek(seconds);
    }
    setVolume() {}
    setPlaybackRate() {}
    currentTime() {
      return embed.time;
    }
    duration() {
      return 100;
    }
    playerState() {
      return embed.state;
    }
    destroy() {}
  },
}));

function emit(state: -1 | 0 | 1 | 2 | 3) {
  embed.state = state;
  embed.handlers.onStateChange(state);
}

const song = (id: string): Track => ({ id, title: `Song ${id}`, artist: '', thumbnail: '', duration: 100 });
const player = () => usePlayerStore.getState();
const settle = () => vi.advanceTimersByTimeAsync(0);
const notices = () => vi.mocked(useUIStore.getState().showNotice).mock.calls.map(([text]) => text);
const native = () => phone.updates[phone.updates.length - 1];
const deck = () => document.getElementById('rem-deck-a') as HTMLAudioElement;
/** True while the native side keeps the page visible. */
const kept = (update: Update) => update.playing || update.loading;

function setHidden(hidden: boolean) {
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(hidden);
  document.dispatchEvent(new Event('visibilitychange'));
}

async function play(...ids: string[]) {
  player().playQueue(ids.map(song));
  await settle();
}

/** The song reaches its end, the way its own player reports that. */
async function finishSong() {
  if (phone.streams.has(player().currentTrack!.id)) deck().dispatchEvent(new Event('ended'));
  else {
    embed.time = 99.8;
    emit(2);
    emit(0);
  }
  await settle();
}

let engine: PlaybackEngine;
let shell = false;
beforeEach(() => {
  vi.useFakeTimers();
  // With the screen off nothing is drawn, so animation frames stop.
  vi.stubGlobal('requestAnimationFrame', () => 0);
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}')));
  Object.assign(embed, { starts: true, error: 0, broken: false, time: 0, state: -1 });
  Object.assign(phone, { native: true, resolving: null, prefetched: false });
  phone.streams.clear();
  document.body.innerHTML = '';
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(useUIStore.getState(), 'showNotice');
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(async function (this: HTMLMediaElement) {
    this.dispatchEvent(new Event('playing'));
  });
  vi.mocked(fetchSuggestions).mockResolvedValue([]);
  useSettingsStore.setState({ autoplaySimilar: true, crossfadeSec: 0 });
  player().clearQueue();
  usePlayerStore.setState({ repeat: 'off', shuffle: false });
  engine = new PlaybackEngine();
  engine.init();
  // The shell binds once per app, after the engine, as in main.tsx.
  if (!shell) initAndroidShell();
  shell = true;
  phone.updates.length = 0;
});
afterEach(() => {
  engine.destroy();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('in the background', () => {
  it.each([
    ['stream', 'stream'],
    ['stream', 'embed'],
    ['embed', 'embed'],
    ['embed', 'stream'],
  ])('goes from %s to %s without the page being let go', async (from, to) => {
    if (from === 'stream') phone.streams.add('a');
    if (to === 'stream') phone.streams.add('b');
    await play('a', 'b');
    expect(native()).toMatchObject({ title: 'Song a', playing: true });

    await finishSong();

    expect(native()).toMatchObject({ title: 'Song b', playing: true });
    expect(phone.updates.filter((update) => !kept(update))).toEqual([]);
    expect(notices()).toEqual([]);
  });

  it('crossfades from stream to stream', async () => {
    phone.streams.add('a').add('b');
    phone.prefetched = true;
    useSettingsStore.setState({ crossfadeSec: 4 });
    vi.spyOn(deck(), 'duration', 'get').mockReturnValue(100);
    await play('a', 'b');
    deck().currentTime = 97;
    await vi.advanceTimersByTimeAsync(2_000);
    await finishSong();
    expect(native()).toMatchObject({ title: 'Song b', playing: true });
    expect(phone.updates.filter((update) => !kept(update))).toEqual([]);
    expect((document.getElementById('rem-deck-b') as HTMLAudioElement).volume).toBeCloseTo(player().volume);
  });

  it.each(['stream', 'embed'])('keeps the page while similar songs load after the last %s', async (from) => {
    if (from === 'stream') phone.streams.add('a');
    let answer = (_: Track[]) => {};
    vi.mocked(fetchSuggestions).mockReturnValue(new Promise((resolve) => (answer = resolve)));
    await play('a');
    await finishSong();
    await vi.advanceTimersByTimeAsync(20_000);
    answer([song('b')]);
    await settle();

    expect(native()).toMatchObject({ title: 'Song b', playing: true });
    expect(phone.updates.filter((update) => !kept(update))).toEqual([]);
  });

  it('takes a pause that came with hiding the page as a wait, and plays on when it shows', async () => {
    await play('a');
    embed.time = 40;
    setHidden(true);
    emit(2);
    expect(native()).toMatchObject({ playing: false, loading: true });
    expect(embed.pause).not.toHaveBeenCalled();

    embed.play.mockClear();
    setHidden(false);
    expect(embed.play).toHaveBeenCalled();
    emit(1);
    expect(native()).toMatchObject({ playing: true });
  });

  it('plays on when the hidden pause is reported just after the page is back', async () => {
    await play('a');
    setHidden(true);
    setHidden(false);
    embed.play.mockClear();
    emit(2);
    expect(embed.play).toHaveBeenCalled();
    expect(player().state).toBe('loading');
  });

  it('gives up that wait quietly after 15 seconds, and Play goes on from there', async () => {
    await play('a');
    setHidden(true);
    emit(2);
    await vi.advanceTimersByTimeAsync(17_000);
    expect(player().state).toBe('paused');
    expect(notices()).toEqual([]);
    phone.tap({ action: 'play' });
    await settle();
    expect(embed.play).toHaveBeenCalled();
    expect(embed.load).toHaveBeenCalledTimes(1);
  });

  it('takes any other pause of the YouTube player as a real one', async () => {
    await play('a');
    embed.time = 40;
    emit(2);
    expect(native()).toMatchObject({ playing: false, loading: false });
  });

  it('still reports the position and honours the sleep timer', async () => {
    await play('a');
    embed.time = 42;
    player().setSleepTimer(1);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(native()).toMatchObject({ position: 42, duration: 100 });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(player().state).toBe('paused');
  });
});

describe('the notification while the YouTube player plays', () => {
  it('pauses, plays, seeks and skips', async () => {
    await play('a', 'b');
    embed.time = 40;
    await vi.advanceTimersByTimeAsync(1_000);
    phone.tap({ action: 'seekforward' });
    expect(embed.seek).toHaveBeenLastCalledWith(50);
    phone.tap({ action: 'seekto', position: 70 });
    expect(embed.seek).toHaveBeenLastCalledWith(70);

    phone.tap({ action: 'pause' });
    expect(embed.pause).toHaveBeenCalled();
    expect(player().state).toBe('paused');
    embed.play.mockClear();
    phone.tap({ action: 'play' });
    expect(embed.play).toHaveBeenCalled();

    phone.tap({ action: 'next' });
    await settle();
    expect(embed.load).toHaveBeenLastCalledWith('b');
    phone.tap({ action: 'previous' });
    await settle();
    expect(embed.load).toHaveBeenLastCalledWith('a');
    expect(player().state).toBe('playing');
  });

  it('stays paused when the player starts just after the pause', async () => {
    embed.starts = false;
    await play('a');
    phone.tap({ action: 'pause' });
    embed.play.mockClear();
    emit(1);
    expect(player().state).toBe('paused');
    expect(embed.play).not.toHaveBeenCalled();
  });

  it('stays paused when the stream turns out to be missing after the pause', async () => {
    let fail = () => {};
    phone.resolving = new Promise((resolve) => (fail = resolve));
    await play('a');
    phone.tap({ action: 'pause' });
    fail();
    await settle();
    expect(player().state).toBe('paused');
    expect(embed.load).not.toHaveBeenCalled();

    phone.tap({ action: 'play' });
    await settle();
    expect(embed.load).toHaveBeenCalledWith('a');
    expect(player().state).toBe('playing');
  });

  it('does not start the next song when a paused one turns out to be blocked', async () => {
    embed.starts = false;
    await play('a', 'b');
    phone.tap({ action: 'pause' });
    embed.handlers.onError(150);
    await settle();
    expect(player()).toMatchObject({ state: 'paused', currentTrack: { id: 'a' } });
    expect(notices()).toEqual([]);
  });
});

describe('a song that cannot play', () => {
  it.each([2, 5, 100, 101, 150, 153])('says so once, plainly, for YouTube error %i', async (code) => {
    embed.error = code;
    await play('a');
    expect(player().state).toBe('paused');
    expect(notices()).toHaveLength(1);
    expect(notices()[0]).toContain('Song a');
    expect(notices()[0]).not.toMatch(/extension|browser|skipped/i);
    expect(vi.mocked(useUIStore.getState().showNotice).mock.calls[0][1]).toBeUndefined();
  });

  it('says so when the YouTube player cannot load, or never starts', async () => {
    embed.broken = true;
    await play('a');
    expect(notices()).toEqual(["Song a couldn't play. Check your connection, then press play."]);

    embed.broken = false;
    embed.starts = false;
    await play('b');
    await vi.advanceTimersByTimeAsync(17_000);
    expect(player().state).toBe('paused');
    expect(notices().slice(1)).toEqual(["Song b couldn't play. Check your connection, then press play."]);
  });

  it('says so plainly when the stream player refuses to start', async () => {
    phone.streams.add('a');
    vi.mocked(HTMLMediaElement.prototype.play).mockRejectedValue(new DOMException('play() failed', 'NotAllowedError'));
    await play('a');
    expect(player().state).toBe('paused');
    expect(notices()).toEqual(["Song a couldn't play. Check your connection, then press play."]);
  });

  it('is skipped each time when other songs played in between', async () => {
    phone.streams.add('b').add('d');
    await play('a', 'b', 'c', 'd');
    embed.error = 150;
    player().playAt(0);
    await settle();
    expect(player()).toMatchObject({ state: 'playing', currentTrack: { id: 'b' } });
    await finishSong();
    expect(player()).toMatchObject({ state: 'playing', currentTrack: { id: 'd' } });
    expect(notices().every((text) => /skipped/.test(text) && !/extension/i.test(text))).toBe(true);
  });
});

it('leaves the website as it was', async () => {
  phone.native = false;
  embed.error = 150;
  await play('a');
  expect(notices()[0]).toContain('The Rem extension can play it.');

  embed.error = 0;
  await play('a');
  setHidden(true);
  embed.time = 99.8;
  emit(2);
  expect(player().state).toBe('paused');
});

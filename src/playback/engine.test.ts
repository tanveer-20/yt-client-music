import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Track } from '@/types';
import { usePlayerStore } from '@/state/player';
import { useSettingsStore } from '@/state/settings';
import { useUIStore } from '@/state/ui';
import { fetchSuggestions } from '@/data/music/api';
import type { EmbedHandlers } from './embed';
import { PlaybackEngine } from './engine';

const embed = vi.hoisted(() => ({
  handlers: null as unknown as EmbedHandlers,
  blocked: false,
  load: vi.fn(),
  play: vi.fn(),
}));

vi.mock('@/data/music/api', () => ({ fetchSuggestions: vi.fn() }));

// No extension and no direct URL, so every song goes through the YouTube player.
vi.mock('./source', () => ({
  cachedDirectUrl: () => null,
  directMode: () => 'server',
  directUsesCors: () => false,
  invalidateDirectUrl: () => {},
  prefetchDirectUrl: () => {},
  probeDirectPlayback: async () => true,
  resolvePlaybackUrl: async () => Promise.reject(new Error('unavailable')),
}));

vi.mock('./embed', () => ({
  YouTubeEmbed: class {
    constructor(handlers: EmbedHandlers) {
      embed.handlers = handlers;
    }
    async load(id: string) {
      embed.load(id);
      queueMicrotask(() => (embed.blocked ? embed.handlers.onError(150) : embed.handlers.onStateChange(1)));
    }
    play() {
      embed.play();
    }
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
      return null;
    }
    destroy() {}
  },
}));

const song = (n: number): Track => ({ id: `song-${n}`, title: `Song ${n}`, artist: 'Artist', thumbnail: '', duration: 100 });
const player = () => usePlayerStore.getState();
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const engine = new PlaybackEngine();

beforeAll(() => engine.init());
afterAll(() => engine.destroy());

beforeEach(async () => {
  player().clearQueue();
  usePlayerStore.setState({ repeat: 'off', shuffle: false });
  useSettingsStore.setState({ autoplaySimilar: true, crossfadeSec: 0 });
  embed.blocked = false;
  await settle();
});

describe('a blocked video', () => {
  it('is loaded again on Play, and shows the error again or plays', async () => {
    embed.blocked = true;
    player().playQueue([song(1)]);
    await settle();
    expect(player().state).toBe('paused');

    useUIStore.getState().dismissNotice();
    player().play();
    await settle();
    expect(player().state).toBe('paused');
    expect(useUIStore.getState().notice?.text).toContain('Song 1');

    embed.blocked = false;
    player().play();
    await settle();
    expect(player().state).toBe('playing');
    expect(embed.load).toHaveBeenCalledTimes(3);
  });

  it('does not make an ordinary resume load the song again', async () => {
    player().playQueue([song(1)]);
    await settle();
    player().pause();
    player().play();

    expect(embed.load).toHaveBeenCalledTimes(1);
    expect(player().state).toBe('playing');
  });
});

describe('autoplay while similar songs load', () => {
  let answer: (songs: Track[]) => void;

  /** Play songs 1 to 3 from the last one and let it end. */
  async function finishQueue() {
    vi.mocked(fetchSuggestions).mockReturnValue(new Promise((resolve) => (answer = resolve)));
    player().playQueue([song(1), song(2), song(3)], 2);
    await settle();
    embed.handlers.onStateChange(0);
    expect(fetchSuggestions).toHaveBeenCalledTimes(1);
  }

  async function arrive() {
    answer([song(8), song(9)]);
    await settle();
  }

  it('continues with the similar songs when nothing else happened', async () => {
    await finishQueue();
    await arrive();

    expect(player().currentTrack?.id).toBe('song-8');
    expect(player().queue).toHaveLength(5);
    expect(player().state).toBe('playing');
  });

  it.each<[string, () => void, string | undefined, string]>([
    ['pausing', () => player().pause(), 'song-3', 'paused'],
    ['pausing and playing again', () => (player().pause(), player().play()), 'song-3', 'playing'],
    ['picking another song', () => player().playAt(0), 'song-1', 'playing'],
    ['seeking back', () => player().seek(10), 'song-3', 'playing'],
    ['queueing a song', () => player().enqueue(song(4)), 'song-4', 'playing'],
    ['clearing the queue', () => player().clearQueue(), undefined, 'idle'],
  ])('drops the late result after %s', async (_, act, current, state) => {
    await finishQueue();
    act();
    await arrive();

    expect(player().currentTrack?.id).toBe(current);
    expect(player().state).toBe(state);
    expect(player().queue.some((t) => t.id === 'song-8')).toBe(false);
  });
});

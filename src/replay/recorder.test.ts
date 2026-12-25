import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { PlayRecord, ReplayDay } from './types';
import type { Track } from '@/types';

/** Just enough of IndexedDB for the recorder: three stores of cloned rows. */
const rows = vi.hoisted(() => ({ plays: new Map(), counters: new Map(), days: new Map() }) as Record<string, Map<unknown, unknown>>);
vi.mock('idb', () => {
  const store = (name: string) => ({
    get: async (key: unknown) => structuredClone(rows[name].get(key)),
    getAll: async () => structuredClone([...rows[name].values()]),
    getAllKeys: async () => [...rows[name].keys()],
    put: async (row: unknown, key: unknown = rows[name].size + 1) => (rows[name].set(key, structuredClone(row)), key),
    clear: async () => rows[name].clear(),
  });
  return {
    openDB: async () => ({
      getAll: (name: string) => store(name).getAll(),
      transaction: () => ({ objectStore: store, done: Promise.resolve() }),
    }),
  };
});

const song = (id: string, duration = 200): Track => ({ id, title: id, artist: 'Artist', album: 'Album', thumbnail: '', duration });
const plays = () => [...rows.plays.values()].map((p) => [(p as PlayRecord).trackId, Math.round((p as PlayRecord).playedSeconds)]);
const day = () => [...rows.days.values()][0] as ReplayDay;

/** A visit: a fresh copy of the app, as after opening the page. */
async function visit() {
  vi.resetModules();
  const { usePlayerStore } = await import('@/state/player');
  const { startReplayRecorder } = await import('./useReplayRecorder');
  const recorder = await import('./recorder');
  const stop = startReplayRecorder();
  const player = () => usePlayerStore.getState();
  return {
    player,
    recorder,
    stop,
    start: (tracks: Track[]) => (player().playQueue(tracks), player().setState('playing')),
    play: async (seconds: number) => {
      for (let t = 0; t < seconds; t += 0.25) {
        await vi.advanceTimersByTimeAsync(250);
        player().setProgress(player().progress + 0.25);
      }
    },
  };
}

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-20T12:00:00') });
  Object.values(rows).forEach((store) => store.clear());
  localStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
});

it('stores one play per listen, with all of its time', async () => {
  const app = await visit();
  app.start([song('a', 45), song('b')]);
  await app.play(45);
  app.player().next(true);
  app.player().setState('playing');
  await app.play(20); // skipped before it counts
  app.player().seek(100);
  await app.play(40);
  app.player().pause();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(plays()).toEqual([['a', 45], ['b', 60]]);
  expect([day().plays, Math.round(day().seconds)]).toEqual([2, 105]);
  expect(day().date).toBe('2026-12-20');
  app.stop();
});

it('keeps the end of a listen when the page closes, once', async () => {
  const app = await visit();
  app.start([song('a')]);
  await app.play(47);
  window.dispatchEvent(new Event('pagehide'));
  app.stop = () => {};
  rows.plays.set(1, { ...(rows.plays.get(1) as PlayRecord), playedSeconds: 40 });
  rows.days.set('2026-12-20', { ...day(), seconds: 40 });

  for (let i = 0; i < 2; i++) {
    const next = await visit();
    expect((await next.recorder.getReplaySummary('all')).seconds).toBeCloseTo(47, 0);
    expect(plays()).toEqual([['a', 47]]);
    expect(day().plays).toBe(1);
  }
});

it('starts from nothing after Clear, even in the middle of a song', async () => {
  const app = await visit();
  app.start([song('a')]);
  await app.play(60);
  await app.recorder.clearReplay();
  await app.play(35);
  app.player().pause();
  await vi.advanceTimersByTimeAsync(0);
  expect(plays()).toEqual([['a', 35]]);
  expect([day().plays, Math.round(day().seconds)]).toEqual([1, 35]);
  app.stop();
});

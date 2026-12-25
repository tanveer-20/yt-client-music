import { key, newCounter, newDay, readDays, readPlays, readCounters, replayDb, withBuckets, clearAll } from './db';
import { addToDay, dayOf, localDate, playId } from './days';
import { ListenTracker, type Listen, type PlayerReading } from './listen';
import { mergeReplay, parseBackup } from './merge';
import type { PlayRecord, ReplayBackup, ReplayDay, ReplayRange, ReplaySummary, ReplayTopItem } from './types';

const COUNT_THRESHOLD_SECONDS = 30;
const SAVE_EVERY_SECONDS = 10;
const UNSAVED_KEY = 'rem-replay-unsaved';

const tracker = new ListenTracker(saveListen);
/** What was last sent to the database for each listen, and its key there. */
const saved = new WeakMap<Listen, { seconds: number; key?: number }>();
/** Writes run one after another, so a listen has its key before its next save. */
let saving: Promise<void> = saveLeftovers();

// ── Recording ──────────────────────────────────────────────

/** Take in what the player says now. Saves every few seconds and on a pause. */
export function recordReading(reading: PlayerReading): void {
  tracker.read(reading);
  const { listen } = tracker;
  if (!listen) return;
  const unsaved = listen.seconds - (saved.get(listen)?.seconds ?? 0);
  if (unsaved >= SAVE_EVERY_SECONDS || (!reading.playing && unsaved > 0.05)) saveListen(listen);
}

/** Save the listen in progress up to this moment, even if nothing was reported. */
export function saveProgress(at: number): void {
  tracker.settle(at);
  if (tracker.listen) saveListen(tracker.listen);
}

/**
 * The page is going away and a database write may not finish, so leave the
 * listen where the next visit picks it up. It holds the listen's total, not
 * what is missing, so nothing is counted twice if the write did finish.
 */
export function leaveProgress(at: number): void {
  tracker.settle(at);
  const play = tracker.listen && toPlay(tracker.listen);
  if (!play) return;
  try {
    localStorage.setItem(UNSAVED_KEY, JSON.stringify([...readLeftovers(), play]));
  } catch {
    /* storage unavailable */
  }
}

function readLeftovers(): PlayRecord[] {
  try {
    return parseBackup({ format: 'rem-replay', plays: JSON.parse(localStorage.getItem(UNSAVED_KEY) || '[]') }).plays;
  } catch {
    return [];
  }
}

async function saveLeftovers(): Promise<void> {
  const plays = readLeftovers();
  if (!plays.length) return;
  try {
    for (const play of plays) await writePlay(play);
    localStorage.removeItem(UNSAVED_KEY);
  } catch {
    /* Kept for the next visit. */
  }
}

/** The listen as a stored play, once enough was heard for it to count. */
function toPlay({ track, duration, startedAt, seconds, completed }: Listen): PlayRecord | null {
  const length = track.duration || duration || 0;
  const threshold = length > 0 ? Math.min(COUNT_THRESHOLD_SECONDS, length * 0.5) : COUNT_THRESHOLD_SECONDS;
  if (seconds < threshold) return null;
  return {
    trackId: track.id,
    title: track.title,
    artist: track.artist,
    album: track.album,
    artwork: track.thumbnail,
    duration: length,
    playedSeconds: seconds,
    startedAt,
    completed,
    counted: true,
    day: localDate(startedAt),
  };
}

function saveListen(listen: Listen): void {
  const play = toPlay(listen);
  if (!play) return;
  const state = saved.get(listen) ?? { seconds: 0 };
  if (state.seconds === listen.seconds) return;
  state.seconds = listen.seconds;
  saved.set(listen, state);
  saving = saving
    .then(async () => {
      state.key = await writePlay(play, state.key);
    })
    // Each save writes the listen's total, so the next one makes up for this.
    .catch(() => {});
}

/**
 * Store a play, or bring a stored one up to date, and move the day and all-time
 * totals by the difference. Without a key the play is looked up by its start.
 */
async function writePlay(play: PlayRecord, playKey?: number): Promise<number> {
  const db = await replayDb();
  const tx = db.transaction(['plays', 'counters', 'days'], 'readwrite');
  const plays = tx.objectStore('plays');
  const days = tx.objectStore('days');
  const counters = tx.objectStore('counters');

  let known: PlayRecord | undefined;
  if (playKey !== undefined) {
    known = await plays.get(playKey);
  } else {
    const [all, keys] = await Promise.all([plays.getAll(), plays.getAllKeys()]);
    const index = all.findIndex((other) => playId(other) === playId(play));
    if (index >= 0) [known, playKey] = [all[index], keys[index]];
    // A longer copy means this one was left behind before the last save.
    if (known && known.playedSeconds >= play.playedSeconds) return keys[index];
  }

  const plus = known ? 0 : 1;
  const seconds = play.playedSeconds - (known?.playedSeconds ?? 0);
  const savedKey = await plays.put(play, playKey);

  const date = dayOf(play);
  const day = withBuckets((await days.get(date)) ?? newDay(date));
  addToDay(day, play, plus, seconds);
  await days.put(day, date);

  for (const [kind, id, artist, duration] of [
    ['track', play.trackId, play.artist, play.duration],
    ['artist', play.artist, undefined, undefined],
    ['album', play.album, play.artist, undefined],
  ] as const) {
    const name = kind === 'track' ? play.title : id;
    if (!id || !name) continue;
    const counter =
      (await counters.get(key(kind, id))) ?? newCounter(kind, id, name, artist, play.artwork, duration);
    counter.plays += plus;
    counter.seconds += seconds;
    counter.lastPlayedAt = Math.max(counter.lastPlayedAt, play.startedAt + play.playedSeconds * 1000);
    if (play.artwork) counter.artwork = play.artwork;
    if (artist && kind === 'album') counter.artist = artist;
    await counters.put(counter, counter.key);
  }
  await tx.done;
  return savedKey;
}

// ── Reading ────────────────────────────────────────────────

function rangeStart(range: ReplayRange, now = Date.now()): number | null {
  const date = new Date(now);
  if (range === 'week') return date.getTime() - 7 * 86_400_000;
  if (range === 'month') return date.getTime() - 30 * 86_400_000;
  if (range === 'year') return date.getTime() - 365 * 86_400_000;
  return null;
}

function topItems(
  entries: ReplayDay[],
  bucket: 'tracks' | 'artists' | 'albums',
  kind: 'track' | 'artist' | 'album',
  limit = 10
): ReplayTopItem[] {
  const map = new Map<string, ReplayTopItem>();
  for (const day of entries) {
    for (const [id, entry] of Object.entries(day[bucket])) {
      const current = map.get(id) || {
        id,
        kind,
        name: entry.title,
        artist: entry.artist,
        artwork: entry.artwork,
        duration: entry.duration,
        plays: 0,
        seconds: 0,
      };
      current.plays += entry.plays;
      current.seconds += entry.seconds;
      map.set(id, current);
    }
  }
  return [...map.values()].sort((a, b) => b.plays - a.plays || b.seconds - a.seconds).slice(0, limit);
}

export async function getReplaySummary(range: ReplayRange): Promise<ReplaySummary> {
  await saving;
  const [days, counters] = await Promise.all([readDays(), readCounters()]);
  const from = rangeStart(range);
  const now = Date.now();
  const scoped = from === null ? days : days.filter((day) => new Date(`${day.date}T00:00:00`).getTime() >= from);

  const activity = scoped
    .map((day) => ({ date: day.date, plays: day.plays, seconds: day.seconds }))
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(range === 'week' || range === 'month' ? -30 : -365);

  const plays = scoped.reduce((sum, day) => sum + day.plays, 0);
  const seconds = scoped.reduce((sum, day) => sum + day.seconds, 0);
  const trackKeys = scoped.flatMap((day) => Object.keys(day.tracks));
  const artistKeys = scoped.flatMap((day) => Object.keys(day.artists));
  const albumKeys = scoped.flatMap((day) => Object.keys(day.albums));

  return {
    range,
    from,
    to: now,
    plays,
    seconds,
    completed: counters.filter((counter) => counter.kind === 'track').reduce((sum, counter) => sum + counter.plays, 0),
    uniqueTracks: new Set(trackKeys).size,
    uniqueArtists: new Set(artistKeys).size,
    uniqueAlbums: new Set(albumKeys).size,
    activeDays: scoped.filter((day) => day.plays > 0).length,
    topTracks: topItems(scoped, 'tracks', 'track'),
    topArtists: topItems(scoped, 'artists', 'artist'),
    topAlbums: topItems(scoped, 'albums', 'album'),
    activity,
  };
}

export async function getRecentPlays(limit = 50): Promise<PlayRecord[]> {
  await saving;
  return readPlays(limit);
}

export async function exportBackup(): Promise<ReplayBackup> {
  await saving;
  const [plays, counters, days] = await Promise.all([readPlays(), readCounters(), readDays()]);
  return { format: 'rem-replay', version: 1, exportedAt: new Date().toISOString(), plays, counters, days };
}

/** Add a backup to this device's history. Changes nothing unless all of it is usable. */
export async function importBackup(input: unknown): Promise<{ plays: number; counters: number; days: number }> {
  const backup = parseBackup(input);
  await saving;
  const db = await replayDb();
  const tx = db.transaction(['plays', 'counters', 'days'], 'readwrite');
  const plays = tx.objectStore('plays');
  const [stored, keys, counters, days] = await Promise.all([
    plays.getAll(),
    plays.getAllKeys(),
    tx.objectStore('counters').getAll(),
    tx.objectStore('days').getAll(),
  ]);

  const merged = mergeReplay({ plays: stored, counters, days: days.map(withBuckets) }, backup);
  const unchanged = new Set(stored);
  const keyOf = new Map(stored.map((play, index) => [playId(play), keys[index]]));
  await Promise.all([
    ...merged.plays.filter((play) => !unchanged.has(play)).map((play) => plays.put(play, keyOf.get(playId(play)))),
    ...merged.counters.map((counter) => tx.objectStore('counters').put(counter, counter.key)),
    ...merged.days.map((day) => tx.objectStore('days').put(day, day.date)),
    tx.done,
  ]);

  return { plays: backup.plays.length, counters: backup.counters.length, days: backup.days.length };
}

export async function clearReplay(): Promise<void> {
  tracker.reset();
  await saving;
  try {
    localStorage.removeItem(UNSAVED_KEY);
  } catch {
    /* storage unavailable */
  }
  await clearAll();
}

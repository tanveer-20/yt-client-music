import { key, newDay } from './db';
import { addToDay, dayOf, localDate, playId, uniquePlays } from './days';
import type { PlayRecord, ReplayCounter, ReplayDay } from './types';

export interface ReplayData {
  plays: PlayRecord[];
  counters: ReplayCounter[];
  days: ReplayDay[];
}

const NOT_A_BACKUP = 'That file is not a valid Rem replay backup.';
const DAMAGED = 'This Rem replay backup is damaged, so nothing was imported.';
const TOO_NEW = 'This backup was made by a newer version of Rem. Update Rem, then import it again.';

const BUCKETS = [
  ['tracks', 'track'],
  ['artists', 'artist'],
  ['albums', 'album'],
] as const;

// ── Reading a backup file ──────────────────────────────────

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isAmount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0;
const isId = (value: unknown): value is string => typeof value === 'string' && value !== '';
const isDate = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{4}-\d\d-\d\d$/.test(value) && !Number.isNaN(Date.parse(value));
// Songs without an artist, album, cover or length are saved without them.
const isText = (value: unknown) => value === undefined || value === null || typeof value === 'string';
const isLength = (value: unknown) => value === undefined || value === null || isAmount(value);

function isPlay(value: unknown): boolean {
  return (
    isObject(value) &&
    isId(value.trackId) &&
    isAmount(value.playedSeconds) &&
    isAmount(value.startedAt) &&
    !Number.isNaN(new Date(value.startedAt).getTime()) &&
    [value.title, value.artist, value.album, value.artwork].every(isText) &&
    isLength(value.duration) &&
    (value.day === undefined || isDate(value.day))
  );
}

function isTally(value: unknown): value is Record<string, unknown> {
  return (
    isObject(value) &&
    isAmount(value.plays) &&
    isAmount(value.seconds) &&
    [value.artist, value.artwork].every(isText) &&
    isLength(value.duration)
  );
}

function isDay(value: unknown): boolean {
  return (
    isObject(value) &&
    isDate(value.date) &&
    isAmount(value.plays) &&
    isAmount(value.seconds) &&
    BUCKETS.every(([bucket]) => {
      const entries = value[bucket];
      return isObject(entries) && Object.values(entries).every((entry) => isTally(entry) && isText(entry.title));
    })
  );
}

function isCounter(value: unknown): boolean {
  return (
    isTally(value) &&
    BUCKETS.some(([, kind]) => kind === value.kind) &&
    isId(value.id) &&
    value.key === `${value.kind}:${value.id}` &&
    isText(value.name) &&
    isAmount(value.lastPlayedAt)
  );
}

/** Check a backup file before any of it is used. Throws a message for the listener. */
export function parseBackup(input: unknown): ReplayData {
  if (!isObject(input) || input.format !== 'rem-replay') throw new Error(NOT_A_BACKUP);
  if (typeof input.version === 'number' && input.version > 1) throw new Error(TOO_NEW);
  const { plays, counters = [], days = [] } = input;
  if (
    !Array.isArray(plays) ||
    !Array.isArray(counters) ||
    !Array.isArray(days) ||
    !plays.every(isPlay) ||
    !counters.every(isCounter) ||
    !days.every(isDay)
  ) {
    throw new Error(DAMAGED);
  }
  return { plays, counters, days };
}

// ── Merging ────────────────────────────────────────────────

/** [b] when it is the larger, ignoring what adding up in another order changes. */
function larger(a: number, b: number): number {
  return b - a > 1e-6 ? b : a;
}

/** Skipped songs can be listed too, but are in no total. */
const isCounted = (play: PlayRecord) => play.counted !== false;

/**
 * Which day each play was counted in. Plays saved before days were noted may
 * have been counted a day off (past midnight, or in another time zone), so look
 * for a day that has the song and room for one more play of it.
 */
function assignDays(plays: PlayRecord[], days: ReplayDay[]): Map<PlayRecord, string> {
  const room = new Map<string, number>();
  for (const day of days) {
    for (const [id, entry] of Object.entries(day.tracks)) room.set(`${day.date}:${id}`, entry.plays);
  }
  const assigned = new Map<PlayRecord, string>();
  const noted = (play: PlayRecord) => (play.day ? 0 : 1);
  for (const play of plays.filter(isCounted).sort((a, b) => noted(a) - noted(b) || a.startedAt - b.startedAt)) {
    const own = dayOf(play);
    const spot = (date: string) => `${date}:${play.trackId}`;
    const date = play.day
      ? own
      : [own, shiftDate(own, 1), shiftDate(own, -1)].find((day) => (room.get(spot(day)) ?? 0) > 0) ?? own;
    room.set(spot(date), (room.get(spot(date)) ?? 0) - 1);
    assigned.set(play, date);
  }
  return assigned;
}

function shiftDate(date: string, days: number): string {
  const [year, month, day] = date.split('-').map(Number);
  return localDate(new Date(year, month - 1, day + days));
}

function mergePlays(local: ReplayData, backup: ReplayData): PlayRecord[] {
  const merged = new Map<string, PlayRecord>();
  for (const { plays, days } of [local, backup]) {
    const unique = uniquePlays(plays);
    const dates = assignDays(unique, days);
    for (const play of unique) {
      const known = merged.get(playId(play));
      const date = dates.get(play) ?? dayOf(play);
      if (!known) {
        merged.set(playId(play), date === dayOf(play) ? play : { ...play, day: date });
      } else if (play.playedSeconds > known.playedSeconds || (play.completed && !known.completed)) {
        merged.set(playId(play), {
          ...known,
          playedSeconds: Math.max(known.playedSeconds, play.playedSeconds),
          completed: known.completed || play.completed,
        });
      }
    }
  }
  return [...merged.values()];
}

function mergeDay(date: string, sources: Array<ReplayDay | undefined>): ReplayDay {
  const day = newDay(date);
  for (const source of sources) {
    if (!source) continue;
    for (const [bucket] of BUCKETS) {
      for (const [id, entry] of Object.entries(source[bucket])) {
        const known = day[bucket][id];
        day[bucket][id] = known
          ? { ...known, plays: Math.max(known.plays, entry.plays), seconds: larger(known.seconds, entry.seconds) }
          : { ...entry };
      }
    }
    day.plays = Math.max(day.plays, source.plays);
    day.seconds = larger(day.seconds, source.seconds);
  }
  const songs = Object.values(day.tracks);
  day.plays = Math.max(day.plays, songs.reduce((sum, song) => sum + song.plays, 0));
  day.seconds = larger(day.seconds, songs.reduce((sum, song) => sum + song.seconds, 0));
  return day;
}

/** All-time totals of some days, in the shape of the counters. */
function totals(days: ReplayDay[]): Map<string, ReplayCounter> {
  const counters = new Map<string, ReplayCounter>();
  for (const day of days) {
    const lastPlayedAt = new Date(`${day.date}T00:00:00`).getTime();
    for (const [bucket, kind] of BUCKETS) {
      for (const [id, { title, plays, seconds, ...rest }] of Object.entries(day[bucket])) {
        if (kind === 'album' && id.startsWith('unknown:')) continue;
        const known = counters.get(key(kind, id));
        counters.set(key(kind, id), {
          ...(known ?? { key: key(kind, id), kind, id, name: title, ...rest }),
          plays: (known?.plays ?? 0) + plays,
          seconds: (known?.seconds ?? 0) + seconds,
          lastPlayedAt: Math.max(known?.lastPlayedAt ?? 0, lastPlayedAt),
        });
      }
    }
  }
  return counters;
}

/** Each side's counter grows by whatever the merge added to that side's days. */
function mergeCounters(local: ReplayData, backup: ReplayData, days: ReplayDay[]): ReplayCounter[] {
  const merged = new Map<string, ReplayCounter>();
  const after = totals(days);
  const sides = [local, backup].map((side) => ({ counters: side.counters, before: totals(side.days) }));
  for (const { counters, before } of sides) {
    for (const counter of counters) {
      const grown = {
        plays: counter.plays + (after.get(counter.key)?.plays ?? 0) - (before.get(counter.key)?.plays ?? 0),
        seconds: counter.seconds + (after.get(counter.key)?.seconds ?? 0) - (before.get(counter.key)?.seconds ?? 0),
      };
      const known = merged.get(counter.key) ?? counter;
      merged.set(counter.key, {
        ...known,
        plays: Math.max(known.plays, grown.plays),
        seconds: larger(known.seconds, grown.seconds),
        lastPlayedAt: Math.max(known.lastPlayedAt, counter.lastPlayedAt),
      });
    }
  }
  for (const [id, counter] of after) {
    const known = Math.max(...sides.map(({ before }) => before.get(id)?.plays ?? 0));
    if (!merged.has(id) && counter.plays > known) merged.set(id, counter);
  }
  return [...merged.values()];
}

/**
 * Combine this device's history with a backup's, without counting anything twice.
 *
 * A listen is known by its song and the millisecond it started, so the two
 * lists of plays join exactly. Days only hold totals, so each song's total for
 * a day becomes the largest of: this device's, the backup's, and what the joined
 * plays add up to. That is exact when the plays are listed. Totals with no plays
 * behind them on either side may be the same listens or different ones; the
 * larger is kept, so those can come out too low but are never doubled.
 */
export function mergeReplay(local: ReplayData, backup: ReplayData): ReplayData {
  const plays = mergePlays(local, backup);
  const listed = new Map<string, ReplayDay>();
  for (const play of plays.filter(isCounted).sort((a, b) => a.startedAt - b.startedAt)) {
    const date = dayOf(play);
    const day = listed.get(date) ?? newDay(date);
    addToDay(day, play, 1, play.playedSeconds);
    listed.set(date, day);
  }

  const sources = [local.days, backup.days].map((days) => new Map(days.map((day) => [day.date, day])));
  sources.push(listed);
  const dates = new Set(sources.flatMap((days) => [...days.keys()]));
  const days = [...dates].map((date) => mergeDay(date, sources.map((source) => source.get(date))));
  return { plays, days, counters: mergeCounters(local, backup, days) };
}

import { describe, expect, it } from 'vitest';
import { addToDay, dayOf } from './days';
import { newCounter, newDay } from './db';
import { mergeReplay, parseBackup, type ReplayData } from './merge';
import type { PlayRecord } from './types';

const at = (time: string) => new Date(`2026-12-${time}`).getTime();
const play = (id: string, time: string, playedSeconds = 30, extra: Partial<PlayRecord> = {}): PlayRecord => ({
  trackId: id, title: `Song ${id}`, artist: `Artist ${id}`, album: `Album ${id}`, artwork: '', duration: 200,
  playedSeconds, startedAt: at(time), completed: false, counted: true, ...extra,
});

/** What the recorder would have stored for these plays. */
function history(...plays: PlayRecord[]): ReplayData {
  const days = new Map<string, ReturnType<typeof newDay>>();
  const counters = new Map<string, ReturnType<typeof newCounter>>();
  for (const p of plays) {
    const day = days.get(dayOf(p)) ?? newDay(dayOf(p));
    addToDay(day, p, 1, p.playedSeconds);
    days.set(day.date, day);
    for (const [kind, id, name] of [['track', p.trackId, p.title], ['artist', p.artist, p.artist], ['album', p.album!, p.album!]] as const) {
      const counter = counters.get(`${kind}:${id}`) ?? newCounter(kind, id, name);
      counter.plays += 1;
      counter.seconds += p.playedSeconds;
      counter.lastPlayedAt = Math.max(counter.lastPlayedAt, p.startedAt);
      counters.set(counter.key, counter);
    }
  }
  return { plays, days: [...days.values()], counters: [...counters.values()] };
}

const NOTHING: ReplayData = { plays: [], days: [], counters: [] };
const tracks = (data: ReplayData) =>
  data.days.map((d) => [d.date, d.plays, d.seconds, Object.entries(d.tracks).map(([id, t]) => [id, t.plays, t.seconds])]);
const counter = (data: ReplayData, key: string) => {
  const { plays, seconds } = data.counters.find((c) => c.key === key)!;
  return [plays, seconds];
};

const local = history(play('a', '20T09:00'), play('a', '20T10:00', 95.4), play('z', '21T11:00', 12.3));
const phone = history(play('b', '20T12:00'), play('a', '20T13:00', 41), play('z', '22T08:00', 50));

describe('mergeReplay', () => {
  it('adds a backup to the same days', () => {
    const merged = mergeReplay(local, phone);
    expect(merged.plays).toHaveLength(6);
    expect(tracks(merged)).toEqual([
      ['2026-12-20', 4, 196.4, [['a', 3, 166.4], ['b', 1, 30]]],
      ['2026-12-21', 1, 12.3, [['z', 1, 12.3]]],
      ['2026-12-22', 1, 50, [['z', 1, 50]]],
    ]);
    expect(counter(merged, 'track:a')).toEqual([3, 166.4]);
    expect(counter(merged, 'artist:Artist z')).toEqual([2, 62.3]);
  });

  it('changes nothing the second time', () => {
    const once = mergeReplay(local, phone);
    expect(mergeReplay(once, phone)).toEqual(once);
    expect(mergeReplay(once, local)).toEqual(once);
    expect(mergeReplay(local, local)).toEqual(local);
  });

  it('restores an empty profile exactly', () => {
    expect(mergeReplay(NOTHING, local)).toEqual(local);
  });

  it('takes the longer copy of a listen backed up half way', () => {
    const early = history(play('a', '20T09:00', 40));
    const late = history(play('a', '20T09:00', 180, { completed: true }));
    for (const merged of [mergeReplay(early, late), mergeReplay(late, early)]) {
      expect(tracks(merged)).toEqual([['2026-12-20', 1, 180, [['a', 1, 180]]]]);
      expect(merged.plays).toEqual(late.plays);
    }
  });

  it('builds the days of a backup that only lists plays', () => {
    const { plays } = history(play('c', '20T09:00', 30, { counted: undefined }), play('c', '20T10:00'));
    const merged = mergeReplay(NOTHING, { ...NOTHING, plays });
    expect(tracks(merged)).toEqual([['2026-12-20', 2, 60, [['c', 2, 60]]]]);
    expect(counter(merged, 'track:c')).toEqual([2, 60]);
    expect(mergeReplay(merged, { ...NOTHING, plays })).toEqual(merged);
  });

  it('leaves skipped songs out of the totals', () => {
    const skipped = play('s', '20T15:00', 5, { counted: false });
    const merged = mergeReplay(local, { ...phone, plays: [...phone.plays, skipped] });
    expect(merged.plays).toContain(skipped);
    expect(tracks(merged)).toEqual(tracks(mergeReplay(local, phone)));
  });

  it('keeps totals that have no plays behind them, without doubling them', () => {
    const totalsOnly = { ...local, plays: [] };
    expect(tracks(mergeReplay(totalsOnly, local))).toEqual(tracks(local));
    expect(tracks(mergeReplay(local, totalsOnly))).toEqual(tracks(local));
  });

  it('puts back a day an earlier import erased', () => {
    const broken = { ...history(play('b', '20T12:00')), plays: [...local.plays, ...local.plays, play('b', '20T12:00')] };
    const merged = mergeReplay(broken, local);
    expect(tracks(merged)[0]).toEqual(['2026-12-20', 3, 155.4, [['b', 1, 30], ['a', 2, 125.4]]]);
    expect(merged.plays).toHaveLength(4);
    expect(mergeReplay(merged, local)).toEqual(merged);
  });

  it('finds the day an old play past midnight was counted in', () => {
    const late = play('m', '20T23:59:50');
    const old = { ...history({ ...late, day: '2026-12-21' }), plays: [late] };
    const merged = mergeReplay(phone, old);
    expect(tracks(merged).find(([date]) => date === '2026-12-21')).toEqual(['2026-12-21', 1, 30, [['m', 1, 30]]]);
    expect(tracks(merged).find(([date]) => date === '2026-12-20')).toEqual(tracks(phone)[0]);
    expect(mergeReplay(merged, old)).toEqual(merged);
  });
});

describe('parseBackup', () => {
  const file = (data: object) => JSON.parse(JSON.stringify({ format: 'rem-replay', version: 1, exportedAt: 'x', ...data }));

  it('accepts what the app exports, older plays included', () => {
    expect(parseBackup(file(local))).toEqual(local);
    const { counted, artist, ...older } = play('a', '20T09:00');
    expect(parseBackup(file({ plays: [older] }))).toEqual({ plays: [older], counters: [], days: [] });
  });

  it.each([
    [null, 'not a valid'],
    [[], 'not a valid'],
    [{}, 'not a valid'],
    [file({ version: 2, plays: [] }), 'newer version'],
    [file({}), 'damaged'],
    [file({ plays: [{ trackId: 'x' }] }), 'damaged'],
    [file({ plays: [{ ...play('a', '20T09:00'), playedSeconds: 'lots' }] }), 'damaged'],
    [file({ plays: [{ ...play('a', '20T09:00'), startedAt: 1e20 }] }), 'damaged'],
    [file({ plays: [], days: {} }), 'damaged'],
    [file({ plays: [], days: [{ date: '2026-12-20', plays: 1, seconds: 30 }] }), 'damaged'],
    [file({ plays: [], days: [{ ...local.days[0], tracks: { a: null } }] }), 'damaged'],
    [file({ plays: [], days: [{ ...local.days[0], date: 'yesterday' }] }), 'damaged'],
    [file({ plays: [], counters: [{ key: 'track:a' }] }), 'damaged'],
  ])('rejects %j', (input, message) => {
    expect(() => parseBackup(input)).toThrow(message);
  });
});

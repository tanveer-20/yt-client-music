import type { PlayRecord, ReplayDay } from './types';

export function localDate(input: number | Date = new Date()): string {
  const date = new Date(input);
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  const day = `${date.getDate()}`.padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

/** The day a play counts towards: the one it started on. */
export function dayOf(play: PlayRecord): string {
  return play.day ?? localDate(play.startedAt);
}

/** Add plays and seconds of one song to its day. */
export function addToDay(day: ReplayDay, play: PlayRecord, plays: number, seconds: number): void {
  day.plays += plays;
  day.seconds += seconds;
  for (const [bucket, id, title, artist, duration] of [
    [day.tracks, play.trackId, play.title, play.artist, play.duration],
    [day.artists, play.artist, play.artist, undefined, undefined],
    [day.albums, play.album || `unknown:${play.artist}`, play.album || 'Unknown album', play.artist, undefined],
  ] as const) {
    const entry = bucket[id] || { title, artist, artwork: play.artwork, duration, plays: 0, seconds: 0 };
    entry.plays += plays;
    entry.seconds += seconds;
    bucket[id] = entry;
  }
}

/** Every listen once: earlier versions stored a second copy on each import. */
export function uniquePlays(plays: PlayRecord[]): PlayRecord[] {
  const unique = new Map<string, PlayRecord>();
  for (const play of plays) {
    const known = unique.get(playId(play));
    if (!known || play.playedSeconds > known.playedSeconds) unique.set(playId(play), play);
  }
  return [...unique.values()];
}

/** Two songs cannot start in the same millisecond, so this names one listen. */
export function playId(play: PlayRecord): string {
  return `${play.startedAt}:${play.trackId}`;
}

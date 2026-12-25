import type { ReplayTrackMeta } from './types';

/** How far a reported position may run ahead of the clock between readings. */
const JITTER_SECONDS = 0.5;
/** How closely the clock must agree before a jump back is the song starting over. */
const RESTART_SECONDS = 3;
/** Readings further apart than this mean the page is not reporting the position. */
const QUIET_MS = 2000;
const HEARD_RATIO = 0.9;

/** What the player says at one moment. */
export interface PlayerReading {
  track: ReplayTrackMeta | null;
  /** Changes whenever a song is started from the queue, even the same one. */
  requestId: number;
  /** Changes whenever the listener moves within the song. */
  seekId: number;
  playing: boolean;
  /** The song starts over by itself when it ends. */
  loops: boolean;
  progress: number;
  duration: number;
  rate: number;
  /** Steady clock, in milliseconds. */
  at: number;
}

export interface Listen {
  track: ReplayTrackMeta;
  duration: number;
  /** Epoch milliseconds at which the song was first heard. */
  startedAt: number;
  /** Seconds of the song that were heard, whatever the playback speed. */
  seconds: number;
  completed: boolean;
}

/**
 * Turns player readings into listens. The reported position says how much of
 * the song went by, and the clock says how much of that can have been heard,
 * so a jump is never counted. A hidden tab may report nothing for minutes, or
 * until the song ends; the clock then fills the gap, up to the end of the song.
 */
export class ListenTracker {
  listen: Listen | null = null;
  private last: PlayerReading | null = null;
  /** Where the song is, as far as is known, and when that was true. */
  private position = 0;
  private since = 0;
  /** Seconds counted by the clock alone since the last reported position. */
  private guessed = 0;
  private awakeSince = 0;
  private seekedAt = 0;
  private readonly onEnd: (listen: Listen) => void;

  constructor(onEnd: (listen: Listen) => void) {
    this.onEnd = onEnd;
  }

  read(next: PlayerReading): void {
    const { last, listen } = this;
    this.last = next;
    if (!last || next.at - last.at > QUIET_MS) this.awakeSince = next.at;

    if (!last || !listen || next.track?.id !== last.track?.id || next.requestId !== last.requestId) {
      if (last) this.catchUp(last, next.at);
      this.begin(next.track, next);
      return;
    }

    if (next.track) listen.track = next.track;
    listen.duration = next.duration;

    if (next.seekId !== last.seekId) {
      this.catchUp(last, next.at);
      this.seekedAt = next.at;
      // Going back to the start is a new listen only once the song was heard.
      const heard = last.duration > 0 && listen.seconds >= last.duration * HEARD_RATIO;
      if (heard && next.progress < RESTART_SECONDS) this.begin(next.track, next);
      else this.moveTo(next.progress, next.at);
    } else if (next.progress !== last.progress) {
      this.follow(last, next);
    } else if (last.playing && !next.playing) {
      this.catchUp(last, next.at);
    } else if (!last.playing || next.at - Math.max(this.since, this.awakeSince) > QUIET_MS) {
      // Not playing, or reporting steadily while the song stands still.
      this.since = next.at;
    }
  }

  /** Count what has played up to now without waiting for the next reading. */
  settle(at: number): void {
    if (!this.last) return;
    const seconds = Math.min(this.elapsed(this.last, at), this.left(this.last));
    this.guess(seconds);
    this.since += (seconds * 1000) / this.last.rate;
  }

  /** Forget the listen in progress; the next reading starts a new one. */
  reset(): void {
    this.listen = null;
    this.last = null;
  }

  private begin(track: ReplayTrackMeta | null, reading: PlayerReading): void {
    if (this.listen) this.onEnd(this.listen);
    this.listen = track && {
      track,
      duration: reading.duration,
      startedAt: Date.now(),
      seconds: 0,
      completed: false,
    };
    this.moveTo(reading.progress, reading.at);
  }

  private moveTo(position: number, at: number): void {
    this.position = position;
    this.since = at;
    this.guessed = 0;
  }

  /** The song reported a new position by itself. */
  private follow(last: PlayerReading, next: PlayerReading): void {
    const elapsed = this.elapsed(last, next.at);
    const moved = next.progress - this.position;
    const startedOver =
      next.at - this.seekedAt > QUIET_MS && elapsed + RESTART_SECONDS >= this.left(last) + next.progress;

    if (moved >= 0) {
      this.count(Math.min(moved, elapsed + JITTER_SECONDS));
    } else if (startedOver) {
      this.guess(Math.min(elapsed, this.left(last)));
      this.begin(next.track, { ...next, progress: 0 });
      this.count(Math.min(next.progress, elapsed + JITTER_SECONDS));
    } else if (this.listen) {
      // The clock had run ahead of the song.
      this.listen.seconds -= Math.min(this.guessed, -moved);
    }
    this.moveTo(next.progress, next.at);
    this.checkCompleted();
  }

  /** The position was not reported, so go by the clock. */
  private catchUp(last: PlayerReading, at: number): void {
    const elapsed = this.elapsed(last, at);
    const left = this.left(last);
    if (last.loops && elapsed > left + RESTART_SECONDS) {
      this.guess(left);
      this.begin(last.track, { ...last, progress: 0 });
      this.guess(Math.min(elapsed - left, last.duration));
    } else {
      this.guess(Math.min(elapsed, left));
    }
    this.since = at;
  }

  private elapsed(last: PlayerReading, at: number): number {
    return last.playing ? Math.max(0, ((at - this.since) / 1000) * last.rate) : 0;
  }

  private left(reading: PlayerReading): number {
    return reading.duration > 0 ? Math.max(0, reading.duration - this.position) : Infinity;
  }

  private guess(seconds: number): void {
    if (!this.listen || !(seconds > 0)) return;
    this.count(seconds);
    this.position += seconds;
    this.guessed += seconds;
    this.checkCompleted();
  }

  private checkCompleted(): void {
    if (!this.listen || !(this.listen.duration > 0)) return;
    if (this.position >= this.listen.duration * HEARD_RATIO) this.listen.completed = true;
  }

  private count(seconds: number): void {
    if (!this.listen || !(seconds > 0)) return;
    if (!this.listen.seconds) this.listen.startedAt = Math.round(Date.now() - seconds * 1000);
    this.listen.seconds += seconds;
  }
}

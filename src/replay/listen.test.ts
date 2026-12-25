import { beforeEach, describe, expect, it } from 'vitest';
import { ListenTracker, type Listen, type PlayerReading } from './listen';

const SONG = { id: 'a', title: 'A', artist: 'Artist' };
let ended: Listen[];
let tracker: ListenTracker;
let now: PlayerReading;

/** Every listen so far, the current one last, as whole tenths of a second. */
const heard = () =>
  [...ended, tracker.listen].flatMap((l) => (l && l.seconds > 0.5 ? [Math.round(l.seconds * 10) / 10] : []));

function set(change: Partial<PlayerReading>, afterSeconds = 0): void {
  now = { ...now, ...change, at: now.at + afterSeconds * 1000 };
  tracker.read(now);
}

/** Play with the position reported every [step] seconds. */
function play(seconds: number, step = 0.25): void {
  for (let t = 0; t < seconds - 1e-9; t += step) set({ progress: now.progress + step * now.rate }, step);
}

const seek = (progress: number) => set({ progress, seekId: now.seekId + 1 });

beforeEach(() => {
  ended = [];
  tracker = new ListenTracker((listen) => ended.push(listen));
  now = {
    track: SONG, requestId: 1, seekId: 0, playing: true, loops: false, progress: 0, duration: 200, rate: 1, at: 10_000,
  };
  tracker.read(now);
});

describe('ListenTracker', () => {
  it('counts a whole song', () => {
    set({ duration: 45 });
    play(45);
    set({ track: { ...SONG, id: 'b' }, requestId: 2, progress: 0, duration: 300 });
    expect(heard()).toEqual([45]);
    expect(ended[0].completed).toBe(true);
  });

  it('leaves out pauses and loading', () => {
    play(10);
    set({ playing: false });
    set({ playing: true }, 600);
    play(10);
    expect(heard()).toEqual([20]);
  });

  it('does not count seeks, and keeps them in the same listen', () => {
    play(20);
    seek(150);
    play(10);
    seek(30);
    play(10);
    seek(0);
    play(5);
    expect(heard()).toEqual([45]);
  });

  it('ignores the old position a player reports just after a seek', () => {
    play(10);
    seek(150);
    set({ progress: 10.3 }, 0.25);
    set({ progress: 150.2 }, 0.25);
    play(10);
    expect(heard()[0]).toBeGreaterThan(20);
    expect(heard()[0]).toBeLessThan(21.5);
    expect(heard()).toHaveLength(1);
  });

  it('counts readings a minute apart', () => {
    play(180, 60);
    expect(heard()).toEqual([180]);
  });

  it('counts a hidden song that reports nothing until the next one starts', () => {
    play(5);
    set({ track: { ...SONG, id: 'b' }, requestId: 2, progress: 0 }, 195.8);
    expect(heard()).toEqual([200]);
  });

  it('agrees with the position once a hidden tab reports again', () => {
    play(5);
    for (let i = 0; i < 4; i++) {
      now = { ...now, at: now.at + 15_000 };
      tracker.settle(now.at);
    }
    expect(heard()).toEqual([65]);
    set({ progress: 58 }, 0.1); // 7 s of it was buffering
    play(10);
    expect(heard()).toEqual([68]);
  });

  it('does not count a song that stands still', () => {
    play(5);
    for (let t = 0; t < 60; t++) set({}, 0.5);
    set({ playing: false });
    expect(heard()).toEqual([5]);
  });

  it('counts song time at any speed', () => {
    set({ rate: 2 });
    play(50);
    expect(heard()).toEqual([100]);
  });

  it('counts each pass of a repeated song', () => {
    set({ duration: 40, loops: true });
    for (let pass = 0; pass < 3; pass++) {
      play(40);
      set({ progress: 0 }, 0.1);
    }
    play(20);
    expect(heard()).toEqual([40, 40, 40, 20]);
  });

  it('counts each pass of a repeated song in a hidden tab', () => {
    set({ duration: 40, loops: true });
    play(10);
    for (let pass = 0; pass < 3; pass++) {
      set({ playing: false }, pass ? 40 : 30); // buffers, then plays from the start
      set({ playing: true });
    }
    set({ progress: 20 }, 20);
    expect(heard()).toEqual([40, 40, 40, 20]);
  });

  it('starts a new listen when a song that was heard is played again', () => {
    play(195);
    seek(0);
    play(30);
    set({ requestId: 2, progress: 0 });
    play(10);
    expect(heard()).toEqual([195, 30, 10]);
  });
});

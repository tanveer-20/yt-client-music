import { describe, expect, it } from 'vitest';
import { DRIFT_LIMIT, livePosition, nextStep, type LocalPlayer } from './sync';
import type { PartyPlayback } from './types';

const room: PartyPlayback = {
  trackId: 'a',
  title: 'A',
  artist: 'X',
  duration: 200,
  position: 50,
  playing: true,
  loading: false,
  rate: 1,
  updatedAt: 1_000_000,
};
const local: LocalPlayer = { trackId: 'a', state: 'playing', progress: 50, cued: false };
const steady = { listening: true, limit: DRIFT_LIMIT.steady };

describe('livePosition', () => {
  it('adds the time since the host reported', () => {
    expect(livePosition(room, 1_012_000)).toBe(62);
    expect(livePosition({ ...room, rate: 1.5 }, 1_010_000)).toBe(65);
  });

  it('stands still while the host is paused or buffering', () => {
    expect(livePosition({ ...room, playing: false }, 1_012_000)).toBe(50);
    expect(livePosition({ ...room, loading: true }, 1_012_000)).toBe(50);
  });

  it('stays inside the song, also when the clocks disagree', () => {
    expect(livePosition(room, 9_999_000)).toBe(200);
    expect(livePosition(room, 0)).toBe(50);
  });
});

describe('nextStep', () => {
  it('loads the song for a late joiner, then jumps to where the host is', () => {
    expect(nextStep(room, 62, { ...local, trackId: undefined, state: 'idle', progress: 0 }, steady)).toEqual({ type: 'load' });
    expect(nextStep(room, 62, { ...local, state: 'loading', progress: 0 }, steady)).toBeNull();
    expect(nextStep(room, 62, { ...local, progress: 0 }, steady)).toEqual({ type: 'seek', to: 62 });
  });

  it('leaves small drift alone, but follows a small jump by the host', () => {
    expect(nextStep(room, 51.5, local, steady)).toBeNull();
    expect(nextStep(room, 51.5, local, { listening: true, limit: DRIFT_LIMIT.exact })).toEqual({ type: 'seek', to: 51.5 });
  });

  it('matches play and pause', () => {
    expect(nextStep({ ...room, playing: false }, 50, local, steady)).toEqual({ type: 'pause' });
    expect(nextStep({ ...room, playing: false }, 80, { ...local, state: 'paused' }, steady)).toEqual({ type: 'seek', to: 80 });
    expect(nextStep(room, 50, { ...local, state: 'paused' }, steady)).toEqual({ type: 'play' });
    expect(nextStep(room, 50, { ...local, state: 'paused' }, { ...steady, listening: false })).toBeNull();
  });

  it('shows the song without playing it when the room is paused', () => {
    const paused = { ...room, playing: false };
    expect(nextStep(paused, 50, { ...local, trackId: 'b' }, steady)).toEqual({ type: 'cue' });
    const cued: LocalPlayer = { ...local, state: 'paused', cued: true };
    expect(nextStep(paused, 50, cued, steady)).toBeNull();
    expect(nextStep(room, 50, cued, steady)).toEqual({ type: 'load' });
  });

  it('does not pull back a player that finished the song a moment early', () => {
    expect(nextStep(room, 198, { ...local, trackId: 'b', progress: 0 }, steady)).toBeNull();
    expect(nextStep(room, 150, { ...local, trackId: 'b', progress: 0 }, steady)).toEqual({ type: 'load' });
  });
});

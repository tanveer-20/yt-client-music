import type { PlaybackState } from '@/types';
import type { PartyPlayback } from './types';

/** Drift in seconds that is corrected at each stage. Seeking costs up to a second itself. */
export const DRIFT_LIMIT = {
  /** Mid-song, where correcting less would only cause stutter. */
  steady: 2,
  /** Once after a load or a resume, when a small correction goes unnoticed. */
  settling: 1,
  /** The host jumped, or both players stand still: match it. */
  exact: 0.25,
};
/** Seconds before the end; two players never finish a song in the same instant. */
export const END_GRACE = 3;

export type SyncStep =
  /** Load the room's song and play it. */
  | { type: 'load' }
  /** Show the room's song, paused, without loading it. */
  | { type: 'cue' }
  | { type: 'play' }
  | { type: 'pause' }
  | { type: 'seek'; to: number }
  | null;

export interface LocalPlayer {
  trackId: string | undefined;
  state: PlaybackState;
  progress: number;
  /** The song is only shown; the engine has not loaded it. */
  cued: boolean;
}

/** Where the room's song is now, in seconds. [serverNow] is in server time. */
export function livePosition(playback: PartyPlayback, serverNow: number): number {
  if (!playback.playing || playback.loading) return playback.position;
  const elapsed = Math.max(0, serverNow - playback.updatedAt) / 1000;
  return Math.min(playback.duration || Infinity, playback.position + elapsed * playback.rate);
}

/** Whether the room's song is about to end, or has ended without word from the host. */
export function isEnding(playback: PartyPlayback, position: number): boolean {
  return playback.playing && playback.duration > 0 && playback.duration - position < END_GRACE;
}

/** The next thing the local player must do to match the room, or null. */
export function nextStep(
  room: PartyPlayback,
  position: number,
  local: LocalPlayer,
  { listening, limit }: { listening: boolean; limit: number }
): SyncStep {
  if (local.trackId !== room.trackId) {
    // This player reached the next song first; the host is about to follow.
    if (local.trackId && isEnding(room, position)) return null;
    return room.playing && listening ? { type: 'load' } : { type: 'cue' };
  }

  const drift = Math.abs(local.progress - position);

  if (!room.playing) {
    if (local.state === 'playing' || local.state === 'loading') return { type: 'pause' };
    if (drift <= DRIFT_LIMIT.exact) return null;
    return local.cued ? { type: 'cue' } : { type: 'seek', to: position };
  }

  if (!listening) return null;
  if (local.cued) return { type: 'load' };
  if (local.state === 'paused' || local.state === 'idle') return { type: 'play' };
  // Positions mean nothing until a loading song has settled.
  if (local.state === 'loading' || isEnding(room, position)) return null;
  return drift > limit ? { type: 'seek', to: position } : null;
}

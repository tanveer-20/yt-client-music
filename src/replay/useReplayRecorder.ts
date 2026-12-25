import { useEffect } from 'react';
import { usePlayerStore } from '@/state/player';
import { leaveProgress, recordReading, saveProgress } from './recorder';
import type { PlayerReading } from './listen';

const SAVE_INTERVAL_MS = 15_000;

function readPlayer(): PlayerReading {
  const player = usePlayerStore.getState();
  return {
    track: player.currentTrack,
    requestId: player.playRequestId,
    seekId: player.seekNonce,
    playing: player.state === 'playing',
    loops: player.repeat === 'one' || (player.repeat === 'all' && player.queue.length === 1),
    progress: player.progress,
    duration: player.duration || player.currentTrack?.duration || 0,
    rate: player.playbackRate || 1,
    at: performance.now(),
  };
}

/** Record listening until the returned function is called. */
export function startReplayRecorder(): () => void {
  // Read the store itself: when one change sets off another, subscribers are
  // told about the newer one first.
  const read = () => recordReading(readPlayer());
  const save = () => saveProgress(performance.now());
  const onVisibility = () => document.hidden && save();
  const onLeave = () => leaveProgress(performance.now());

  read();
  const unsubscribe = usePlayerStore.subscribe(read);
  // A hidden tab may report no position for a whole song.
  const timer = window.setInterval(save, SAVE_INTERVAL_MS);
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('pagehide', onLeave);
  return () => {
    save();
    unsubscribe();
    window.clearInterval(timer);
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('pagehide', onLeave);
  };
}

/** Record listening while the app is open. Call once from AppShell. */
export function useReplayRecorder(): void {
  useEffect(startReplayRecorder, []);
}

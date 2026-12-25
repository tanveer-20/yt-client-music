import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { PlaybackState, RepeatMode, Track } from '@/types';
import { useLibraryStore } from './library';

function shuffled<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** [queue] with the song at [index] first and the rest in random order. */
function shuffledFrom(queue: Track[], index: number): Track[] {
  return [...queue.slice(index, index + 1), ...shuffled(queue.filter((_, i) => i !== index))];
}

/** [queue] with [track] moved, or added, to right after the song at [index]. */
function withNext(queue: Track[], index: number, track: Track): { queue: Track[]; index: number } {
  const isOther = (t: Track) => t.id !== track.id;
  const before = queue.slice(0, index + 1).filter(isOther);
  const after = queue.slice(index + 1).filter(isOther);
  return { queue: [...before, track, ...after], index: before.length - 1 };
}

interface PlayQueueOptions {
  /** Play the given order as is, even while shuffle is on. */
  keepOrder?: boolean;
}

interface PlayerState {
  queue: Track[];
  originalQueue: Track[] | null;
  queueIndex: number;
  currentTrack: Track | null;
  state: PlaybackState;
  progress: number;
  duration: number;
  volume: number;
  muted: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  playbackRate: number;
  playRequestId: number;
  seekNonce: number;
  seekTarget: number;
  contextLabel: string;
  sleepTimerEndsAt: number | null;

  playQueue: (tracks: Track[], startIndex?: number, label?: string, options?: PlayQueueOptions) => void;
  /** Jump to a song already in the queue. */
  playAt: (index: number) => void;
  playTrack: (track: Track, context?: Track[], label?: string) => void;
  togglePlay: () => void;
  play: () => void;
  pause: () => void;
  next: (auto?: boolean) => void;
  previous: () => void;
  seek: (seconds: number) => void;
  setVolume: (v: number) => void;
  toggleMute: () => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  setPlaybackRate: (rate: number) => void;
  enqueue: (track: Track) => void;
  playNext: (track: Track) => void;
  removeAt: (index: number) => void;
  moveItem: (from: number, to: number) => void;
  clearQueue: () => void;
  setSleepTimer: (minutes: number | null) => void;

  setState: (state: PlaybackState) => void;
  setProgress: (seconds: number) => void;
  setDuration: (seconds: number) => void;
  advanceFromCrossfade: (index: number, track: Track) => void;
}

export const usePlayerStore = create<PlayerState>()(
  persist(
    (set, get) => ({
      queue: [],
      originalQueue: null,
      queueIndex: -1,
      currentTrack: null,
      state: 'idle',
      progress: 0,
      duration: 0,
      volume: 0.85,
      muted: false,
      shuffle: false,
      repeat: 'off',
      playbackRate: 1,
      playRequestId: 0,
      seekNonce: 0,
      seekTarget: 0,
      contextLabel: '',
      sleepTimerEndsAt: null,

      playQueue: (tracks, startIndex = 0, label = '', options = {}) => {
        if (!tracks.length) return;
        const index = Math.max(0, Math.min(startIndex, tracks.length - 1));
        const track = tracks[index];
        const shuffle = get().shuffle && !options.keepOrder;
        useLibraryStore.getState().addRecent(track);
        set((s) => ({
          queue: shuffle ? shuffledFrom(tracks, index) : tracks,
          originalQueue: shuffle ? tracks : null,
          queueIndex: shuffle ? 0 : index,
          currentTrack: track,
          state: 'loading',
          progress: 0,
          duration: track.duration || 0,
          playRequestId: s.playRequestId + 1,
          contextLabel: label,
        }));
      },

      playAt: (index) => {
        const track = get().queue[index];
        if (!track) return;
        useLibraryStore.getState().addRecent(track);
        set((s) => ({
          queueIndex: index,
          currentTrack: track,
          state: 'loading',
          progress: 0,
          duration: track.duration || 0,
          playRequestId: s.playRequestId + 1,
        }));
      },

      playTrack: (track, context, label) => {
        get().playQueue(context && context.length ? context : [track], context?.findIndex((t) => t.id === track.id) ?? 0, label);
      },

      togglePlay: () => {
        const { state, currentTrack } = get();
        if (!currentTrack) return;
        if (state === 'playing') get().pause();
        else get().play();
      },

      play: () => {
        const { currentTrack, state } = get();
        if (!currentTrack) return;
        if (state === 'idle' || state === 'paused') {
          if (state === 'idle') {
            set((s) => ({ playRequestId: s.playRequestId + 1, state: 'loading' }));
          } else {
            set({ state: 'playing' });
          }
        }
      },

      pause: () => {
        if (get().state === 'playing' || get().state === 'loading') set({ state: 'paused' });
      },

      next: (auto = false) => {
        const { queue, queueIndex, repeat } = get();
        if (!queue.length) return;
        if (auto && repeat === 'one') {
          set((s) => ({ progress: 0, seekTarget: 0, seekNonce: s.seekNonce + 1, state: 'playing' }));
          return;
        }
        let nextIndex = queueIndex + 1;
        if (nextIndex >= queue.length) {
          if (repeat === 'all') nextIndex = 0;
          else {
            if (auto) set({ state: 'paused', progress: 0 });
            return;
          }
        }
        get().playAt(nextIndex);
      },

      previous: () => {
        const { progress, queue, queueIndex } = get();
        if (progress > 4) {
          get().seek(0);
          return;
        }
        const prevIndex = queueIndex > 0 ? queueIndex - 1 : 0;
        if (prevIndex === queueIndex) {
          get().seek(0);
          return;
        }
        const track = queue[prevIndex];
        set((s) => ({
          queueIndex: prevIndex,
          currentTrack: track,
          state: 'loading',
          progress: 0,
          duration: track.duration || 0,
          playRequestId: s.playRequestId + 1,
        }));
      },

      seek: (seconds) => {
        const duration = get().duration;
        const target = Math.max(0, Math.min(seconds, duration || seconds));
        set((s) => ({ progress: target, seekTarget: target, seekNonce: s.seekNonce + 1 }));
      },

      setVolume: (volume) => set({ volume: Math.max(0, Math.min(1, volume)), muted: false }),

      toggleMute: () => set((s) => ({ muted: !s.muted })),

      toggleShuffle: () => {
        const { shuffle, queue, queueIndex, currentTrack } = get();
        if (!shuffle) {
          set({ shuffle: true, originalQueue: queue, queue: shuffledFrom(queue, queueIndex), queueIndex: 0 });
        } else {
          const original = get().originalQueue ?? queue;
          const idx = currentTrack ? original.findIndex((t) => t.id === currentTrack.id) : 0;
          set({
            shuffle: false,
            queue: original,
            originalQueue: null,
            queueIndex: idx >= 0 ? idx : 0,
          });
        }
      },

      cycleRepeat: () =>
        set((s) => ({ repeat: s.repeat === 'off' ? 'all' : s.repeat === 'all' ? 'one' : 'off' })),

      setPlaybackRate: (playbackRate) => set({ playbackRate }),

      enqueue: (track) =>
        set((s) => {
          const exists = s.queue.some((t) => t.id === track.id);
          if (exists) return s;
          return {
            queue: [...s.queue, track],
            originalQueue: s.originalQueue && [...s.originalQueue, track],
          };
        }),

      playNext: (track) =>
        set((s) => {
          if (!s.queue.length) {
            return {
              queue: [track],
              queueIndex: 0,
              currentTrack: track,
              state: 'loading' as PlaybackState,
              playRequestId: s.playRequestId + 1,
            };
          }
          const currentId = s.currentTrack?.id;
          if (track.id === currentId) return s;
          const { queue, index } = withNext(s.queue, s.queueIndex, track);
          const original = s.originalQueue;
          return {
            queue,
            queueIndex: index,
            originalQueue:
              original && withNext(original, original.findIndex((t) => t.id === currentId), track).queue,
          };
        }),

      removeAt: (index) =>
        set((s) => {
          if (index < 0 || index >= s.queue.length) return s;
          const queue = s.queue.filter((_, i) => i !== index);
          const originalQueue = s.originalQueue && s.originalQueue.filter((t) => t !== s.queue[index]);
          if (!queue.length) {
            return { ...s, queue: [], originalQueue: null, queueIndex: -1, currentTrack: null, state: 'idle', progress: 0, duration: 0 };
          }
          if (index < s.queueIndex) return { ...s, queue, originalQueue, queueIndex: s.queueIndex - 1 };
          if (index === s.queueIndex) {
            const newIndex = Math.min(index, queue.length - 1);
            return {
              ...s,
              queue,
              originalQueue,
              queueIndex: newIndex,
              currentTrack: queue[newIndex],
              state: 'loading',
              progress: 0,
              playRequestId: s.playRequestId + 1,
            };
          }
          return { ...s, queue, originalQueue };
        }),

      moveItem: (from, to) =>
        set((s) => {
          if (from === to || from < 0 || to < 0 || from >= s.queue.length || to >= s.queue.length) return s;
          const queue = [...s.queue];
          const [item] = queue.splice(from, 1);
          queue.splice(to, 0, item);
          let queueIndex = s.queueIndex;
          if (s.queueIndex === from) queueIndex = to;
          else if (from < s.queueIndex && to >= s.queueIndex) queueIndex -= 1;
          else if (from > s.queueIndex && to <= s.queueIndex) queueIndex += 1;
          return { ...s, queue, queueIndex };
        }),

      clearQueue: () => set({ queue: [], originalQueue: null, queueIndex: -1, currentTrack: null, state: 'idle' }),

      setSleepTimer: (minutes) =>
        set({ sleepTimerEndsAt: minutes == null ? null : Date.now() + minutes * 60_000 }),

      setState: (state) => set({ state }),
      setProgress: (progress) => set({ progress }),
      setDuration: (duration) => set({ duration }),

      advanceFromCrossfade: (index, track) => {
        useLibraryStore.getState().addRecent(track);
        set({
          queueIndex: index,
          currentTrack: track,
          state: 'playing',
          progress: 0,
          duration: track.duration || 0,
        });
      },
    }),
    {
      name: 'rem-player',
      partialize: (s) => ({
        volume: s.volume,
        muted: s.muted,
        repeat: s.repeat,
        shuffle: s.shuffle,
      }),
    }
  )
);

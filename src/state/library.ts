import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Track } from '@/types';

interface LibraryState {
  liked: Track[];
  recent: Track[];
  isLiked: (id: string) => boolean;
  toggleLike: (track: Track) => void;
  addRecent: (track: Track) => void;
  /** Give saved copies of a song the cover they were saved without. */
  fillArtwork: (id: string, thumbnail: string) => void;
}

export const useLibraryStore = create<LibraryState>()(
  persist(
    (set, get) => ({
      liked: [],
      recent: [],
      isLiked: (id) => get().liked.some((t) => t.id === id),
      toggleLike: (track) =>
        set((state) => {
          const exists = state.liked.some((t) => t.id === track.id);
          return {
            liked: exists ? state.liked.filter((t) => t.id !== track.id) : [track, ...state.liked],
          };
        }),
      addRecent: (track) =>
        set((state) => {
          const next = [track, ...state.recent.filter((t) => t.id !== track.id)];
          return { recent: next.slice(0, 60) };
        }),
      fillArtwork: (id, thumbnail) =>
        set((state) => {
          const fix = (list: Track[]) =>
            list.some((t) => t.id === id && !t.thumbnail)
              ? list.map((t) => (t.id === id && !t.thumbnail ? { ...t, thumbnail } : t))
              : list;
          const liked = fix(state.liked);
          const recent = fix(state.recent);
          return liked === state.liked && recent === state.recent ? state : { liked, recent };
        }),
    }),
    { name: 'rem-library' }
  )
);

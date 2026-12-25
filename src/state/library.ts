import type { Track } from '@/types';
import { createShared } from './shared';

interface LibraryState {
  liked: Track[];
  recent: Track[];
  isLiked: (id: string) => boolean;
  toggleLike: (track: Track) => void;
  addRecent: (track: Track) => void;
  /** Give saved copies of a song the cover they were saved without. */
  fillArtwork: (id: string, thumbnail: string) => void;
}

export const useLibraryStore = createShared<LibraryState>('rem-library', (update, get) => ({
  liked: [],
  recent: [],
  isLiked: (id) => get().liked.some((t) => t.id === id),
  toggleLike: (track) => {
    // Do what the heart showed, even if another tab has already done it.
    const unlike = get().isLiked(track.id);
    update((state) => {
      const others = state.liked.filter((t) => t.id !== track.id);
      return { liked: unlike ? others : [track, ...others] };
    });
  },
  addRecent: (track) =>
    update((state) => {
      const next = [track, ...state.recent.filter((t) => t.id !== track.id)];
      return { recent: next.slice(0, 60) };
    }),
  fillArtwork: (id, thumbnail) =>
    update((state) => {
      const fix = (list: Track[]) =>
        list.some((t) => t.id === id && !t.thumbnail)
          ? list.map((t) => (t.id === id && !t.thumbnail ? { ...t, thumbnail } : t))
          : list;
      const liked = fix(state.liked);
      const recent = fix(state.recent);
      return liked === state.liked && recent === state.recent ? state : { liked, recent };
    }),
}));

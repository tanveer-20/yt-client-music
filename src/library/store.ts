import { createShared } from '@/state/shared';
import type { Track } from '@/types';

export interface LocalPlaylist {
  id: string;
  title: string;
  description?: string;
  tracks: Track[];
  createdAt: number;
  updatedAt: number;
}

interface LocalLibraryState {
  playlists: LocalPlaylist[];
  create: (title: string) => LocalPlaylist | null;
  rename: (id: string, title: string) => void;
  remove: (id: string) => void;
  addTrack: (id: string, track: Track) => void;
  removeTrack: (id: string, trackId: string) => void;
  /** Swap a song with the one before (-1) or after (1) it. */
  moveTrack: (id: string, trackId: string, by: -1 | 1) => void;
}

function uid(): string {
  return `pl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export const useLocalPlaylists = createShared<LocalLibraryState>('rem-local-playlists', (update) => {
  const edit = (id: string, change: (playlist: LocalPlaylist) => Partial<LocalPlaylist> | null) =>
    update((state) => ({
      playlists: state.playlists.map((playlist) => {
        const changes = playlist.id === id ? change(playlist) : null;
        return changes ? { ...playlist, ...changes, updatedAt: Date.now() } : playlist;
      }),
    }));

  return {
    playlists: [],
    create(title) {
      const value = title.trim();
      if (!value) return null;
      const playlist: LocalPlaylist = {
        id: uid(),
        title: value,
        tracks: [],
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      update((state) => ({ playlists: [playlist, ...state.playlists] }));
      return playlist;
    },
    rename(id, title) {
      edit(id, (playlist) => ({ title: title.trim() || playlist.title }));
    },
    remove(id) {
      update((state) => ({ playlists: state.playlists.filter((playlist) => playlist.id !== id) }));
    },
    addTrack(id, track) {
      edit(id, ({ tracks }) =>
        tracks.some((item) => item.id === track.id) ? null : { tracks: [...tracks, track] }
      );
    },
    removeTrack(id, trackId) {
      edit(id, ({ tracks }) => ({ tracks: tracks.filter((track) => track.id !== trackId) }));
    },
    moveTrack(id, trackId, by) {
      edit(id, ({ tracks }) => {
        const from = tracks.findIndex((track) => track.id === trackId);
        const to = from + by;
        if (from < 0 || !tracks[to]) return null;
        const next = [...tracks];
        [next[from], next[to]] = [next[to], next[from]];
        return { tracks: next };
      });
    },
  };
});

export function playlistTrackCount(playlists: LocalPlaylist[]): number {
  return playlists.reduce((sum, playlist) => sum + playlist.tracks.length, 0);
}

export function getLocalPlaylist(playlists: LocalPlaylist[], id: string): LocalPlaylist | null {
  return playlists.find((playlist) => playlist.id === id) || null;
}

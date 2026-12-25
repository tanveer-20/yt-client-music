import { useState } from 'react';
import { Play, Trash2 } from 'lucide-react';
import { useLocalPlaylists, type LocalPlaylist } from '@/library/store';
import { usePlayerStore } from '@/state/player';
import type { MediaItem } from '@/types';
import { Lockup } from './Lockups';
import { DeletePlaylistDialog, playlistPath, songCount } from './PlaylistDialogs';

/** A playlist made in Rem, as a cover: its first song's cover, or the neutral placeholder. */
function playlistItem(playlist: LocalPlaylist): MediaItem {
  return {
    id: playlist.id,
    kind: 'playlist',
    title: playlist.title,
    subtitle: songCount(playlist.tracks.length),
    artwork: playlist.tracks.find((track) => track.thumbnail)?.thumbnail,
  };
}

/** Playlists made in Rem as a grid of covers, each opening its own page. */
export function LocalPlaylistGrid({ playlists }: { playlists: LocalPlaylist[] }) {
  const remove = useLocalPlaylists((s) => s.remove);
  const playQueue = usePlayerStore((s) => s.playQueue);
  const [deleting, setDeleting] = useState<LocalPlaylist | null>(null);

  return (
    <>
      <ul className="playlist-grid">
        {playlists.map((playlist) => (
          <li key={playlist.id} className="playlist-cell">
            <Lockup item={playlistItem(playlist)} to={playlistPath(playlist.id)} label={`Open ${playlist.title}`} />
            {/* Siblings of the cover's button, laid over its corner, so no button sits inside another. */}
            <span className="playlist-cell-actions">
              {playlist.tracks.length > 0 && (
                <button
                  type="button"
                  className="icon-btn playlist-cell-play"
                  aria-label={`Play ${playlist.title}`}
                  onClick={() => playQueue(playlist.tracks, 0, playlist.title)}
                >
                  <Play size={16} fill="currentColor" strokeWidth={0} />
                </button>
              )}
              <button
                type="button"
                className="icon-btn playlist-cell-delete"
                aria-label={`Delete ${playlist.title}`}
                onClick={() => setDeleting(playlist)}
              >
                <Trash2 size={16} />
              </button>
            </span>
          </li>
        ))}
      </ul>
      {deleting && (
        <DeletePlaylistDialog
          playlist={deleting}
          onClose={() => setDeleting(null)}
          onDelete={() => remove(deleting.id)}
        />
      )}
    </>
  );
}

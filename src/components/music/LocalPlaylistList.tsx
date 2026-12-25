import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Play, Trash2 } from 'lucide-react';
import { useLocalPlaylists, type LocalPlaylist } from '@/library/store';
import { usePlayerStore } from '@/state/player';
import { Artwork } from '@/components/common/Artwork';
import { DeletePlaylistDialog, playlistPath, songCount } from './PlaylistDialogs';

/** Playlists made in Rem, each opening its own page. */
export function LocalPlaylistList({ playlists }: { playlists: LocalPlaylist[] }) {
  const remove = useLocalPlaylists((s) => s.remove);
  const playQueue = usePlayerStore((s) => s.playQueue);
  const [deleting, setDeleting] = useState<LocalPlaylist | null>(null);

  return (
    <div className="tracklist" role="list">
      {playlists.map((playlist) => (
        <div role="listitem" key={playlist.id}>
          <div className="track-row">
            <Link className="track-hit" to={playlistPath(playlist.id)} aria-label={`Open ${playlist.title}`} />
            <span className="track-art">
              <Artwork src={playlist.tracks[0]?.thumbnail} videoId={playlist.tracks[0]?.id} alt="" size={96} />
            </span>
            <span className="track-main">
              <span className="track-title">{playlist.title}</span>
              <span className="track-artist">
                {songCount(playlist.tracks.length)} · Updated {new Date(playlist.updatedAt).toLocaleDateString()}
              </span>
            </span>
            <span className="track-actions">
              {playlist.tracks.length > 0 && (
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Play ${playlist.title}`}
                  onClick={() => playQueue(playlist.tracks, 0, playlist.title)}
                >
                  <Play size={15} fill="currentColor" strokeWidth={0} />
                </button>
              )}
              <button
                type="button"
                className="icon-btn"
                aria-label={`Delete ${playlist.title}`}
                onClick={() => setDeleting(playlist)}
              >
                <Trash2 size={15} />
              </button>
            </span>
          </div>
        </div>
      ))}
      {deleting && (
        <DeletePlaylistDialog
          playlist={deleting}
          onClose={() => setDeleting(null)}
          onDelete={() => remove(deleting.id)}
        />
      )}
    </div>
  );
}

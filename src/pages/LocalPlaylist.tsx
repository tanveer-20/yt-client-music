import { useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowDown, ArrowUp, ListMusic, Pencil, Play, Shuffle, Trash2, X } from 'lucide-react';
import { getLocalPlaylist, useLocalPlaylists, type LocalPlaylist } from '@/library/store';
import { DetailHeader } from '@/components/music/DetailHeader';
import { DeletePlaylistDialog, RenamePlaylistDialog, songCount } from '@/components/music/PlaylistDialogs';
import { TrackList } from '@/components/music/TrackList';
import { Artwork } from '@/components/common/Artwork';
import { EmptyState } from '@/components/common/States';
import { formatLongTime } from '@/lib/format';
import { shuffle } from '@/lib/shuffle';
import { usePlayerStore } from '@/state/player';

export default function LocalPlaylistPage() {
  const { id = '' } = useParams();
  const playlist = useLocalPlaylists((s) => getLocalPlaylist(s.playlists, id));
  const remove = useLocalPlaylists((s) => s.remove);
  const playQueue = usePlayerStore((s) => s.playQueue);
  const navigate = useNavigate();
  const [editing, setEditing] = useState(false);
  const [dialog, setDialog] = useState<'rename' | 'delete' | null>(null);

  if (!playlist) {
    return (
      <div className="page">
        <EmptyState
          icon={<ListMusic size={30} />}
          title="Playlist not found"
          description="It was deleted, or it was made in another browser. Your playlists are kept in the browser you make them in."
          action={
            <Link to="/library?tab=playlists" className="primary-btn mt-2">
              Your playlists
            </Link>
          }
        />
      </div>
    );
  }

  const { tracks, title } = playlist;
  const total = tracks.reduce((sum, track) => sum + (track.duration || 0), 0);
  const deletePlaylist = async () => {
    // Leave first, or the page would flash "not found".
    await navigate('/library?tab=playlists', { replace: true });
    remove(id);
  };

  return (
    <div className="page">
      <DetailHeader
        kind="Your playlist"
        title={title}
        artwork={tracks.find((track) => track.thumbnail)?.thumbnail}
        meta={
          <>
            <span>{songCount(tracks.length)}</span>
            {total > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span>{formatLongTime(total)}</span>
              </>
            )}
          </>
        }
        actions={
          <>
            <button
              type="button"
              className="primary-btn"
              onClick={() => playQueue(tracks, 0, title)}
              disabled={!tracks.length}
            >
              <Play size={14} fill="currentColor" strokeWidth={0} /> Play
            </button>
            <button
              type="button"
              className="secondary-btn"
              onClick={() => playQueue(shuffle(tracks), 0, title)}
              disabled={!tracks.length}
            >
              <Shuffle size={14} /> Shuffle
            </button>
            {tracks.length > 0 && (
              <button
                type="button"
                className="secondary-btn"
                aria-pressed={editing}
                onClick={() => setEditing(!editing)}
              >
                {editing ? 'Done' : 'Edit songs'}
              </button>
            )}
            <button
              type="button"
              className="icon-btn lg"
              aria-label="Rename playlist"
              onClick={() => setDialog('rename')}
            >
              <Pencil size={17} />
            </button>
            <button
              type="button"
              className="icon-btn lg"
              aria-label="Delete playlist"
              onClick={() => setDialog('delete')}
            >
              <Trash2 size={17} />
            </button>
          </>
        }
      />

      {!tracks.length ? (
        <EmptyState
          icon={<ListMusic size={28} />}
          title="This playlist is empty"
          description="Open the “…” menu on any song and choose “Add to playlist”."
          action={
            <Link to="/search" className="secondary-btn mt-2">
              Find songs
            </Link>
          }
        />
      ) : editing ? (
        <EditableTracks playlist={playlist} />
      ) : (
        <TrackList tracks={tracks} label={title} showAlbum />
      )}

      {dialog === 'rename' && <RenamePlaylistDialog playlist={playlist} onClose={() => setDialog(null)} />}
      {dialog === 'delete' && (
        <DeletePlaylistDialog
          playlist={playlist}
          onClose={() => setDialog(null)}
          onDelete={() => void deletePlaylist()}
        />
      )}
    </div>
  );
}

/** The songs with buttons to reorder and remove them, in place of playing. */
function EditableTracks({ playlist: { id, tracks } }: { playlist: LocalPlaylist }) {
  const removeTrack = useLocalPlaylists((s) => s.removeTrack);
  const moveTrack = useLocalPlaylists((s) => s.moveTrack);
  const listRef = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState('');

  const move = (index: number, by: -1 | 1) => {
    if (!tracks[index + by]) return;
    moveTrack(id, tracks[index].id, by);
    setStatus(`${tracks[index].title} moved to ${index + by + 1} of ${tracks.length}`);
  };

  const remove = (index: number) => {
    // The pressed button goes away with its row; keep the keyboard in the list.
    const buttons = listRef.current?.querySelectorAll<HTMLElement>('[data-remove]');
    (buttons?.[index + 1] ?? buttons?.[index - 1])?.focus({ preventScroll: true });
    removeTrack(id, tracks[index].id);
    setStatus(`${tracks[index].title} removed`);
  };

  return (
    <>
      <div
        ref={listRef}
        className="tracklist"
        role="list"
        // Space presses these buttons; without this it would pause the music.
        onKeyDown={(event) => event.key === ' ' && event.stopPropagation()}
      >
        {tracks.map((track, index) => (
          <div role="listitem" key={track.id}>
            <div className="track-row">
              <span className="track-index hide-mobile" aria-hidden="true">
                {index + 1}
              </span>
              <span className="track-art">
                <Artwork src={track.thumbnail} videoId={track.id} alt="" size={96} />
              </span>
              <span className="track-main">
                <span className="track-title">{track.title}</span>
                <span className="track-artist">{track.artist}</span>
              </span>
              <span className="row pointer-events-auto!">
                <button
                  type="button"
                  className="icon-btn lg aria-disabled:opacity-35"
                  aria-label={`Move ${track.title} up`}
                  aria-disabled={index === 0}
                  onClick={() => move(index, -1)}
                >
                  <ArrowUp size={17} />
                </button>
                <button
                  type="button"
                  className="icon-btn lg aria-disabled:opacity-35"
                  aria-label={`Move ${track.title} down`}
                  aria-disabled={index === tracks.length - 1}
                  onClick={() => move(index, 1)}
                >
                  <ArrowDown size={17} />
                </button>
                <button
                  type="button"
                  data-remove
                  className="icon-btn lg"
                  aria-label={`Remove ${track.title} from playlist`}
                  onClick={() => remove(index)}
                >
                  <X size={17} />
                </button>
              </span>
            </div>
          </div>
        ))}
      </div>
      <span className="sr-only" role="status">
        {status}
      </span>
    </>
  );
}

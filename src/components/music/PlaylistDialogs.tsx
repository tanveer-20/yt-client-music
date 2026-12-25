import { useState } from 'react';
import { Check, ListMusic } from 'lucide-react';
import { useLocalPlaylists, type LocalPlaylist } from '@/library/store';
import { useUIStore } from '@/state/ui';
import { Dialog } from '@/components/common/Dialog';
import type { Track } from '@/types';

export const playlistPath = (id: string) => `/library/playlist/${encodeURIComponent(id)}`;
export const songCount = (n: number) => `${n} song${n === 1 ? '' : 's'}`;

interface NameFormProps {
  initial?: string;
  submitLabel: string;
  onSubmit: (title: string) => void;
}

function NameForm({ initial = '', submitLabel, onSubmit }: NameFormProps) {
  const [title, setTitle] = useState(initial);
  return (
    <form
      className="flex gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (title.trim()) onSubmit(title);
      }}
    >
      <input
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        placeholder="Playlist name"
        aria-label="Playlist name"
        className="grow rounded-lg border border-[var(--labelDivider)] bg-transparent px-3 py-2 t-body outline-none focus:border-[var(--keyColor)]"
      />
      <button type="submit" className="primary-btn" disabled={!title.trim()}>
        {submitLabel}
      </button>
    </form>
  );
}

export function AddToPlaylistDialog({ track, onClose }: { track: Track; onClose: () => void }) {
  const playlists = useLocalPlaylists((s) => s.playlists);
  const create = useLocalPlaylists((s) => s.create);
  const addTrack = useLocalPlaylists((s) => s.addTrack);
  const showNotice = useUIStore((s) => s.showNotice);

  const add = (playlist: LocalPlaylist | null, close: () => void) => {
    if (!playlist) return;
    addTrack(playlist.id, track);
    showNotice(`Added to ${playlist.title}.`, { label: 'Open', to: playlistPath(playlist.id) });
    close();
  };

  return (
    <Dialog title={`Add “${track.title}” to a playlist`} onClose={onClose}>
      {(close) => (
        <>
          {playlists.length > 0 && (
            <ul className="scroll-area -mx-2 mb-4 max-h-[40vh]" aria-label="Your playlists">
              {playlists.map((playlist) => {
                const added = playlist.tracks.some((item) => item.id === track.id);
                return (
                  <li key={playlist.id}>
                    <button
                      type="button"
                      disabled={added}
                      onClick={() => add(playlist, close)}
                      className="flex min-h-11 w-full items-center gap-3 rounded-md px-2 py-1.5 text-left enabled:hover:bg-[var(--tracklistHoverColor)]"
                    >
                      {added ? (
                        <Check size={17} className="shrink-0 text-[var(--keyColor)]" />
                      ) : (
                        <ListMusic size={17} className="shrink-0" />
                      )}
                      <span className="track-main">
                        <span className="track-title">{playlist.title}</span>
                        <span className="track-artist">
                          {added ? 'Already in this playlist' : songCount(playlist.tracks.length)}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <h3 className="t-callout-em t-secondary mb-2">New playlist</h3>
          <NameForm submitLabel="Create" onSubmit={(title) => add(create(title), close)} />
        </>
      )}
    </Dialog>
  );
}

export function NewPlaylistDialog({ onClose, onCreate }: { onClose: () => void; onCreate: (id: string) => void }) {
  const create = useLocalPlaylists((s) => s.create);
  return (
    <Dialog title="New playlist" onClose={onClose}>
      {(close) => (
        <NameForm
          submitLabel="Create"
          onSubmit={(title) => {
            const playlist = create(title);
            close();
            if (playlist) onCreate(playlist.id);
          }}
        />
      )}
    </Dialog>
  );
}

export function RenamePlaylistDialog({ playlist, onClose }: { playlist: LocalPlaylist; onClose: () => void }) {
  const rename = useLocalPlaylists((s) => s.rename);
  return (
    <Dialog title="Rename playlist" onClose={onClose}>
      {(close) => (
        <NameForm
          initial={playlist.title}
          submitLabel="Save"
          onSubmit={(title) => {
            rename(playlist.id, title);
            close();
          }}
        />
      )}
    </Dialog>
  );
}

interface DeletePlaylistDialogProps {
  playlist: LocalPlaylist;
  onClose: () => void;
  onDelete: () => void;
}

export function DeletePlaylistDialog({ playlist, onClose, onDelete }: DeletePlaylistDialogProps) {
  return (
    <Dialog title={`Delete “${playlist.title}”?`} onClose={onClose}>
      {(close) => (
        <>
          <p className="t-body-reduced t-secondary mb-4">
            The playlist and its {songCount(playlist.tracks.length)} will be removed from this browser. This can’t be
            undone.
          </p>
          <div className="row gap-2 justify-end">
            <button type="button" className="secondary-btn" onClick={close}>
              Cancel
            </button>
            <button
              type="button"
              className="primary-btn"
              onClick={() => {
                close();
                onDelete();
              }}
            >
              Delete
            </button>
          </div>
        </>
      )}
    </Dialog>
  );
}

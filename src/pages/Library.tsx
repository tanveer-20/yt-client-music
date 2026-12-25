import { useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Clock3, Heart, ListMusic, Play, Plus, Shuffle } from 'lucide-react';
import { useLocalPlaylists } from '@/library/store';
import { useLibraryStore } from '@/state/library';
import { usePlayerStore } from '@/state/player';
import { LocalPlaylistGrid } from '@/components/music/LocalPlaylistGrid';
import { NewPlaylistDialog, playlistPath } from '@/components/music/PlaylistDialogs';
import { TrackList } from '@/components/music/TrackList';
import { SegmentedControl } from '@/components/common/SegmentedControl';
import { EmptyState } from '@/components/common/States';
import { formatLongTime } from '@/lib/format';
import { shuffle } from '@/lib/shuffle';
import type { Track } from '@/types';

type Tab = 'playlists' | 'liked' | 'recent' | 'all';

/** Songs shown per list on the All tab. */
const PREVIEW_SONGS = 6;

/** Playlist covers shown on the All tab: fills two, three, four or six columns evenly. */
const PREVIEW_PLAYLISTS = 12;

function TrackSection({
  title,
  icon,
  tracks,
  label,
  allPath,
}: {
  title: string;
  icon: React.ReactNode;
  tracks: Track[];
  label: string;
  /** Where the full list is. Set it to show only the first few songs here. */
  allPath?: string;
}) {
  const playQueue = usePlayerStore((s) => s.playQueue);
  const shortened = Boolean(allPath) && tracks.length > PREVIEW_SONGS;

  return (
    <section>
      <div className="shelf-head">
        <h2 className="shelf-title">{title}</h2>
        {tracks.length > 0 && (
          <div className="row gap-2">
            <button
              type="button"
              className="secondary-btn"
              onClick={() => playQueue(tracks, 0, label)}
            >
              <Play size={16} fill="currentColor" strokeWidth={0} /> Play
            </button>
            <button
              type="button"
              className="secondary-btn"
              onClick={() => playQueue(shuffle(tracks), 0, label)}
            >
              <Shuffle size={16} /> Shuffle
            </button>
          </div>
        )}
      </div>
      {tracks.length > 0 ? (
        <>
          <TrackList tracks={shortened ? tracks.slice(0, PREVIEW_SONGS) : tracks} label={label} showAlbum />
          {shortened && (
            <Link to={allPath!} className="secondary-btn mt-3">
              See all {tracks.length} songs
            </Link>
          )}
        </>
      ) : (
        <EmptyState
          icon={icon}
          title={`No ${title.toLowerCase()} yet`}
          description={
            title.toLowerCase().startsWith('favourite')
              ? 'Tap the heart on any song to keep it here.'
              : 'Songs you play will appear here.'
          }
        />
      )}
    </section>
  );
}

function PlaylistSection({ allPath }: { allPath?: string }) {
  const playlists = useLocalPlaylists((s) => s.playlists);
  const shortened = Boolean(allPath) && playlists.length > PREVIEW_PLAYLISTS;
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);
  const icon = <ListMusic size={30} />;

  return (
    <section>
      <div className="shelf-head">
        <h2 className="shelf-title">Your playlists</h2>
        <button type="button" className="secondary-btn" onClick={() => setCreating(true)}>
          <Plus size={17} /> New playlist
        </button>
      </div>
      {playlists.length > 0 ? (
        <>
          <LocalPlaylistGrid playlists={shortened ? playlists.slice(0, PREVIEW_PLAYLISTS) : playlists} />
          {shortened && (
            <Link to={allPath!} className="secondary-btn mt-5">
              See all {playlists.length} playlists
            </Link>
          )}
        </>
      ) : (
        <EmptyState
          icon={icon}
          title="No playlists yet"
          description="Make one here, or from the “…” menu on any song."
        />
      )}
      {creating && (
        <NewPlaylistDialog onClose={() => setCreating(false)} onCreate={(id) => navigate(playlistPath(id))} />
      )}
    </section>
  );
}

export default function LibraryPage() {
  const [params, setParams] = useSearchParams();
  const raw = params.get('tab');
  const tab: Tab = raw === 'playlists' || raw === 'liked' || raw === 'recent' ? raw : 'all';
  const liked = useLibraryStore((s) => s.liked);
  const recent = useLibraryStore((s) => s.recent);

  // Lists ease in when you switch tabs, not when the page first opens.
  const firstTab = useRef(tab);
  const switched = useRef(false);
  if (tab !== firstTab.current) switched.current = true;

  const totalSeconds = [...liked, ...recent].reduce((sum, track) => sum + (track.duration || 0), 0);

  const tabs: Array<{ id: Tab; label: string }> = [
    { id: 'all', label: 'All' },
    { id: 'playlists', label: 'Playlists' },
    { id: 'liked', label: 'Favourites' },
    { id: 'recent', label: 'Recent' },
  ];

  return (
    <div className="page">
      <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title">Library</h1>
          <p className="library-facts">
            <span>
              {liked.length} favourite{liked.length === 1 ? '' : 's'}
            </span>
            <span>{recent.length} recent</span>
            <span>{formatLongTime(totalSeconds)} of listening</span>
          </p>
        </div>
        <SegmentedControl
          label="Show"
          options={tabs}
          value={tab}
          onChange={(id) => setParams(id === 'all' ? {} : { tab: id }, { replace: true })}
        />
      </header>

      <div key={tab} className={`flex flex-col gap-10${switched.current ? ' swap-in' : ''}`}>
        {(tab === 'all' || tab === 'playlists') && (
          <PlaylistSection allPath={tab === 'all' ? '/library?tab=playlists' : undefined} />
        )}

        {(tab === 'all' || tab === 'liked') && (
          <TrackSection
            title="Favourites"
            icon={<Heart size={30} />}
            tracks={liked}
            label="Favourites"
            allPath={tab === 'all' ? '/library?tab=liked' : undefined}
          />
        )}

        {(tab === 'all' || tab === 'recent') && (
          <TrackSection
            title="Recently played"
            icon={<Clock3 size={30} />}
            tracks={recent}
            label="Recently played"
            allPath={tab === 'all' ? '/library?tab=recent' : undefined}
          />
        )}
      </div>

      {liked.length === 0 && recent.length === 0 && (
        <div className="mt-6">
          <Link to="/" className="primary-btn">
            Browse music
          </Link>
        </div>
      )}
    </div>
  );
}

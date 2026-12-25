import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { homeQuery, picksQuery } from '@/data/music/queries';
import { mergePicks, pickItem, pickSeeds } from '@/library/picks';
import { readSearchHistory } from '@/library/searchHistory';
import { NowStage } from '@/components/music/NowStage';
import { ShelfView } from '@/components/music/ShelfView';
import { ShelfSkeleton } from '@/components/common/Skeletons';
import { EmptyState, ErrorState } from '@/components/common/States';
import { checkHealth } from '@/data/music/api';
import { usePlayerStore } from '@/state/player';
import { useLibraryStore } from '@/state/library';
import { useMemo, useState } from 'react';

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 5) return 'Good night';
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

export default function HomePage() {
  const playing = usePlayerStore((s) => Boolean(s.currentTrack));
  const played = useLibraryStore((s) => s.recent.length > 0);
  const hasSong = playing || played;
  const { data, isLoading, isError, error, refetch } = useQuery(homeQuery());

  // Your own picks lead when there is history to go on; without any, Home is
  // YouTube Music's feed alone, as before.
  const recent = useLibraryStore((s) => s.recent);
  const liked = useLibraryStore((s) => s.liked);
  // Seeds are taken once per visit. Recomputing them on every play changed
  // the query each time a song started, so the shelf never finished loading.
  const [seeds] = useState(() => pickSeeds(readSearchHistory(), recent, liked));
  const exclude = useMemo(() => recent.slice(0, 20).map((track) => track.id), [recent]);
  const picks = useQuery(picksQuery(seeds));
  const picked = useMemo(() => (picks.data ? mergePicks(picks.data, exclude) : []), [picks.data, exclude]);
  const pickShelf = picked.length >= 4 ? { title: 'Picked for you', items: picked.map(pickItem) } : null;

  return (
    <div className="page">
      {hasSong ? (
        <NowStage />
      ) : (
        <h1 className="page-title">{greeting()}</h1>
      )}

      {pickShelf ? <ShelfView shelf={pickShelf} /> : picks.isLoading && seeds.length > 0 ? <ShelfSkeleton /> : null}

      {isLoading ? (
        <>
          <ShelfSkeleton />
          <ShelfSkeleton />
        </>
      ) : isError ? (
        <ErrorState
          message={
            error instanceof Error && error.message.includes('JSON')
              ? 'The Rem server is not reachable. Start it with npm run server.'
              : error instanceof Error
                ? error.message
                : 'Could not load your home feed.'
          }
          onRetry={() => void refetch()}
        >
          <button type="button" className="secondary-btn" onClick={() => void checkHealth()}>
            Check server
          </button>
        </ErrorState>
      ) : data?.shelves.length ? (
        data.shelves.map((shelf) => <ShelfView key={shelf.title} shelf={shelf} />)
      ) : (
        <EmptyState
          title="Nothing to browse right now"
          description="Search for a song, artist or album to start listening."
          action={
            <Link to="/search" className="primary-btn">
              Search
            </Link>
          }
        />
      )}
    </div>
  );
}

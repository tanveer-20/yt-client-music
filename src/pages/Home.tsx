import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { homeQuery } from '@/data/music/queries';
import { NowStage } from '@/components/music/NowStage';
import { ShelfView } from '@/components/music/ShelfView';
import { ShelfSkeleton } from '@/components/common/Skeletons';
import { EmptyState, ErrorState } from '@/components/common/States';
import { checkHealth } from '@/data/music/api';
import { usePlayerStore } from '@/state/player';
import { useLibraryStore } from '@/state/library';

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

  return (
    <div className="page">
      {hasSong ? (
        <NowStage />
      ) : (
        <h1 className="page-title">{greeting()}</h1>
      )}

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

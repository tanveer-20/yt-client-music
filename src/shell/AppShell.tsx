import { useEffect, useRef } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { TopNav } from './TopNav';
import { TabBar } from './TabBar';
import { NoticeToast } from './NoticeToast';
import { PlayerBar } from './PlayerBar';
import { FullScreenPlayer } from './FullScreenPlayer';
import { UpNext } from './UpNext';
import { LyricsPanel } from './LyricsPanel';
import { useLibraryStore } from '@/state/library';
import { CoverAccent } from './CoverAccent';
import { useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts';
import { useReplayRecorder } from '@/replay/useReplayRecorder';
import { startDiscordPresence } from '@/data/integrations/discordPresence';
import { usePlayerStore } from '@/state/player';
import { ErrorBoundary } from '@/components/common/ErrorBoundary';

export function AppShell() {
  const location = useLocation();
  const scrollRef = useRef<HTMLDivElement>(null);
  const current = usePlayerStore((s) => s.currentTrack);
  const fillArtwork = useLibraryStore((s) => s.fillArtwork);

  useKeyboardShortcuts();

  // Songs saved before they had a cover pick it up when they play.
  useEffect(() => {
    if (current?.thumbnail) fillArtwork(current.id, current.thumbnail);
  }, [current?.id, current?.thumbnail, fillArtwork]);
  useReplayRecorder();

  useEffect(() => startDiscordPresence(), []);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [location.pathname, location.search]);

  // The first page shows at once; pages you move to after it ease in.
  const firstPath = useRef(location.pathname);
  const movedOn = useRef(false);
  if (location.pathname !== firstPath.current) movedOn.current = true;
  const navigated = movedOn.current;

  return (
    <div className="app-shell">
      <div className="status-edge" aria-hidden="true" />
      <CoverAccent />
      <TopNav />

      <main ref={scrollRef} className="page-scroll scroll-area" id="main-scroll">
        <ErrorBoundary>
          <div key={location.pathname} className="route-view" data-enter={navigated ? 'true' : undefined}>
            <Outlet />
          </div>
        </ErrorBoundary>
      </main>

      <PlayerBar />
      <TabBar />
      <NoticeToast />
      <UpNext />
      <LyricsPanel />
      <FullScreenPlayer />
    </div>
  );
}

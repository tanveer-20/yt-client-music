import { useEffect, useRef } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { MobileTopBar } from './MobileTopBar';
import { TabBar } from './TabBar';
import { NoticeToast } from './NoticeToast';
import { PlayerBar } from './PlayerBar';
import { FullScreenPlayer } from './FullScreenPlayer';
import { UpNext } from './UpNext';
import { LyricsPanel } from './LyricsPanel';
import { useLibraryStore } from '@/state/library';
import { MeshBackdrop } from './MeshBackdrop';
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

  return (
    <div className="app-shell">
      <MeshBackdrop />
      <Sidebar />

      <div className="main-column">
        <MobileTopBar />
        <main ref={scrollRef} className="page-scroll scroll-area" id="main-scroll">
          <ErrorBoundary>
            <Outlet />
          </ErrorBoundary>
        </main>
      </div>

      <PlayerBar />
      <TabBar />
      <NoticeToast />
      <UpNext />
      <LyricsPanel />
      <FullScreenPlayer />
    </div>
  );
}

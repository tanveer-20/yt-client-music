import { useEffect, useRef, useState } from 'react';
import { usePresence } from '@/hooks/usePresence';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import {
  Disc3,
  Heart,
  HeartOff,
  ListMusic,
  ListPlus,
  MoreHorizontal,
  Play,
  SquarePlus,
  UserRound,
} from 'lucide-react';
import type { Track } from '@/types';
import { usePlayerStore } from '@/state/player';
import { useLibraryStore } from '@/state/library';
import { AddToPlaylistDialog } from './PlaylistDialogs';

interface TrackMenuProps {
  track: Track;
  className?: string;
}

interface MenuPos {
  x: number;
  y: number;
  above?: boolean;
}

const MENU_WIDTH = 236;
const MENU_HEIGHT = 330;

export function TrackMenu({ track, className = '' }: TrackMenuProps) {
  const [pos, setPos] = useState<MenuPos | null>(null);
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const presence = usePresence(open, 140);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const playQueue = usePlayerStore((s) => s.playQueue);
  const playNext = usePlayerStore((s) => s.playNext);
  const enqueue = usePlayerStore((s) => s.enqueue);
  const liked = useLibraryStore((s) => s.liked.some((t) => t.id === track.id));
  const toggleLike = useLibraryStore((s) => s.toggleLike);

  useEffect(() => {
    if (!open) return;
    menuRef.current?.querySelector('button')?.focus({ preventScroll: true });
    const close = () => setOpen(false);
    const onPointerDown = (event: MouseEvent) => {
      if (menuRef.current?.contains(event.target as Node)) return;
      if (buttonRef.current?.contains(event.target as Node)) return;
      close();
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('resize', close);
    window.addEventListener('scroll', close, true);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('resize', close);
      window.removeEventListener('scroll', close, true);
    };
  }, [open]);

  const openMenu = (event: React.MouseEvent) => {
    event.stopPropagation();
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    setOpen(true);
    setPos({
      x: Math.max(8, Math.min(rect.right - MENU_WIDTH, window.innerWidth - MENU_WIDTH - 8)),
      y:
        rect.bottom + MENU_HEIGHT > window.innerHeight
          ? Math.max(8, rect.top - MENU_HEIGHT - 4)
          : rect.bottom + 4,
      above: rect.bottom + MENU_HEIGHT > window.innerHeight,
    });
  };

  // The player's shortcuts must not hear keys pressed in the menu.
  const onMenuKeyDown = (event: React.KeyboardEvent) => {
    event.stopPropagation();
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (step) {
      event.preventDefault();
      const items = Array.from(menuRef.current!.querySelectorAll('button'));
      const at = items.indexOf(document.activeElement as HTMLButtonElement);
      items[(at + step + items.length) % items.length].focus();
    } else if (event.key === 'Escape' || event.key === 'Tab') {
      event.preventDefault();
      setOpen(false);
      buttonRef.current?.focus();
    }
  };

  const run = (action: () => void) => {
    setOpen(false);
    action();
  };

  const itemClass =
    'track-menu-item';

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className={`icon-btn ${className}`}
        onClick={openMenu}
        aria-label={`More options for ${track.title}`}
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <MoreHorizontal size={17} />
      </button>

      {presence.mounted &&
        pos &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            data-closing={presence.closing ? 'true' : undefined}
            data-above={pos.above ? 'true' : undefined}
            inert={presence.closing}
            className="track-menu"
            style={{ top: pos.y, left: pos.x, width: MENU_WIDTH }}
            onClick={(event) => event.stopPropagation()}
            onKeyDown={onMenuKeyDown}
          >
            <button
              type="button"
              role="menuitem"
              className={itemClass}
              onClick={() => run(() => playQueue([track], 0, track.title))}
            >
              <Play size={17} /> Play now
            </button>
            <button
              type="button"
              role="menuitem"
              className={itemClass}
              onClick={() => run(() => playNext(track))}
            >
              <ListPlus size={17} /> Play next
            </button>
            <button
              type="button"
              role="menuitem"
              className={itemClass}
              onClick={() => run(() => enqueue(track))}
            >
              <ListMusic size={17} /> Add to queue
            </button>
            <div className="track-menu-divider" />
            <button
              type="button"
              role="menuitem"
              className={itemClass}
              onClick={() => run(() => toggleLike(track))}
            >
              {liked ? <HeartOff size={17} /> : <Heart size={17} />}
              {liked ? 'Remove from favourites' : 'Add to favourites'}
            </button>
            <button
              type="button"
              role="menuitem"
              className={itemClass}
              onClick={() =>
                run(() => {
                  buttonRef.current?.focus(); // where focus returns when the dialog closes
                  setAdding(true);
                })
              }
            >
              <SquarePlus size={17} /> Add to playlist
            </button>
            {track.albumId && (
              <button
                type="button"
                role="menuitem"
                className={itemClass}
                onClick={() => run(() => navigate(`/album/${encodeURIComponent(track.albumId!)}`))}
              >
                <Disc3 size={17} /> Go to album
              </button>
            )}
            {track.artistId && (
              <button
                type="button"
                role="menuitem"
                className={itemClass}
                onClick={() => run(() => navigate(`/artist/${encodeURIComponent(track.artistId!)}`))}
              >
                <UserRound size={17} /> Go to artist
              </button>
            )}
          </div>,
          document.body
        )}
      {adding && <AddToPlaylistDialog track={track} onClose={() => setAdding(false)} />}
    </>
  );
}

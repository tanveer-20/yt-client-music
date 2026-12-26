import { useLayoutEffect, useRef } from 'react';
import type { Track } from '@/types';
import { usePlayerStore } from '@/state/player';
import { useLyrics } from '@/lyrics/useLyrics';
import { activeLine } from '@/lyrics/activeLine';

/**
 * The line being sung, with its neighbours, in the space between the cover and
 * the title on a phone. Shows nothing for a song without timed lyrics. A tap
 * opens the full lyrics.
 */
export function LiveLyrics({ track, onOpen }: { track: Track; onOpen: () => void }) {
  const { lyrics } = useLyrics(track);
  const lines = lyrics?.synced && lyrics.lines.length ? lyrics.lines : null;
  const active = usePlayerStore((s) => (lines ? activeLine(lines, s.progress) : -1));
  const boxRef = useRef<HTMLButtonElement>(null);
  const linesRef = useRef<HTMLSpanElement>(null);
  const placed = useRef(false);

  // Before the first line the opening one waits in the middle, still dimmed.
  const middle = Math.max(active, 0);
  useLayoutEffect(() => {
    const box = boxRef.current;
    const column = linesRef.current;
    if (!box || !column) return;
    const centre = () => {
      const line = column.children[middle] as HTMLElement | undefined;
      if (!line || !box.clientHeight) return;
      const y = box.clientHeight / 2 - line.offsetTop - line.offsetHeight / 2;
      // Start on the current line; only later lines are scrolled to.
      if (!placed.current) column.style.transition = 'none';
      column.style.transform = `translateY(${y}px)`;
      if (!placed.current) {
        void column.offsetHeight;
        column.style.transition = '';
        placed.current = true;
      }
    };
    centre();
    const observer = new ResizeObserver(centre);
    observer.observe(box);
    return () => observer.disconnect();
  }, [middle, lines]);

  if (!lines) return null;

  return (
    <button ref={boxRef} type="button" className="live-lyrics" aria-label="Open full lyrics" onClick={onOpen}>
      <span ref={linesRef} className="live-lines">
        {lines.map((line, index) => (
          <span key={`${line.time}:${index}`} className="live-line" data-active={index === active || undefined}>
            {line.text.trim() || '♪'}
          </span>
        ))}
      </span>
    </button>
  );
}

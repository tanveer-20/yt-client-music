import { useEffect, useRef } from 'react';
import { usePlayerStore } from '@/state/player';
import { useUIStore } from '@/state/ui';
import { accentVars, useArtworkTint } from '@/lib/tint';
import { videoThumbnail } from '@/lib/artwork';

/**
 * Gives the app its accent (seek bar, play button, the playing row, focus)
 * from the cover in front of you: the page's own cover on an album, artist or
 * playlist page, otherwise the song that is playing. Renders nothing.
 */
export function CoverAccent() {
  const thumbnail = usePlayerStore((s) => s.currentTrack?.thumbnail || videoThumbnail(s.currentTrack?.id));
  const pageLamp = useUIStore((s) => s.pageLamp);
  const tint = useArtworkTint(thumbnail);
  const color = pageLamp ?? tint.color;
  const applied = useRef<string[]>([]);

  const fullPlayer = useUIStore((s) => s.fullScreenOpen);

  // The accent fades across the whole app, which is too much work while covers
  // are being swiped in the full player, where it does not show. There it
  // changes in one step, once the swipe is over.
  useEffect(() => {
    const root = document.documentElement;
    const apply = () => {
      const vars = color ? accentVars(color) : {};
      for (const name of applied.current) if (!(name in vars)) root.style.removeProperty(name);
      for (const [name, value] of Object.entries(vars)) root.style.setProperty(name, value);
      applied.current = Object.keys(vars);
    };
    if (!fullPlayer) {
      delete root.dataset.fullPlayer;
      apply();
      return;
    }
    root.dataset.fullPlayer = 'true';
    const timer = window.setTimeout(apply, 700);
    return () => window.clearTimeout(timer);
  }, [color, fullPlayer]);

  return null;
}

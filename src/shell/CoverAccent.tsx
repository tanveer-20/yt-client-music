import { useEffect } from 'react';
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

  useEffect(() => {
    const root = document.documentElement;
    const vars = color ? accentVars(color) : null;
    if (vars) for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
    return () => {
      if (vars) for (const k of Object.keys(vars)) root.style.removeProperty(k);
    };
  }, [color]);

  return null;
}

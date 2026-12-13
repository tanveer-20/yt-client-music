import { usePlayerStore } from '@/state/player';
import { useUIStore } from '@/state/ui';
import { useEffect } from 'react';
import { accentVars, useArtworkTint } from '@/lib/tint';
import { videoThumbnail } from '@/lib/artwork';

/**
 * The room's lamp. The cover in front of you lights the room: on an album,
 * artist or playlist page that is the page's cover; elsewhere it is the song
 * that is playing. The colour crossfades slowly on every change (the --lamp
 * custom property is registered, so the gradient itself animates). With
 * neither, the room keeps its own warm brass light.
 */
export function MeshBackdrop() {
  const thumbnail = usePlayerStore((s) => s.currentTrack?.thumbnail || videoThumbnail(s.currentTrack?.id));
  const playing = usePlayerStore((s) => s.state === 'playing');
  const pageLamp = useUIStore((s) => s.pageLamp);
  const tint = useArtworkTint(thumbnail);
  const color = pageLamp ?? tint.color;

  // One colour lights the room: the accent (seek bar, play buttons, hearts,
  // the playing row, selection) takes the same cover colour as the lamp.
  useEffect(() => {
    const root = document.documentElement;
    const vars = color ? accentVars(color) : null;
    if (vars) for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
    return () => {
      if (vars) for (const k of Object.keys(vars)) root.style.removeProperty(k);
    };
  }, [color]);

  return (
    <div
      className="lamp"
      aria-hidden="true"
      data-lit={playing || pageLamp ? 'true' : undefined}
      style={color ? { ['--lamp' as string]: color } : undefined}
    />
  );
}

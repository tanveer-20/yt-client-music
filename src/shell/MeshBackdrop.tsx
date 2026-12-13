import { usePlayerStore } from '@/state/player';
import { useUIStore } from '@/state/ui';
import { useArtworkTint } from '@/lib/tint';

/**
 * The room's lamp. The cover in front of you lights the room: on an album,
 * artist or playlist page that is the page's cover; elsewhere it is the song
 * that is playing. The colour crossfades slowly on every change (the --lamp
 * custom property is registered, so the gradient itself animates). With
 * neither, the room keeps its own warm brass light.
 */
export function MeshBackdrop() {
  const thumbnail = usePlayerStore((s) => s.currentTrack?.thumbnail);
  const playing = usePlayerStore((s) => s.state === 'playing');
  const pageLamp = useUIStore((s) => s.pageLamp);
  const tint = useArtworkTint(thumbnail);
  const color = pageLamp ?? tint.color;

  return (
    <div
      className="lamp"
      aria-hidden="true"
      data-lit={playing || pageLamp ? 'true' : undefined}
      style={color ? { ['--lamp' as string]: color } : undefined}
    />
  );
}

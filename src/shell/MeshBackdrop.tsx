import { usePlayerStore } from '@/state/player';
import { useArtworkTint } from '@/lib/tint';

/**
 * The room's lamp. The cover that is playing casts its colour up from the
 * bottom of the window; on every track change the colour crossfades slowly
 * (the --lamp custom property is registered, so the gradient itself animates).
 * With nothing playing, the room keeps its own warm brass light.
 */
export function MeshBackdrop() {
  const thumbnail = usePlayerStore((s) => s.currentTrack?.thumbnail);
  const playing = usePlayerStore((s) => s.state === 'playing');
  const tint = useArtworkTint(thumbnail);

  return (
    <div
      className="lamp"
      aria-hidden="true"
      data-lit={playing ? 'true' : undefined}
      style={tint.color ? { ['--lamp' as string]: tint.color } : undefined}
    />
  );
}

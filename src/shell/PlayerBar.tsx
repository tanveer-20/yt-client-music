import { useRef } from 'react';
import {
  Heart,
  ListMusic,
  Loader2,
  Maximize2,
  Mic2,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
} from 'lucide-react';
import { Lens } from './Lens';
import { usePlayerStore } from '@/state/player';
import { useLibraryStore } from '@/state/library';
import { useUIStore } from '@/state/ui';
import { useScrubber } from '@/hooks/useScrubber';
import { useSwipe } from '@/hooks/useSwipe';
import { SPRINGS, springTo, stopSpring, VelocityTracker } from '@/lib/spring';
import { formatTime } from '@/lib/format';
import { Artwork } from '@/components/common/Artwork';
import { VolumeControl } from './VolumeControl';

export function PlayerBar() {
  const track = usePlayerStore((s) => s.currentTrack);
  const state = usePlayerStore((s) => s.state);
  const progress = usePlayerStore((s) => s.progress);
  const duration = usePlayerStore((s) => s.duration);
  const shuffle = usePlayerStore((s) => s.shuffle);
  const repeat = usePlayerStore((s) => s.repeat);
  const togglePlay = usePlayerStore((s) => s.togglePlay);
  const next = usePlayerStore((s) => s.next);
  const previous = usePlayerStore((s) => s.previous);
  const seek = usePlayerStore((s) => s.seek);
  const toggleShuffle = usePlayerStore((s) => s.toggleShuffle);
  const cycleRepeat = usePlayerStore((s) => s.cycleRepeat);
  const togglePanel = useUIStore((s) => s.togglePanel);
  const stageInView = useUIStore((s) => s.stageInView);
  const openFullScreen = useUIStore((s) => s.openFullScreen);
  const liked = useLibraryStore((s) => (track ? s.liked.some((t) => t.id === track.id) : false));
  const toggleLike = useLibraryStore((s) => s.toggleLike);

  const max = Math.max(duration || 0, 1);
  const scrubber = useScrubber(progress, seek);

  // On phones, swipe the mini player sideways to skip and up to open the
  // full player. The song follows the finger, then springs on.
  const trackRef = useRef<HTMLButtonElement>(null);
  const shift = useRef(0);
  const speed = useRef(new VelocityTracker());
  const follow = (dx: number) => {
    const el = trackRef.current;
    if (!el) return;
    if (shift.current === 0) {
      stopSpring(el);
      speed.current.reset();
    }
    shift.current = dx;
    speed.current.add(dx, 0);
    el.style.transition = 'none';
    el.style.translate = dx === 0 ? '' : `${dx}px 0`;
  };
  const settle = () => {
    const el = trackRef.current;
    const from = shift.current;
    shift.current = 0;
    if (!el || from === 0) return;
    void springTo(el, 'translate', (x) => `${x}px 0`, from, 0, speed.current.velocity().x, SPRINGS.snappy);
  };
  const skip = (direction: -1 | 1, change: () => void) => {
    const el = trackRef.current;
    const from = shift.current;
    const v = direction * Math.max(Math.abs(speed.current.velocity().x), 1000);
    shift.current = 0;
    if (!el) {
      change();
      return;
    }
    const width = el.offsetWidth;
    void springTo(el, 'translate', (x) => `${x}px 0`, from, direction * width, v, SPRINGS.quick);
    window.setTimeout(() => {
      change();
      void springTo(el, 'translate', (x) => `${x}px 0`, -direction * width * 0.5, 0, v * 0.5, SPRINGS.snappy);
    }, 150);
  };
  const [pillRef] = useSwipe<HTMLDivElement>(
    {
      onMove: (dx, dy) => {
        if (shift.current !== 0 || Math.abs(dx) > Math.abs(dy)) follow(dx);
      },
      onLeft: () => skip(-1, next),
      onRight: () => {
        if (usePlayerStore.getState().progress > 4) {
          settle();
          previous();
        } else {
          skip(1, previous);
        }
      },
      onUp: () => {
        settle();
        openFullScreen();
      },
      onDown: settle,
      onCancel: settle,
    },
    { distance: 50, ignore: 'input', claim: { sideways: true } }
  );

  if (!track) return null;

  const playing = state === 'playing';
  const loading = state === 'loading';

  return (
    <div className="player-dock" data-resting={stageInView || undefined}>
      <div ref={pillRef} className="player-pill glass" role="region" aria-label="Player" data-state={state}>
        <Lens />
        <button ref={trackRef} type="button" className="player-track" onClick={openFullScreen}>
          <span className="player-track-art">
            <Artwork src={track.thumbnail} videoId={track.id} alt="" size={96} />
          </span>
          <span className="player-track-meta">
            <span className="player-track-title">{track.title}</span>
            <span className="player-track-artist">{track.artist}</span>
          </span>
        </button>

        <div className="player-transport">
          <div className="player-center">
          <button
            type="button"
            className="player-btn player-optional"
            onClick={toggleShuffle}
            aria-label={shuffle ? 'Disable shuffle' : 'Enable shuffle'}
            aria-pressed={shuffle}
          >
            <Shuffle size={18} />
          </button>
          <button type="button" className="player-btn" onClick={previous} aria-label="Previous">
            <SkipBack size={20} fill="currentColor" strokeWidth={2} />
          </button>
          <button
            type="button"
            className="player-btn play"
            data-playing={playing || undefined}
            onClick={togglePlay}
            aria-label={playing ? 'Pause' : 'Play'}
          >
            {loading ? (
              <Loader2 size={19} className="animate-spin" />
            ) : playing ? (
              <Pause size={19} fill="currentColor" strokeWidth={0} />
            ) : (
              <Play size={19} fill="currentColor" strokeWidth={0} />
            )}
          </button>
          <button type="button" className="player-btn" onClick={() => next()} aria-label="Next">
            <SkipForward size={20} fill="currentColor" strokeWidth={2} />
          </button>
          <button
            type="button"
            className="player-btn player-optional"
            onClick={cycleRepeat}
            aria-label={`Repeat ${repeat}`}
            aria-pressed={repeat !== 'off'}
          >
            {repeat === 'one' ? <Repeat1 size={18} /> : <Repeat size={18} />}
          </button>
        </div>

        <div className="player-scrub">
          <span className="player-time">{formatTime(scrubber.value)}</span>
          <input
            type="range"
            className="slider"
            min={0}
            max={max}
            step={0.1}
            value={Math.min(scrubber.value, max)}
            aria-label="Seek"
            style={{ ['--fill' as string]: `${Math.min(100, (scrubber.value / max) * 100)}%` }}
            onPointerDown={scrubber.start}
            onChange={(event) => scrubber.change(Number(event.target.value))}
            onPointerUp={(event) => scrubber.end(Number(event.currentTarget.value))}
            onKeyUp={(event) => scrubber.end(Number(event.currentTarget.value))}
          />
          <span className="player-time">{duration > 0 ? formatTime(duration) : '–:––'}</span>
        </div>
        </div>

        <div className="player-right hide-mobile">
          <button
            type="button"
            className="player-btn"
            onClick={() => toggleLike(track)}
            aria-label={liked ? 'Remove from favourites' : 'Add to favourites'}
            aria-pressed={liked}
          >
            <Heart size={18} fill={liked ? 'currentColor' : 'none'} />
          </button>
          <VolumeControl />
          <button
            type="button"
            className="player-btn"
            onClick={() => togglePanel('lyrics')}
            aria-label="Lyrics"
          >
            <Mic2 size={18} />
          </button>
          <button
            type="button"
            className="player-btn"
            onClick={() => togglePanel('queue')}
            aria-label="Up next"
          >
            <ListMusic size={18} />
          </button>
          <button
            type="button"
            className="player-btn"
            onClick={openFullScreen}
            aria-label="Full-screen player"
          >
            <Maximize2 size={18} />
          </button>
        </div>

        <div className="player-mobile-controls show-mobile">
          <button
            type="button"
            className="player-btn play"
            data-playing={playing || undefined}
            onClick={togglePlay}
            aria-label={playing ? 'Pause' : 'Play'}
          >
            {loading ? (
              <Loader2 size={18} className="animate-spin" />
            ) : playing ? (
              <Pause size={18} fill="currentColor" strokeWidth={0} />
            ) : (
              <Play size={18} fill="currentColor" strokeWidth={0} />
            )}
          </button>
          <button type="button" className="player-btn" onClick={() => next()} aria-label="Next">
            <SkipForward size={20} fill="currentColor" strokeWidth={2} />
          </button>
        </div>

        <div className="player-mobile-scrub">
          <span style={{ transform: `scaleX(${Math.min(1, progress / max)})` }} />
        </div>
      </div>
    </div>
  );
}

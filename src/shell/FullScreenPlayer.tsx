import { useCallback, useRef } from 'react';
import { usePresence } from '@/hooks/usePresence';
import { ChevronDown, Heart, ListMusic, Loader2, Mic2, Pause, Play, Repeat, Repeat1, Shuffle, SkipBack, SkipForward } from 'lucide-react';
import { Link } from 'react-router-dom';
import { usePlayerStore } from '@/state/player';
import { useLibraryStore } from '@/state/library';
import { useUIStore } from '@/state/ui';
import { useScrubber } from '@/hooks/useScrubber';
import { useFocusTrap } from '@/hooks/useFocusTrap';
import { useSwipe } from '@/hooks/useSwipe';
import { videoThumbnail } from '@/lib/artwork';
import { formatTime } from '@/lib/format';
import { springTo, stopSpring, VelocityTracker } from '@/lib/spring';
import { StageLight, titleLength } from '@/components/music/Stage';
import { Artwork } from '@/components/common/Artwork';
import { VolumeControl } from './VolumeControl';

export function FullScreenPlayer() {
  const open = useUIStore((s) => s.fullScreenOpen);
  const close = useUIStore((s) => s.closeFullScreen);
  const panel = useUIStore((s) => s.panel);
  const togglePanel = useUIStore((s) => s.togglePanel);
  const rootRef = useRef<HTMLDivElement>(null);
  useFocusTrap(open, rootRef);

  const { mounted, closing } = usePresence(open, 300);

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
  const liked = useLibraryStore((s) => (track ? s.liked.some((t) => t.id === track.id) : false));
  const toggleLike = useLibraryStore((s) => s.toggleLike);

  const max = Math.max(duration || 0, 1);
  const scrubber = useScrubber(progress, seek);

  // Drag down anywhere (but the side panels, sliders and links) to shrink
  // the player. The sheet tracks the finger 1:1, then either springs back
  // with the finger's speed or carries that speed off the bottom.
  const sheetY = useRef(0);
  const sheetSpeed = useRef(new VelocityTracker());
  const dragTo = (dy: number) => {
    const el = rootRef.current;
    if (!el) return;
    if (sheetY.current === 0) {
      stopSpring(el);
      sheetSpeed.current.reset();
    }
    const y = Math.max(0, dy);
    sheetY.current = y;
    sheetSpeed.current.add(0, y);
    el.style.transition = 'none';
    el.style.transform = y > 0 ? `translateY(${y}px)` : '';
  };
  const settleSheet = () => {
    const el = rootRef.current;
    const from = sheetY.current;
    const speed = sheetSpeed.current.velocity().y;
    sheetY.current = 0;
    if (!el || from === 0) return;
    void springTo(el, 'transform', (y) => `translateY(${y}px)`, from, 0, speed);
  };
  const dismissSheet = () => {
    const el = rootRef.current;
    const from = sheetY.current;
    const speed = Math.max(sheetSpeed.current.velocity().y, 1400);
    sheetY.current = 0;
    if (el) {
      stopSpring(el);
      const travel = Math.max(window.innerHeight - from, 1);
      const duration = Math.min(280, Math.max(150, (travel / speed) * 1000 * 1.6));
      el.style.transition = 'none';
      el.style.transform = `translateY(${window.innerHeight}px)`;
      el.animate(
        [{ transform: `translateY(${from}px)` }, { transform: `translateY(${window.innerHeight}px)` }],
        { duration, easing: 'cubic-bezier(0.25, 0.6, 0.5, 1)' }
      );
    }
    close();
  };
  const [sheetRef] = useSwipe<HTMLDivElement>(
    {
      onMove: (dx, dy) => {
        if (dy > 0 && dy > Math.abs(dx)) dragTo(dy);
      },
      onDown: dismissSheet,
      onCancel: settleSheet,
      onLeft: settleSheet,
      onRight: settleSheet,
      onUp: settleSheet,
    },
    { distance: 110, ignore: 'input, .side-panel, .lyrics-scroll, a, .fs-art', claim: { down: true } }
  );

  // Swipe the cover sideways for the next or previous song. It follows the
  // finger, flies out in the swipe's direction and the next cover springs in.
  const artX = useRef(0);
  const artSpeed = useRef(new VelocityTracker());
  const nudgeArt = (dx: number) => {
    if (!art) return;
    if (artX.current === 0) {
      stopSpring(art);
      artSpeed.current.reset();
    }
    artX.current = dx;
    artSpeed.current.add(dx, 0);
    art.style.transition = 'none';
    art.style.translate = dx === 0 ? '' : `${dx}px 0`;
  };
  const settleArt = () => {
    const from = artX.current;
    const speed = artSpeed.current.velocity().x;
    artX.current = 0;
    if (!art || from === 0) return;
    void springTo(art, 'translate', (x) => `${x}px 0`, from, 0, speed);
  };
  const flingArt = (direction: -1 | 1, change: () => void) => {
    const from = artX.current;
    const speed = artSpeed.current.velocity().x;
    artX.current = 0;
    if (!art) {
      change();
      return;
    }
    stopSpring(art);
    const width = art.offsetWidth + 48;
    const out = art.animate(
      [
        { translate: `${from}px 0`, opacity: 1 },
        { translate: `${direction * width}px 0`, opacity: 0 },
      ],
      { duration: 150, easing: 'cubic-bezier(0.4, 0, 1, 1)', fill: 'forwards' }
    );
    void out.finished
      .catch(() => undefined)
      .then(() => {
        change();
        out.cancel();
        const entry = Math.abs(speed) > 0 ? Math.min(Math.abs(speed), 3000) * direction : 0;
        void springTo(art, 'translate', (x) => `${x}px 0`, -direction * width * 0.5, 0, entry, {
          stiffness: 320,
          damping: 30,
        });
      });
  };
  const [artRef, art] = useSwipe<HTMLDivElement>(
    {
      onMove: (dx, dy) => {
        if (Math.abs(dx) > Math.abs(dy)) nudgeArt(dx);
        else if (dy > 0) dragTo(dy);
      },
      onLeft: () => {
        settleSheet();
        flingArt(-1, next);
      },
      onRight: () => {
        settleSheet();
        // Early in a song, previous restarts it, so the cover stays put.
        if (usePlayerStore.getState().progress > 4) {
          settleArt();
          previous();
        } else {
          flingArt(1, previous);
        }
      },
      onDown: () => {
        settleArt();
        dismissSheet();
      },
      onUp: () => {
        settleArt();
        settleSheet();
      },
      onCancel: () => {
        settleArt();
        settleSheet();
      },
    },
    { distance: 60, claim: { down: true, sideways: true } }
  );
  const setRoot = useCallback(
    (node: HTMLDivElement | null) => {
      rootRef.current = node;
      sheetRef(node);
    },
    [sheetRef]
  );

  if (!mounted || !track) return null;

  const playing = state === 'playing';
  const loading = state === 'loading';
  return (
    <div
      ref={setRoot}
      className="fullscreen"
      data-panel={panel ?? undefined}
      data-paused={playing || loading ? undefined : 'true'}
      data-closing={closing ? 'true' : undefined}
      inert={closing}
      role="dialog"
      aria-modal="true"
      aria-label="Now playing"
    >
      <StageLight src={track.thumbnail || videoThumbnail(track.id)} />
      <div className="fullscreen-top">
        <button type="button" className="icon-btn" onClick={close} aria-label="Close player" data-autofocus>
          <ChevronDown size={26} />
        </button>
        <div aria-hidden="true" />
        <div className="row gap-1">
          <button
            type="button"
            className="icon-btn"
            onClick={() => togglePanel('lyrics')}
            aria-label="Lyrics"
            aria-pressed={panel === 'lyrics'}
          >
            <Mic2 size={21} />
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={() => togglePanel('queue')}
            aria-label="Up next"
            aria-pressed={panel === 'queue'}
          >
            <ListMusic size={22} />
          </button>
        </div>
      </div>

      <div className="fullscreen-body">
        <div className="fs-art" ref={artRef}>
          <Artwork src={track.thumbnail} videoId={track.id} alt={track.album || track.title} size={1024} eager />
        </div>

        <div className="fs-side">
          <div className="fs-head">
            <div className="min-w-0">
              <h2 className="fs-title m-0" data-length={titleLength(track.title)}>
                {track.title}
              </h2>
              <div className="fs-artist">
                {track.artistId ? (
                  <Link to={`/artist/${encodeURIComponent(track.artistId)}`} onClick={close}>
                    {track.artist}
                  </Link>
                ) : (
                  track.artist
                )}
              </div>
              {track.album && (
                <div className="fs-album">
                  {track.albumId ? (
                    <Link to={`/album/${encodeURIComponent(track.albumId)}`} onClick={close}>
                      {track.album}
                    </Link>
                  ) : (
                    track.album
                  )}
                </div>
              )}
            </div>
            <button
              type="button"
              className="player-btn"
              onClick={() => toggleLike(track)}
              aria-label={liked ? 'Remove from favourites' : 'Add to favourites'}
              aria-pressed={liked}
            >
              <Heart size={24} fill={liked ? 'currentColor' : 'none'} />
            </button>
          </div>

          <div>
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
            <div className="fs-times">
              <span>{formatTime(scrubber.value)}</span>
              <span>{formatTime(duration)}</span>
            </div>
          </div>

          <div className="fs-transport">
            <button
              type="button"
              className="player-btn"
              onClick={toggleShuffle}
              aria-label="Shuffle"
              aria-pressed={shuffle}
            >
              <Shuffle size={21} />
            </button>
            <button type="button" className="player-btn" onClick={previous} aria-label="Previous">
              <SkipBack size={30} fill="currentColor" strokeWidth={2} />
            </button>
            <button type="button" className="player-btn play" data-playing={playing || undefined} onClick={togglePlay} aria-label={playing ? 'Pause' : 'Play'}>
              {loading ? (
                <Loader2 size={36} className="animate-spin" />
              ) : playing ? (
                <Pause size={36} fill="currentColor" strokeWidth={0} />
              ) : (
                <Play size={36} fill="currentColor" strokeWidth={0} />
              )}
            </button>
            <button type="button" className="player-btn" onClick={() => next()} aria-label="Next">
              <SkipForward size={30} fill="currentColor" strokeWidth={2} />
            </button>
            <button
              type="button"
              className="player-btn"
              onClick={cycleRepeat}
              aria-label={`Repeat ${repeat}`}
              aria-pressed={repeat !== 'off'}
            >
              {repeat === 'one' ? <Repeat1 size={21} /> : <Repeat size={21} />}
            </button>
          </div>

          <div className="fs-foot hide-mobile">
            <VolumeControl />
          </div>
        </div>
      </div>
    </div>
  );
}

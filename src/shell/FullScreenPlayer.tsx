import { useCallback, useEffect, useRef, useState } from 'react';
import { usePresence } from '@/hooks/usePresence';
import { ChevronDown, Heart, ListMusic, Loader2, Mic2, Pause, Play, Repeat, Repeat1, Shuffle, SkipBack, SkipForward } from 'lucide-react';
import { Link } from 'react-router-dom';
import { usePlayerStore } from '@/state/player';
import { useLibraryStore } from '@/state/library';
import { useUIStore } from '@/state/ui';
import { useScrubber } from '@/hooks/useScrubber';
import { useFocusTrap } from '@/hooks/useFocusTrap';
import { useSwipe } from '@/hooks/useSwipe';
import { artwork as artworkUrl, videoThumbnail } from '@/lib/artwork';
import { formatTime } from '@/lib/format';
import { SPRINGS, springTo, stopSpring, VelocityTracker } from '@/lib/spring';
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

  // Load and decode the covers either side of this song while the player is
  // open, so a swipe lands on a ready picture instead of a blank one.
  const queue = usePlayerStore((s) => s.queue);
  const queueIndex = usePlayerStore((s) => s.queueIndex);
  useEffect(() => {
    if (!open) return;
    for (const neighbour of [queue[queueIndex + 1], queue[queueIndex - 1]]) {
      if (!neighbour) continue;
      const source = neighbour.thumbnail || videoThumbnail(neighbour.id);
      if (!source) continue;
      const img = new Image();
      img.referrerPolicy = 'no-referrer';
      img.decoding = 'async';
      img.src = artworkUrl(source, 1024);
      void img.decode().catch(() => {});
    }
  }, [open, queue, queueIndex]);

  const max = Math.max(duration || 0, 1);
  const scrubber = useScrubber(progress, seek);

  // Drag down anywhere (but the side panels, sliders and links) to shrink
  // the player. The sheet tracks the finger 1:1, then either springs back
  // with the finger's speed or carries that speed off the bottom.
  const [art, artRef] = useState<HTMLDivElement | null>(null);
  const artX = useRef(0);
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
    void springTo(el, 'transform', (y) => `translateY(${y}px)`, from, 0, speed, SPRINGS.smooth);
  };
  const dismissSheet = () => {
    const el = rootRef.current;
    const from = sheetY.current;
    const speed = Math.max(sheetSpeed.current.velocity().y, 900);
    sheetY.current = 0;
    if (el && from > 0) {
      // Carry the finger's speed off the bottom; the close animation then
      // has nothing left to move.
      void springTo(el, 'transform', (y) => `translateY(${y}px)`, from, window.innerHeight, speed, SPRINGS.quick);
    }
    close();
  };
  // One gesture for the whole player: down shrinks it, sideways skips. The
  // first direction a drag takes wins, so a skip never also shrinks it.
  const [sheetRef] = useSwipe<HTMLDivElement>(
    {
      onMove: (dx, dy) => {
        if (artX.current === 0 && sheetY.current === 0 && Math.hypot(dx, dy) < 10) return;
        if (artX.current !== 0 || (sheetY.current === 0 && Math.abs(dx) > Math.abs(dy))) nudgeArt(dx);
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
    {
      distance: 70,
      ignore: 'input, .side-panel, .lyrics-scroll, a',
      claim: { down: true, sideways: true },
    }
  );

  // Swipe the cover sideways for the next or previous song. It follows the
  // finger, flies out in the swipe's direction and the next cover springs in.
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
    void springTo(art, 'translate', (x) => `${x}px 0`, from, 0, speed, SPRINGS.snappy);
  };
  const flingArt = (direction: -1 | 1, change: () => void) => {
    const from = artX.current;
    const speed = artSpeed.current.velocity().x;
    artX.current = 0;
    if (!art) {
      change();
      return;
    }
    const width = art.offsetWidth + 48;
    // Out along the swipe with the finger's speed, then the next cover
    // comes in from the other side on a snappy spring.
    const outSpeed = direction * Math.max(Math.abs(speed), 1200);
    void springTo(art, 'translate', (x) => `${x}px 0`, from, direction * width, outSpeed, SPRINGS.quick);
    // The cover is off screen well before the spring settles, so switch then.
    window.setTimeout(() => {
      change();
      void springTo(art, 'translate', (x) => `${x}px 0`, -direction * width * 0.6, 0, outSpeed * 0.5, SPRINGS.snappy);
    }, 130);
  };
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

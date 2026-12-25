import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { Heart, Loader2, Mic2, Pause, Play, SkipForward } from 'lucide-react';
import { usePlayerStore } from '@/state/player';
import { useLibraryStore } from '@/state/library';
import { useUIStore } from '@/state/ui';
import { videoThumbnail } from '@/lib/artwork';
import { formatTime } from '@/lib/format';
import { Artwork } from '@/components/common/Artwork';
import { Stage } from './Stage';

const NEXT_SHOWN = 4;

/** What plays after the current song, inside the stage on wide windows. */
function NextUp() {
  const queue = usePlayerStore((s) => s.queue);
  const queueIndex = usePlayerStore((s) => s.queueIndex);
  const playAt = usePlayerStore((s) => s.playAt);
  const next = queue.slice(queueIndex + 1, queueIndex + 1 + NEXT_SHOWN);
  if (!next.length) return null;

  return (
    <section aria-label="Up next">
      <h2>Up next</h2>
      {next.map((track, offset) => {
        const index = queueIndex + 1 + offset;
        return (
          <div className="track-row" key={`${track.id}:${index}`}>
            <button
              type="button"
              className="track-hit"
              aria-label={`Play ${track.title} by ${track.artist}`}
              onClick={() => playAt(index)}
            />
            <span className="track-art">
              <Artwork src={track.thumbnail} videoId={track.id} alt="" size={96} />
            </span>
            <span className="track-main">
              <span className="track-title">{track.title}</span>
              <span className="track-artist">{track.artist}</span>
            </span>
            <span className="track-duration">{track.duration > 0 ? formatTime(track.duration) : ''}</span>
          </div>
        );
      })}
    </section>
  );
}

/**
 * Home's stage: the current song, or the last one you played when nothing is
 * loaded. Renders nothing for someone who has not played anything yet.
 */
export function NowStage() {
  const current = usePlayerStore((s) => s.currentTrack);
  const state = usePlayerStore((s) => s.state);
  const hasNext = usePlayerStore((s) => s.queueIndex < s.queue.length - 1);
  const togglePlay = usePlayerStore((s) => s.togglePlay);
  const next = usePlayerStore((s) => s.next);
  const playQueue = usePlayerStore((s) => s.playQueue);
  const recent = useLibraryStore((s) => s.recent);
  const togglePanel = useUIStore((s) => s.togglePanel);
  const openFullScreen = useUIStore((s) => s.openFullScreen);
  const setStageInView = useUIStore((s) => s.setStageInView);
  const track = current ?? recent[0];
  const liked = useLibraryStore((s) => (track ? s.liked.some((t) => t.id === track.id) : false));
  const toggleLike = useLibraryStore((s) => s.toggleLike);
  const rootRef = useRef<HTMLDivElement>(null);
  const shown = Boolean(track);

  // On phones the mini player rests while this stage is on screen.
  useEffect(() => {
    if (!shown || !rootRef.current?.firstElementChild) return;
    const observer = new IntersectionObserver(([entry]) => setStageInView(entry.isIntersecting), {
      threshold: 0.35,
    });
    observer.observe(rootRef.current.firstElementChild);
    return () => {
      observer.disconnect();
      setStageInView(false);
    };
  }, [shown, setStageInView]);

  if (!track) return null;

  const playing = Boolean(current) && state === 'playing';
  const loading = Boolean(current) && state === 'loading';

  return (
    <div ref={rootRef} style={{ display: 'contents' }}>
      <Stage
        title={track.title}
        artwork={track.thumbnail || videoThumbnail(track.id)}
        videoId={track.id}
        subtitle={
          track.artistId ? (
            <Link to={`/artist/${encodeURIComponent(track.artistId)}`}>{track.artist}</Link>
          ) : (
            <span>{track.artist}</span>
          )
        }
        facts={
          track.album &&
          (track.albumId ? (
            <Link to={`/album/${encodeURIComponent(track.albumId)}`}>{track.album}</Link>
          ) : (
            <span>{track.album}</span>
          ))
        }
        actions={
          <>
            <button
              type="button"
              className="stage-play"
              data-playing={playing || undefined}
              aria-label={playing ? `Pause ${track.title}` : `Play ${track.title}`}
              onClick={() => (current ? togglePlay() : playQueue(recent, 0, 'Recently played'))}
            >
              {loading ? (
                <Loader2 size={26} className="animate-spin" />
              ) : playing ? (
                <Pause size={26} fill="currentColor" strokeWidth={0} />
              ) : (
                <Play size={26} fill="currentColor" strokeWidth={0} />
              )}
            </button>
            {current && hasNext && (
              <button type="button" className="icon-btn" aria-label="Skip to the next song" onClick={() => next()}>
                <SkipForward size={24} fill="currentColor" strokeWidth={2} />
              </button>
            )}
            <button
              type="button"
              className="icon-btn"
              aria-label={liked ? `Remove ${track.title} from favourites` : `Add ${track.title} to favourites`}
              aria-pressed={liked}
              onClick={() => toggleLike(track)}
            >
              <Heart size={23} fill={liked ? 'currentColor' : 'none'} />
            </button>
            {current && (
              <button type="button" className="icon-btn" aria-label="Show lyrics" onClick={() => togglePanel('lyrics')}>
                <Mic2 size={22} />
              </button>
            )}
          </>
        }
        aside={current && hasNext ? <NextUp /> : undefined}
        onOpen={current ? openFullScreen : undefined}
        openLabel="Open the player"
      />
    </div>
  );
}

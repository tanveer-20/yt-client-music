import { useState } from 'react';
import { Music2 } from 'lucide-react';
import { artwork as artworkUrl, videoThumbnail } from '@/lib/artwork';

interface ArtworkProps {
  src?: string;
  alt: string;
  size?: number;
  className?: string;
  round?: boolean;
  eager?: boolean;
  /** Video id whose YouTube thumbnail stands in when there is no cover. */
  videoId?: string;
}

/** How many times a cover is retried before the placeholder is shown. */
const MAX_RETRIES = 2;

/**
 * Square artwork with a graceful placeholder when the image is missing.
 * Cover hosts occasionally refuse a burst of requests, so a failed load is
 * retried with a short back-off before giving up, and a new src starts fresh.
 */
export function Artwork({ src: cover, alt, size = 544, className = '', eager, videoId }: ArtworkProps) {
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [useThumb, setUseThumb] = useState(false);
  const thumb = videoThumbnail(videoId);

  // A new cover starts fresh. This resets during render, not in an effect:
  // an effect runs after the <img> mounts, and a cover already in the
  // browser cache has finished loading by then, so the reset would wipe
  // "loaded" and leave the placeholder over a loaded cover for good.
  const identity = `${cover ?? ''}|${videoId ?? ''}`;
  const [shown, setShown] = useState(identity);
  if (shown !== identity) {
    setShown(identity);
    setAttempt(0);
    setFailed(false);
    setLoaded(false);
    setUseThumb(false);
  }

  // Fall back to the video's own thumbnail when there is no cover, or the
  // cover keeps failing.
  const letterboxed = Boolean(thumb) && (!cover || useThumb);
  const src = letterboxed ? thumb : cover;

  if (!src || failed) {
    return (
      <div className={`artwork-fallback ${className}`} aria-hidden="true">
        <Music2 size={Math.max(16, Math.round(size / 8))} strokeWidth={1.5} />
      </div>
    );
  }

  const url = artworkUrl(src, size);

  // The placeholder sits underneath until the cover has actually loaded, so a
  // retry or a failure never exposes the browser's broken-image icon.
  return (
    <span className={`artwork-frame ${className}`}>
      {!loaded && (
        <span className="artwork-fallback" aria-hidden="true">
          <Music2 size={Math.max(16, Math.round(size / 8))} strokeWidth={1.5} />
        </span>
      )}
      <img
      key={`${url}#${attempt}`}
      src={attempt === 0 ? url : `${url}${url.includes('?') ? '&' : '?'}r=${attempt}`}
      alt={alt}
      data-loaded={loaded ? 'true' : undefined}
      data-letterboxed={letterboxed ? 'true' : undefined}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      // Google's image host answers a share of referred requests with 429,
      // which left covers blank. Covers need no referrer, so send none.
      referrerPolicy="no-referrer"
      draggable={false}
      ref={(img) => {
        // Cached covers can finish before React listens for "load".
        if (img?.complete && img.naturalWidth > 0) setLoaded(true);
      }}
      onLoad={() => setLoaded(true)}
      onError={() => {
        if (attempt >= MAX_RETRIES) {
          if (thumb && !letterboxed) {
            setUseThumb(true);
            setAttempt(0);
            return;
          }
          setFailed(true);
          return;
        }
        window.setTimeout(() => setAttempt((n) => n + 1), 500 * (attempt + 1));
      }}
      />
    </span>
  );
}

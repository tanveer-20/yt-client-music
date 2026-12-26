import { memo } from 'react';
import type { Track } from '@/types';
import { Artwork } from '@/components/common/Artwork';

interface Props {
  current: Track;
  before?: Track;
  after?: Track;
  /** False while a swipe back would restart the song, so the last cover stays out of sight. */
  canGoBack: boolean;
  stripRef: (el: HTMLDivElement | null) => void;
}

/**
 * This song's cover with its neighbours ready on either side, so a swipe pulls
 * in a picture that is already loaded. A cover keeps its element when it moves
 * to the middle, so changing song never reloads it.
 */
export const FullPlayerCovers = memo(function FullPlayerCovers({ current, before, after, canGoBack, stripRef }: Props) {
  const slides = [
    { track: before, offset: -1 },
    { track: current, offset: 0 },
    { track: after, offset: 1 },
  ];
  const seen = new Set([current.id]);
  return (
    <div className="fs-art">
      <div className="fs-strip" ref={stripRef}>
        {slides.map(({ track, offset }) => {
          if (!track) return null;
          // The same song can sit twice in a row in a queue.
          const key = offset !== 0 && seen.has(track.id) ? `${track.id}:${offset}` : track.id;
          seen.add(track.id);
          return (
            <div
              key={key}
              className="fs-slide"
              style={{ left: `${offset * 100}%`, visibility: offset < 0 && !canGoBack ? 'hidden' : undefined }}
              aria-hidden={offset !== 0 || undefined}
            >
              <Artwork
                src={track.thumbnail}
                videoId={track.id}
                alt={offset === 0 ? track.album || track.title : ''}
                size={1024}
                eager
              />
            </div>
          );
        })}
      </div>
    </div>
  );
});

import type { ReactNode } from 'react';
import { artwork as sizedArtwork } from '@/lib/artwork';
import { Artwork } from '@/components/common/Artwork';

/** Long titles are set smaller so they stay within a few lines. */
export function titleLength(title: string): 'long' | 'longest' | undefined {
  if (title.length > 48) return 'longest';
  if (title.length > 18) return 'long';
  return undefined;
}

/** The blurred cover that lights a stage. */
export function StageLight({ src }: { src?: string }) {
  return (
    <div className="stage-light" aria-hidden="true">
      {/* The fade sits outside the blur, so the blur is worked out once, not every frame. */}
      {src && (
        <span key={src} className="stage-light-cover">
          <img src={sizedArtwork(src, 64)} alt="" referrerPolicy="no-referrer" />
        </span>
      )}
    </div>
  );
}

interface StageProps {
  title: string;
  artwork?: string;
  /** Lets a song's cover fall back to its YouTube picture. */
  videoId?: string;
  round?: boolean;
  /** The line under the title: usually the artist. */
  subtitle?: ReactNode;
  /** Small facts, each its own element, spaced apart. */
  facts?: ReactNode;
  description?: string;
  actions?: ReactNode;
  /** Extra column on wide windows, such as what plays next. */
  aside?: ReactNode;
  /** Makes the whole stage a button, named by `openLabel`; its own links and buttons keep their actions. */
  onOpen?: () => void;
  openLabel?: string;
}

/** The full-width header of a page about one thing. Place it first in `.page`. */
export function Stage({
  title,
  artwork,
  videoId,
  round,
  subtitle,
  facts,
  description,
  actions,
  aside,
  onOpen,
  openLabel,
}: StageProps) {
  return (
    <header className="stage" data-openable={onOpen ? '' : undefined}>
      <StageLight src={artwork} />
      {onOpen && <button type="button" className="stage-hit" aria-label={openLabel} onClick={onOpen} />}
      <div className="stage-inner" data-aside={aside ? '' : undefined}>
        <div className={`stage-art ${round ? 'round' : ''}`}>
          <Artwork src={artwork} videoId={videoId} alt="" size={640} eager />
        </div>
        <div className="stage-meta">
          <h1 className="stage-title" data-length={titleLength(title)}>
            {title}
          </h1>
          {subtitle && <div className="stage-sub">{subtitle}</div>}
          {facts && <div className="stage-facts">{facts}</div>}
          {description && <p className="stage-desc">{description}</p>}
          {actions && <div className="stage-actions">{actions}</div>}
        </div>
        {aside && <div className="stage-aside">{aside}</div>}
      </div>
    </header>
  );
}

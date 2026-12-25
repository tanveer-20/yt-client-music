import type { ReactNode } from 'react';
import { usePageTint } from '@/hooks/usePageTint';
import { Stage } from './Stage';

interface DetailHeaderProps {
  kind: string;
  title: string;
  artwork?: string;
  round?: boolean;
  subtitle?: ReactNode;
  meta?: ReactNode;
  /** Longer prose, such as an artist bio, shown below the facts line. */
  description?: string;
  actions?: ReactNode;
}

/** The stage of an album, artist or playlist page; its cover sets the accent. */
export function DetailHeader({ kind, meta, artwork, ...stage }: DetailHeaderProps) {
  usePageTint(artwork);

  return (
    <Stage
      {...stage}
      artwork={artwork}
      facts={
        <>
          <span>{kind}</span>
          {meta}
        </>
      }
    />
  );
}

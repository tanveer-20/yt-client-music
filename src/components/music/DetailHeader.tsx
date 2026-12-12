import type { ReactNode } from 'react';
import { usePageTint } from '@/hooks/usePageTint';
import { Artwork } from '@/components/common/Artwork';

interface DetailHeaderProps {
  kind: string;
  title: string;
  artwork?: string;
  round?: boolean;
  subtitle?: ReactNode;
  meta?: ReactNode;
  actions?: ReactNode;
}

export function DetailHeader({
  kind,
  title,
  artwork,
  round,
  subtitle,
  meta,
  actions,
}: DetailHeaderProps) {
  usePageTint(artwork);

  return (
    <header className="detail-head" data-lit={artwork ? 'true' : undefined}>
      <div className={`detail-art ${round ? 'round' : ''}`}>
        <Artwork src={artwork} alt={title} size={544} eager />
      </div>
      <div className="detail-meta">
        <h1 className="detail-title">{title}</h1>
        {subtitle && <div className="detail-sub">{subtitle}</div>}
        <div className="detail-sub detail-facts">
          <span>{kind}</span>
          {meta && (
            <>
              <span aria-hidden="true">·</span>
              {meta}
            </>
          )}
        </div>
        {actions && <div className="detail-actions">{actions}</div>}
      </div>
    </header>
  );
}

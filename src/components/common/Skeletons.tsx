export function ShelfSkeleton({ cards = 6 }: { cards?: number }) {
  return (
    <div className="shelf" aria-hidden="true">
      <div className="shelf-head">
        <div className="skeleton" style={{ width: 160, height: 24 }} />
      </div>
      <div className="shelf-rail">
        {Array.from({ length: cards }).map((_, i) => (
          <div key={i} className="flex flex-col gap-2">
            <div className="skeleton" style={{ aspectRatio: '1', width: '100%' }} />
            <div className="skeleton" style={{ width: '82%', height: 12 }} />
            <div className="skeleton" style={{ width: '58%', height: 10 }} />
          </div>
        ))}
      </div>
    </div>
  );
}

/** Album, artist and playlist pages while they load: the stage, then song rows. */
export function DetailSkeleton() {
  return (
    <div className="page" aria-hidden="true">
      <div className="stage stage-skeleton">
        <div className="stage-inner">
          <div className="stage-art skeleton" />
          <div className="stage-meta">
            <div className="skeleton skeleton-stage-title" />
            <div className="skeleton skeleton-stage-sub" />
            <div className="stage-facts">
              <div className="skeleton skeleton-stage-fact" />
              <div className="skeleton skeleton-stage-fact" />
              <div className="skeleton skeleton-stage-fact" />
            </div>
            <div className="stage-actions">
              <div className="skeleton skeleton-stage-button" />
              <div className="skeleton skeleton-stage-button" />
            </div>
          </div>
        </div>
      </div>
      <div className="skeleton-rows">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="skeleton-row">
            <div className="skeleton skeleton-row-art" />
            <div className="skeleton-row-main">
              <div className="skeleton skeleton-row-title" style={{ width: `${55 - (i % 3) * 8}%` }} />
              <div className="skeleton skeleton-row-sub" style={{ width: `${32 - (i % 2) * 6}%` }} />
            </div>
            <div className="skeleton skeleton-row-time" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function ListSkeleton({ rows = 8 }: { rows?: number }) {
  return (
    <div className="flex flex-col gap-2" aria-hidden="true">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-center gap-3 px-2">
          <div className="skeleton" style={{ width: 40, height: 40 }} />
          <div className="flex flex-col gap-2 grow">
            <div className="skeleton" style={{ width: `${50 - (i % 3) * 7}%`, height: 12 }} />
            <div className="skeleton" style={{ width: '28%', height: 10 }} />
          </div>
        </div>
      ))}
    </div>
  );
}

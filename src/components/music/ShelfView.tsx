import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { Shelf } from '@/types';
import { Lockup } from './Lockups';

interface ShelfViewProps {
  shelf: Shelf;
  limit?: number;
}

/** A titled row of covers. Mouse users get buttons; touch and trackpads scroll. */
export function ShelfView({ shelf, limit }: ShelfViewProps) {
  const railRef = useRef<HTMLDivElement>(null);
  const [edge, setEdge] = useState({ start: true, end: true });
  const items = limit ? shelf.items.slice(0, limit) : shelf.items;

  useEffect(() => {
    const rail = railRef.current;
    if (!rail) return;
    const measure = () => {
      const start = rail.scrollLeft < 8;
      const end = rail.scrollLeft + rail.clientWidth > rail.scrollWidth - 8;
      setEdge((prev) => (prev.start === start && prev.end === end ? prev : { start, end }));
    };
    measure();
    rail.addEventListener('scroll', measure, { passive: true });
    const observer = new ResizeObserver(measure);
    observer.observe(rail);
    return () => {
      rail.removeEventListener('scroll', measure);
      observer.disconnect();
    };
  }, [items.length]);

  if (!items.length) return null;

  const page = (direction: 1 | -1) => {
    const rail = railRef.current;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    rail?.scrollBy({ left: direction * rail.clientWidth * 0.85, behavior: calm ? 'auto' : 'smooth' });
  };

  return (
    <section className="shelf" aria-label={shelf.title}>
      <div className="shelf-head">
        <h2 className="shelf-title">{shelf.title}</h2>
        {!(edge.start && edge.end) && (
          <div className="shelf-nav">
            <button
              type="button"
              className="icon-btn"
              aria-label={`Previous in ${shelf.title}`}
              disabled={edge.start}
              onClick={() => page(-1)}
            >
              <ChevronLeft size={21} />
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label={`Next in ${shelf.title}`}
              disabled={edge.end}
              onClick={() => page(1)}
            >
              <ChevronRight size={21} />
            </button>
          </div>
        )}
      </div>
      <div ref={railRef} className="shelf-rail" data-end={edge.end || undefined}>
        {items.map((item, index) => (
          <Lockup key={`${item.kind}:${item.id}`} item={item} eager={index < 4} />
        ))}
      </div>
    </section>
  );
}

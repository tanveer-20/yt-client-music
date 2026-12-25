import { useLayoutEffect, useRef, useState } from 'react';

interface SegmentedControlProps<T extends string> {
  /** Names the choice for screen readers. */
  label: string;
  options: Array<{ id: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
}

/**
 * One choice out of a few short ones, all visible at once. A filled pill
 * slides under the chosen option.
 */
export function SegmentedControl<T extends string>({ label, options, value, onChange }: SegmentedControlProps<T>) {
  const groupRef = useRef<HTMLDivElement>(null);
  const [pill, setPill] = useState<{ left: number; width: number } | null>(null);

  useLayoutEffect(() => {
    const group = groupRef.current;
    if (!group) return;
    const measure = () => {
      const chosen = group.querySelector<HTMLElement>('[aria-pressed="true"]');
      setPill(chosen ? { left: chosen.offsetLeft, width: chosen.offsetWidth } : null);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(group);
    return () => observer.disconnect();
  }, [value, options.length]);

  return (
    <div className="segments" role="group" aria-label={label} ref={groupRef} data-sliding={pill ? 'true' : undefined}>
      {pill && (
        <span
          className="segment-pill"
          aria-hidden="true"
          style={{ transform: `translateX(${pill.left}px)`, width: pill.width }}
        />
      )}
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          className="segment"
          aria-pressed={option.id === value}
          onClick={() => onChange(option.id)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

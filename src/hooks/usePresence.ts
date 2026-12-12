import { useEffect, useState } from 'react';

/**
 * Keep an element mounted for `exitMs` after `open` turns false, so it can play
 * an exit animation instead of vanishing. `closing` is true during that window;
 * style it with a `[data-closing='true']` rule. The timer (not animationend)
 * ends the window, so reduced motion, where no animation runs, still unmounts.
 */
export function usePresence(open: boolean, exitMs = 260): { mounted: boolean; closing: boolean } {
  const [mounted, setMounted] = useState(open);

  useEffect(() => {
    if (open) {
      setMounted(true);
      return;
    }
    const timer = window.setTimeout(() => setMounted(false), exitMs);
    return () => window.clearTimeout(timer);
  }, [open, exitMs]);

  return { mounted: mounted || open, closing: mounted && !open };
}

import { useEffect } from 'react';
import { useArtworkTint } from '@/lib/tint';
import { useUIStore } from '@/state/ui';

/**
 * Let a detail page's cover set the app's accent while the page is on screen
 * (CoverAccent reads `pageLamp`). Leaving hands it back to whatever is playing.
 */
export function usePageTint(url: string | undefined): void {
  const tint = useArtworkTint(url);
  const setPageLamp = useUIStore((s) => s.setPageLamp);

  useEffect(() => {
    setPageLamp(tint.color);
    return () => {
      setPageLamp(null);
    };
  }, [tint.color, setPageLamp]);
}

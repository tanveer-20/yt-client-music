import { useEffect } from 'react';
import { useArtworkTint } from '@/lib/tint';
import { useUIStore } from '@/state/ui';

/**
 * Let a detail page's cover light the room while it is on screen: the whole
 * backdrop takes the cover's colour (MeshBackdrop reads `pageLamp`), and the
 * header glow uses --page-lamp. Both reset when the page unmounts, handing
 * the room back to whatever is playing.
 */
export function usePageTint(url: string | undefined): void {
  const tint = useArtworkTint(url);
  const setPageLamp = useUIStore((s) => s.setPageLamp);

  useEffect(() => {
    const root = document.documentElement;
    if (tint.color) root.style.setProperty('--page-lamp', tint.color);
    setPageLamp(tint.color);
    return () => {
      root.style.removeProperty('--page-lamp');
      setPageLamp(null);
    };
  }, [tint.color, setPageLamp]);
}

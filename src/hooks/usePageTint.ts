import { useEffect } from 'react';
import { useArtworkTint } from '@/lib/tint';

/**
 * Let a detail page's cover cast its colour on the page header, the way a
 * sleeve on display catches the bar's light. The room itself stays walnut;
 * only the --page-lamp glow changes. Resets when the page unmounts.
 */
export function usePageTint(url: string | undefined): void {
  const tint = useArtworkTint(url);

  useEffect(() => {
    const root = document.documentElement;
    if (tint.color) root.style.setProperty('--page-lamp', tint.color);
    return () => {
      root.style.removeProperty('--page-lamp');
    };
  }, [tint.color]);
}

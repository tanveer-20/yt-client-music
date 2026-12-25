import { useEffect } from 'react';
import { useSettingsStore, type Theme } from '@/state/settings';

const THEME_COLOR = {
  light: '#f4f4f6',
  dark: '#101012',
  black: '#000000',
} as const;

function prefersDark(): boolean {
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

/** Apply a theme to the document. "system" follows the OS preference. */
export function applyTheme(theme: Theme): void {
  const black = theme === 'black';
  const dark = black || theme === 'dark' || (theme === 'system' && prefersDark());
  const root = document.documentElement;
  // Black is the dark theme with a pure black page: every dark rule still applies.
  root.dataset.theme = dark ? 'dark' : 'light';
  if (black) root.dataset.black = 'true';
  else delete root.dataset.black;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', black ? THEME_COLOR.black : dark ? THEME_COLOR.dark : THEME_COLOR.light);
}

/** Keep the document theme in sync with the stored setting and OS changes. */
export function useTheme(): void {
  const theme = useSettingsStore((state) => state.theme);

  useEffect(() => {
    applyTheme(theme);
    if (theme !== 'system') return;

    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => applyTheme('system');
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, [theme]);
}

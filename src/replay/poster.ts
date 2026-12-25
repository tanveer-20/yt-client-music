import type { ReplaySummary } from './types';

const FONT = '"Google Sans Flex Variable", system-ui, sans-serif';

/** The accent the page is using now, so the poster matches the app. */
function accent(): string {
  const value = getComputedStyle(document.documentElement).getPropertyValue('--keyColor').trim();
  return value || '#ff7a6b';
}

/**
 * Draws a square Replay poster in the Stage look (dark page, one accent, one
 * typeface) and downloads it as a PNG.
 */
export function downloadReplayPoster(summary: ReplaySummary, period: string): void {
  const size = 1080;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not draw the poster.');

  const key = accent();
  ctx.fillStyle = '#101012';
  ctx.fillRect(0, 0, size, size);

  // One soft light in the accent colour, like the stage.
  const glow = ctx.createRadialGradient(size * 0.85, size * 0.1, 0, size * 0.85, size * 0.1, size * 0.9);
  glow.addColorStop(0, `color-mix(in srgb, ${key} 45%, transparent)`);
  glow.addColorStop(1, 'transparent');
  ctx.fillStyle = glow;
  try {
    ctx.fillRect(0, 0, size, size);
  } catch {
    // Older canvases refuse color-mix; the plain page is fine.
  }

  const left = 80;
  ctx.fillStyle = '#f4f4f6';
  ctx.font = `700 44px ${FONT}`;
  ctx.fillText('Rem Replay', left, 130);

  ctx.fillStyle = '#f4f4f6ab';
  ctx.font = `500 32px ${FONT}`;
  ctx.fillText(period, left, 180);

  ctx.fillStyle = key;
  ctx.font = `800 180px ${FONT}`;
  ctx.fillText(Math.round(summary.seconds / 60).toLocaleString(), left, 380);

  ctx.fillStyle = '#f4f4f6';
  ctx.font = `600 40px ${FONT}`;
  ctx.fillText('minutes listened', left, 440);

  ctx.fillStyle = '#f4f4f6ab';
  ctx.font = `500 32px ${FONT}`;
  ctx.fillText(`${summary.plays.toLocaleString()} plays`, left, 510);
  ctx.fillText(`${summary.uniqueArtists.toLocaleString()} artists`, left + 360, 510);

  const column = (title: string, names: string[], x: number) => {
    ctx.fillStyle = '#f4f4f6ab';
    ctx.font = `600 30px ${FONT}`;
    ctx.fillText(title, x, 640);
    ctx.fillStyle = '#f4f4f6';
    ctx.font = `650 36px ${FONT}`;
    names.slice(0, 5).forEach((name, index) => {
      const text = `${index + 1}  ${name}`;
      const fitted = text.length > 22 ? `${text.slice(0, 21)}…` : text;
      ctx.fillText(fitted, x, 700 + index * 62);
    });
  };
  column('Top artists', summary.topArtists.map((item) => item.name), left);
  column('Top songs', summary.topTracks.map((item) => item.name), 560);

  const anchor = document.createElement('a');
  anchor.href = canvas.toDataURL('image/png');
  anchor.download = 'rem-replay-poster.png';
  anchor.click();
}

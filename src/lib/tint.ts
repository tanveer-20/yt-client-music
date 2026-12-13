import { useEffect, useState } from 'react';
import { artwork } from './artwork';

interface TintResult {
  color: string | null;
  isDark: boolean;
}

/**
 * Pick the colour a cover is "known by": the most prominent vivid hue, not
 * the average of every pixel (which turns almost every cover into brown or
 * grey). Pixels are grouped into hue buckets weighted by how colourful they
 * are; the heaviest bucket wins. A cover with no real colour (black and
 * white photography) gets a neutral grey. The result is lifted to a
 * lightness that reads as light against the dark room.
 */
export function dominantColor(data: ArrayLike<number>): TintResult | null {
  const BUCKETS = 24;
  const weight = new Array<number>(BUCKETS).fill(0);
  const sumR = new Array<number>(BUCKETS).fill(0);
  const sumG = new Array<number>(BUCKETS).fill(0);
  const sumB = new Array<number>(BUCKETS).fill(0);
  const count = new Array<number>(BUCKETS).fill(0);
  let grey = 0;
  let greySum = 0;
  let pixels = 0;

  for (let i = 0; i + 3 < data.length; i += 4) {
    if (data[i + 3] < 200) continue;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    pixels++;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const chroma = max - min;
    // Near-black, near-white and grey pixels carry no hue.
    if (max < 36 || chroma < 22) {
      grey++;
      greySum += (r + g + b) / 3;
      continue;
    }
    let hue: number;
    if (max === r) hue = ((g - b) / chroma + 6) % 6;
    else if (max === g) hue = (b - r) / chroma + 2;
    else hue = (r - g) / chroma + 4;
    const bucket = Math.min(BUCKETS - 1, Math.floor((hue / 6) * BUCKETS));
    const w = (chroma / 255) * (0.4 + max / 425);
    weight[bucket] += w;
    count[bucket]++;
    sumR[bucket] += r * w;
    sumG[bucket] += g * w;
    sumB[bucket] += b * w;
  }
  if (!pixels) return null;

  // Merge each bucket with its neighbours so a hue split across a boundary
  // still wins as one.
  let best = -1;
  let bestWeight = 0;
  for (let k = 0; k < BUCKETS; k++) {
    const w = weight[k] + 0.5 * (weight[(k + 1) % BUCKETS] + weight[(k + BUCKETS - 1) % BUCKETS]);
    if (w > bestWeight) {
      bestWeight = w;
      best = k;
    }
  }

  // Colour must cover a meaningful share of the cover, or it is a
  // monochrome sleeve with a stray accent.
  const near = (k: number) => count[k] + count[(k + 1) % BUCKETS] + count[(k + BUCKETS - 1) % BUCKETS];
  if (best < 0 || near(best) / pixels < 0.06) {
    const level = grey ? greySum / grey : 128;
    const v = Math.round(Math.min(200, Math.max(120, level)));
    const hex = toHex(v, v, v);
    return { color: hex, isDark: v < 128 };
  }

  // Average the winning hue with its neighbours, matching how it won.
  const ks = [best, (best + 1) % BUCKETS, (best + BUCKETS - 1) % BUCKETS];
  const wSum = ks.reduce((t, k) => t + weight[k], 0);
  const r = ks.reduce((t, k) => t + sumR[k], 0) / wSum;
  const g = ks.reduce((t, k) => t + sumG[k], 0) / wSum;
  const b = ks.reduce((t, k) => t + sumB[k], 0) / wSum;
  const [h, sat] = rgbToHsl(r, g, b);
  // A lamp: keep the hue, make it vivid enough to glow and light enough to
  // read on walnut.
  const [R, G, B] = hslToRgb(h, Math.min(0.85, Math.max(0.45, sat)), 0.58);
  return { color: toHex(R, G, B), isDark: false };
}

function toHex(r: number, g: number, b: number): string {
  return `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
  else if (max === g) h = ((b - r) / d + 2) / 6;
  else h = ((r - g) / d + 4) / 6;
  return [h, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const channel = (t: number) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return [channel(h + 1 / 3) * 255, channel(h) * 255, channel(h - 1 / 3) * 255];
}

/**
 * The app's accent, derived from a cover colour, as CSS custom properties
 * for both themes: a light, vivid tone that glows on the walnut room and a
 * deep one that reads on paper. Grey covers give a silver accent.
 */
export function accentVars(hex: string): Record<string, string> {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  const [h, sat] = rgbToHsl(r, g, b);
  const s = sat < 0.06 ? 0 : Math.min(0.8, Math.max(0.5, sat));
  const tone = (l: number) => {
    const [R, G, B] = hslToRgb(h, s, l);
    return { hex: toHex(R, G, B), rgb: `${Math.round(R)}, ${Math.round(G)}, ${Math.round(B)}` };
  };
  const dark = tone(0.66);
  const light = tone(0.36);
  return {
    '--art-key-dark': dark.hex,
    '--art-key-dark-rgb': dark.rgb,
    '--art-key-dark-rollover': tone(0.74).hex,
    '--art-key-dark-pressed': tone(0.58).hex,
    '--art-key-light': light.hex,
    '--art-key-light-rgb': light.rgb,
    '--art-key-light-rollover': tone(0.3).hex,
    '--art-key-light-pressed': tone(0.25).hex,
  };
}

/** Extract the colour a cover is known by, for the room's lamp. */
export function useArtworkTint(url: string | undefined): TintResult {
  const [result, setResult] = useState<TintResult>({ color: null, isDark: true });

  useEffect(() => {
    if (!url) {
      setResult({ color: null, isDark: true });
      return;
    }

    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';

    img.onload = () => {
      if (cancelled) return;
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 32;
        canvas.height = 32;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, 32, 32);
        const { data } = ctx.getImageData(0, 0, 32, 32);

        const picked = dominantColor(data);
        if (picked) setResult(picked);
      } catch {
        setResult({ color: null, isDark: true });
      }
    };

    img.onerror = () => {
      if (!cancelled) setResult({ color: null, isDark: true });
    };

    img.src = artwork(url, 64);
    return () => {
      cancelled = true;
    };
  }, [url]);

  return result;
}

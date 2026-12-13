import { describe, expect, it } from 'vitest';
import { dominantColor } from './tint';

/** Build RGBA pixel data from [r, g, b, count] runs. */
function pixels(...runs: Array<[number, number, number, number]>): number[] {
  const out: number[] = [];
  for (const [r, g, b, n] of runs) for (let i = 0; i < n; i++) out.push(r, g, b, 255);
  return out;
}

function hue(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  if (!d) return -1;
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return h * 60;
}

describe('dominantColor', () => {
  it('picks the vivid hue instead of averaging to brown', () => {
    // Mostly dark sleeve with a strong blue field: an average would be murky.
    const result = dominantColor(pixels([20, 18, 16, 600], [30, 80, 200, 300], [200, 190, 170, 124]));
    expect(result).not.toBeNull();
    expect(hue(result!.color!)).toBeGreaterThan(200);
    expect(hue(result!.color!)).toBeLessThan(240);
  });

  it('gives a black-and-white cover a neutral grey lamp', () => {
    const result = dominantColor(pixels([10, 10, 10, 500], [230, 230, 230, 300], [120, 122, 121, 224]));
    expect(result).not.toBeNull();
    expect(hue(result!.color!)).toBe(-1);
  });

  it('lets the larger colourful area win over a small bright accent', () => {
    const result = dominantColor(pixels([200, 40, 40, 600], [40, 200, 60, 80], [0, 0, 0, 344]));
    expect(hue(result!.color!)).toBeLessThan(20);
  });

  it('returns null for empty or fully transparent data', () => {
    expect(dominantColor([])).toBeNull();
    expect(dominantColor([255, 0, 0, 0])).toBeNull();
  });
});

import { describe, expect, it } from 'vitest';
import { activeLine } from './activeLine';

describe('activeLine', () => {
  const lines = [{ time: 1000 }, { time: 3000 }, { time: 3000 }, { time: 9000 }];
  it('is -1 before the first line', () => expect(activeLine(lines, 0.5)).toBe(-1));
  it('starts a line exactly on its time', () => expect(activeLine(lines, 1)).toBe(0));
  it('takes the last of lines that share a time', () => expect(activeLine(lines, 4)).toBe(2));
  it('stays on the last line to the end', () => expect(activeLine(lines, 500)).toBe(3));
  it('handles no lines', () => expect(activeLine([], 3)).toBe(-1));
});

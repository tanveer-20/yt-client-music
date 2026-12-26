/** The last line that has started at [seconds], or -1 before the first one. */
export function activeLine(lines: ReadonlyArray<{ time: number }>, seconds: number): number {
  const ms = seconds * 1000;
  let active = -1;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].time > ms) break;
    active = i;
  }
  return active;
}

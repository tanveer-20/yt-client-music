/**
 * Why the last song did not play from its own stream. The Android app has no
 * console to look at, so Settings shows this.
 */
const KEY = 'rem-stream-failure';

export interface StreamFailure {
  title: string;
  reason: string;
  at: number;
}

export function recordStreamFailure(title: string, reason: string): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ title, reason, at: Date.now() } satisfies StreamFailure));
  } catch {
    /* storage is full or blocked */
  }
}

export function lastStreamFailure(): StreamFailure | null {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as StreamFailure | null;
    return saved && typeof saved.reason === 'string' ? saved : null;
  } catch {
    return null;
  }
}

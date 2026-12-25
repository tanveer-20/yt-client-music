import { describe, expect, it, vi } from 'vitest';

vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => true, getPlatform: () => 'android' },
}));

import { playableSrc } from './source';

describe('playableSrc in the Android app', () => {
  it('sends googlevideo streams through the native proxy on the app origin', () => {
    const url = 'https://rr1---sn-abc.googlevideo.com/videoplayback?expire=1&c=VISIONOS&itag=251';
    const src = playableSrc(url);
    const parsed = new URL(src);
    expect(parsed.origin).toBe(window.location.origin);
    expect(parsed.pathname).toBe('/_rem_stream_');
    expect(parsed.searchParams.get('u')).toBe(url);
  });

  it('leaves other hosts, app-local and non-http sources alone', () => {
    const local = `${window.location.origin}/assets/a.mp3`;
    expect(playableSrc(local)).toBe(local);
    expect(playableSrc('blob:abc')).toBe('blob:abc');
    expect(playableSrc('https://addon.example.com/a.mp3')).toBe('https://addon.example.com/a.mp3');
    expect(playableSrc('https://googlevideo.com.evil.net/x')).toBe('https://googlevideo.com.evil.net/x');
  });
});

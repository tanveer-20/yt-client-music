import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => true } }));

const session = vi.hoisted(() => ({ refused: new Set<string>(), capped: new Set<string>(), unavailable: false, replace: vi.fn() }));
const player = (generation: string) => ({
  session: { player: {} },
  getBasicInfo: async (_id: string, { client }: { client: string }) => {
    if (session.unavailable) return { playability_status: { status: 'UNPLAYABLE', reason: 'This video is not available' } };
    if (session.refused.has(`${generation}:${client}`)) throw new Error('LOGIN_REQUIRED');
    return {
      streaming_data: {
        adaptive_formats: [
          {
            itag: 251,
            has_audio: true,
            has_video: false,
            mime_type: 'audio/webm',
            decipher: async () => `https://rr1---sn-x.googlevideo.com/videoplayback?c=${client}&s=${generation}`,
          },
        ],
      },
    };
  },
});
vi.mock('./session', () => ({
  getInnertube: async () => player('old'),
  replaceInnertube: session.replace,
}));

import { resolveDirectStream } from './resolver';

/** googlevideo without a PO token: only VISIONOS serves more than 1 MiB. */
const googlevideo = vi.fn(async (url: string, init: RequestInit) => {
  const [, start, end] = /bytes=(\d+)-(\d*)/.exec((init.headers as Record<string, string>).Range)!;
  const whole = end === '' || Number(end) - Number(start) > 1_048_576;
  const allowed = (new URL(url).searchParams.get('c') === 'VISIONOS' && !session.capped.has(new URL(url).searchParams.get('s')!)) || !whole;
  return new Response(null, { status: allowed ? 206 : 403 });
});

beforeEach(() => {
  session.refused.clear();
  session.capped.clear();
  session.unavailable = false;
  session.replace.mockReset().mockImplementation(async () => player('fresh'));
  googlevideo.mockClear();
  vi.stubGlobal('fetch', googlevideo);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('resolveDirectStream in the Android app', () => {
  it('plays the first client when YouTube accepts it, without a new session', async () => {
    expect((await resolveDirectStream('song')).url).toContain('c=VISIONOS&s=old');
    expect(session.replace).not.toHaveBeenCalled();
  });

  it('tries a fresh session before clients that cannot serve a whole song', async () => {
    session.refused.add('old:VISIONOS');
    expect((await resolveDirectStream('song')).url).toContain('c=VISIONOS&s=fresh');
  });

  it('leaves a session whose VISIONOS URLs refuse the whole song', async () => {
    session.capped.add('old').add('fresh');
    session.replace.mockImplementationOnce(async () => player('fresh')).mockImplementationOnce(async () => player('third'));
    expect((await resolveDirectStream('song')).url).toContain('c=VISIONOS&s=third');
  });

  it('keeps its session when the song itself is unavailable', async () => {
    session.unavailable = true;
    await expect(resolveDirectStream('song')).rejects.toThrow('This video is not available');
    expect(session.replace).not.toHaveBeenCalled();
  });

  it('never returns a URL that only serves its first megabyte', async () => {
    session.refused.add('old:VISIONOS').add('fresh:VISIONOS');
    await expect(resolveDirectStream('song')).rejects.toThrow('HTTP 403');
  });

  it('still tries the other clients when the session was just replaced', async () => {
    session.refused.add('old:VISIONOS');
    session.replace.mockReturnValue(null);
    await expect(resolveDirectStream('song')).rejects.toThrow(/IOS.*ANDROID_VR.*TV_SIMPLY/);
  });
});

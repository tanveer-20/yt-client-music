import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => true } }));

const session = vi.hoisted(() => ({ refused: new Set<string>(), capped: new Set<string>(), unavailable: false, botCheck: false, scrambled: false, script: vi.fn(), replace: vi.fn() }));
const player = (generation: string) => ({
  session: {} as { player?: object },
  getBasicInfo: async (_id: string, { client }: { client: string }) => {
    if (session.unavailable) return { playability_status: { status: 'UNPLAYABLE', reason: 'This video is not available' } };
    if (session.botCheck) return { playability_status: { status: 'LOGIN_REQUIRED', reason: 'Sign in to confirm you’re not a bot' } };
    if (session.refused.has(`${generation}:${client}`)) throw new Error('LOGIN_REQUIRED');
    return {
      streaming_data: {
        adaptive_formats: [
          {
            itag: 251,
            has_audio: true,
            has_video: false,
            mime_type: 'audio/webm',
            url: `https://rr1---sn-x.googlevideo.com/videoplayback?c=${client}${session.scrambled ? '&n=abc' : ''}`,
            decipher: async (script?: object) =>
              `https://rr1---sn-x.googlevideo.com/videoplayback?c=${client}&s=${generation}${script === session.script ? '&n=solved' : ''}`,
          },
        ],
      },
    };
  },
});
vi.mock('./session', () => ({
  getInnertube: async () => player('old'),
  replaceInnertube: session.replace,
  loadPlayerScript: async (yt: { session: { player?: object } }) => { yt.session.player = session.script; },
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
  session.unavailable = session.botCheck = session.scrambled = false;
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

  it('keeps a good session when the network, not YouTube, failed the check', async () => {
    googlevideo.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    expect((await resolveDirectStream('song')).url).toContain('c=VISIONOS&s=old');
    expect(session.replace).not.toHaveBeenCalled();
  });

  it('says whether googlevideo refuses the whole song or this device', async () => {
    session.capped.add('old').add('fresh');
    await expect(resolveDirectStream('song')).rejects.toThrow('VISIONOS: refused the whole song (HTTP 403) x4');
    vi.stubGlobal('fetch', async () => new Response(null, { status: 403 }));
    await expect(resolveDirectStream('song')).rejects.toThrow('VISIONOS: refused this device (HTTP 403) x4');
  });

  it("reports YouTube's own words for a bot check", async () => {
    session.botCheck = true;
    await expect(resolveDirectStream('song')).rejects.toThrow('LOGIN_REQUIRED: Sign in to confirm');
  });

  it('loads the player script only for a URL that needs it', async () => {
    expect((await resolveDirectStream('song')).url).not.toContain('n=solved');
    session.scrambled = true;
    expect((await resolveDirectStream('song')).url).toContain('c=VISIONOS&s=old&n=solved');
  });
});

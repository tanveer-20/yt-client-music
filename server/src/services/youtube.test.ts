// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';

const create = vi.hoisted(() => vi.fn());
vi.mock('youtubei.js', () => ({ default: { create }, Log: { setLevel: () => {}, Level: {} } }));
// yt-dlp is the fallback after InnerTube; here it always fails.
vi.mock('node:child_process', () => ({
  execFile: (_file: string, _args: string[], _options: object, done: (error: Error) => void) =>
    done(new Error('no yt-dlp in tests')),
}));

let opened = 0;
/** Numbers of the sessions whose audio googlevideo refuses. */
let refused: (session: number) => boolean;
let playable: boolean;
const ranges: Array<string | null> = [];

function openSession() {
  const id = (opened += 1);
  return {
    session: { player: {} },
    getBasicInfo: async (videoId: string) => {
      if (!playable) throw new Error('This video is unavailable');
      const url = `https://media.test/${videoId}?session=${id}`;
      return {
        streaming_data: {
          adaptive_formats: [{ has_audio: true, has_video: false, itag: 251, decipher: async () => url }],
        },
      };
    },
  };
}

const sessionOf = (url: string) => Number(new URL(url).searchParams.get('session'));

async function load() {
  vi.resetModules();
  return import('./youtube.js');
}

beforeEach(() => {
  opened = 0;
  playable = true;
  refused = () => false;
  ranges.length = 0;
  create.mockImplementation(async () => openSession());
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    ranges.push(new Headers(init?.headers).get('range'));
    return new Response('audio', { status: refused(sessionOf(url)) ? 403 : 206 });
  });
});

describe('getStreamUrl', () => {
  it('uses one session while it is accepted, probing as a player would', async () => {
    const { getStreamUrl } = await load();
    await getStreamUrl('song-1');
    await getStreamUrl('song-2');
    expect(opened).toBe(1);
    expect(new Set(ranges)).toEqual(new Set(['bytes=0-']));
  });

  it('replaces a refused session and keeps the good one', async () => {
    refused = (session) => session < 3;
    const { getStreamUrl } = await load();
    expect(sessionOf((await getStreamUrl('song-1')).url)).toBe(3);
    expect(sessionOf((await getStreamUrl('song-2')).url)).toBe(3);
    expect(opened).toBe(3);
  });

  it('shares the replacement between concurrent songs', async () => {
    refused = (session) => session < 2;
    const { getStreamUrl } = await load();
    const songs = Array.from({ length: 8 }, (_, n) => getStreamUrl(`song-${n}`));
    expect((await Promise.all(songs)).map((s) => sessionOf(s.url))).toEqual(Array(8).fill(2));
    expect(opened).toBe(2);
  });

  it('gives up on a song no session may play, and does not blame the session again', async () => {
    refused = () => true;
    const { getStreamUrl } = await load();
    await expect(getStreamUrl('song-1')).rejects.toThrow('refused the audio');
    expect(opened).toBe(4);
    await expect(getStreamUrl('song-1')).rejects.toThrow('refused the audio');
    expect(opened).toBe(4);
  });

  it('stops opening sessions when every song is refused', async () => {
    refused = () => true;
    const { getStreamUrl } = await load();
    for (let n = 0; n < 10; n += 1) await getStreamUrl(`song-${n}`).catch(() => {});
    expect(opened).toBe(7);
  });

  it('never opens a session for an unavailable or private video', async () => {
    playable = false;
    const { getStreamUrl } = await load();
    for (let n = 0; n < 5; n += 1) {
      await expect(getStreamUrl('private')).rejects.toThrow('This video is unavailable');
    }
    expect(opened).toBe(1);
  });

  it('does not blame the session for a network failure or throttling', async () => {
    const { getStreamUrl } = await load();
    vi.stubGlobal('fetch', async () => new Response(null, { status: 429 }));
    await getStreamUrl('song-1');
    vi.stubGlobal('fetch', async () => {
      throw new TypeError('fetch failed');
    });
    await getStreamUrl('song-2');
    expect(opened).toBe(1);
  });
});

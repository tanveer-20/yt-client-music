import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchHome, fetchSuggestions, isServerAsleep, searchMusic, wakeServer } from './api';

let backup: string | null = 'https://web.test/api';
vi.mock('@/config', () => ({
  getApiBase: () => 'https://cloud.test/api',
  getBackupApiBase: () => backup,
}));

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const song = { id: 'a', title: 'One More Time', artist: 'Daft Punk', source: 'music' };
const clip = { id: 'b', title: 'Live', artist: 'Someone', source: 'web' };
const empty = { query: 'q', songs: [], albums: [], artists: [], playlists: [], videos: [] };
const full = { ...empty, songs: [{ id: 'c', title: 'Full', artist: 'X' }], artists: [{ id: 'x', kind: 'artist', title: 'X' }] };

/** Answers per server; a missing answer hangs until the request is aborted. */
function serve(answers: { cloud?: () => Response; web?: () => Response }) {
  const fetchMock = vi.fn((url: string, init: RequestInit) => {
    const answer = url.startsWith('https://cloud.test') ? answers.cloud : answers.web;
    if (answer) return Promise.resolve().then(answer);
    return new Promise<Response>((_, reject) => {
      init.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
    });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

beforeEach(() => {
  backup = 'https://web.test/api';
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('searchMusic', () => {
  it('uses the full catalogue answer and leaves the backup alone', async () => {
    const calls = serve({ cloud: () => json(full), web: () => json({ results: [song] }) });
    expect((await searchMusic('q')).songs[0].id).toBe('c');
    expect(calls).toHaveBeenCalledTimes(1);
  });

  it('still finds songs while the cloud server sleeps', async () => {
    serve({ web: () => json({ results: [song, clip] }) });
    const search = searchMusic('q');
    await vi.advanceTimersByTimeAsync(2600);
    const found = await search;
    expect(found.songs.map((track) => track.id)).toEqual(['a']);
    expect(found.top?.title).toBe('One More Time');
    expect(found.videos.map((item) => item.id)).toEqual(['b']);
    await vi.advanceTimersByTimeAsync(12000);
  });

  it('still finds songs when the cloud server cannot wake', async () => {
    serve({
      cloud: () => {
        throw new TypeError('Failed to fetch');
      },
      web: () => json({ results: [song] }),
    });
    expect((await searchMusic('q')).songs[0].id).toBe('a');
  });

  it('prefers real songs over a plain video list', async () => {
    serve({
      cloud: () => json({ ...empty, songs: [{ id: 'junk', title: 'Greatest Hits', artist: 'Uploader' }] }),
      web: () => json({ results: [song] }),
    });
    expect((await searchMusic('q')).songs[0].id).toBe('a');
  });

  it('keeps the plain video list when the backup has nothing', async () => {
    serve({
      cloud: () => json({ ...empty, songs: [{ id: 'junk', title: 'Greatest Hits', artist: 'Uploader' }] }),
      web: () => json({ error: 'no' }, 500),
    });
    expect((await searchMusic('q')).songs[0].id).toBe('junk');
  });

  it("never sends a query away from the user's own server", async () => {
    backup = null;
    const calls = serve({ cloud: () => json({ error: 'Down' }, 500), web: () => json({ results: [song] }) });
    await expect(searchMusic('q')).rejects.toThrow('Down');
    expect(calls).toHaveBeenCalledTimes(1);
  });
});

it('gets similar songs from the backup when the cloud server fails', async () => {
  serve({ cloud: () => json({ error: 'Down' }, 503), web: () => json({ results: [song] }) });
  expect((await fetchSuggestions('z'))[0].id).toBe('a');
});

describe('a sleeping server', () => {
  const loadingPage = () =>
    new Response('<html>Application loading</html>', { status: 200, headers: { 'content-type': 'text/html' } });

  it("reports Render's loading page as a sleeping server, not a broken one", async () => {
    serve({ cloud: loadingPage });
    const error = await fetchHome().catch((e: unknown) => e);
    expect(isServerAsleep(error)).toBe(true);
  });

  it('wakes the server by asking its health check until it answers', async () => {
    let calls = 0;
    const fetchMock = serve({
      cloud: () => (++calls < 3 ? loadingPage() : json({ status: 'ok' })),
    });
    const woke = wakeServer();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await woke).toBe(true);
    expect(calls).toBe(3);
    expect(fetchMock.mock.calls.every(([url]) => String(url) === 'https://cloud.test/api/health')).toBe(true);
  });

  it('gives up after a minute and a half', async () => {
    serve({ cloud: loadingPage });
    const woke = wakeServer();
    await vi.advanceTimersByTimeAsync(95_000);
    expect(await woke).toBe(false);
  });
});

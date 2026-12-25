// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { YTNodes } from 'youtubei.js';
import { mapMedia, mapTrack, similarTracks, type Track } from './catalog.js';

// ─── Rows as YouTube Music sends them, trimmed ───────────────

const run = (text: string, browseId?: string) =>
  browseId ? { text, navigationEndpoint: { browseEndpoint: { browseId } } } : { text };
const column = (runs: object[]) => ({
  musicResponsiveListItemFlexColumnRenderer: { text: { runs } },
});
const dot = run(' • ');

/** A song (ATV) or video (OMV, UGC) row, run through the real parser. */
function playable(type: 'ATV' | 'OMV' | 'UGC', title: string, ...columns: object[][]) {
  return new YTNodes.MusicResponsiveListItem({
    playlistItemData: { videoId: 'videoid0001' },
    flexColumns: [
      column([
        {
          text: title,
          navigationEndpoint: {
            watchEndpoint: {
              videoId: 'videoid0001',
              watchEndpointMusicSupportedConfigs: {
                watchEndpointMusicConfig: { musicVideoType: `MUSIC_VIDEO_TYPE_${type}` },
              },
            },
          },
        },
      ]),
      ...columns.map(column),
    ],
  }) as unknown as Record<string, any>;
}

function album(title: string, credits: object[]) {
  return new YTNodes.MusicResponsiveListItem({
    navigationEndpoint: {
      browseEndpoint: {
        browseId: 'MPREb_1',
        browseEndpointContextSupportedConfigs: {
          browseEndpointContextMusicConfig: { pageType: 'MUSIC_PAGE_TYPE_ALBUM' },
        },
      },
    },
    flexColumns: [column([run(title)]), column(credits)],
  }) as unknown as Record<string, any>;
}

describe('artists', () => {
  it('reads a video in a playlist', () => {
    const track = mapTrack(playable('OMV', 'Last Christmas', [run('Wham!', 'UCwham')], []));
    expect(track).toMatchObject({ artist: 'Wham!', artistId: 'UCwham' });
  });

  it('joins several artists of a video with commas', () => {
    const track = mapTrack(
      playable('OMV', 'Peace On Earth', [
        run('Bing Crosby', 'UCa'), run(', '), run('David Bowie', 'UCb'), run(' & '), run('London Symphony Orchestra', 'UCc'),
      ])
    );
    expect(track?.artist).toBe('Bing Crosby, David Bowie, London Symphony Orchestra');
  });

  it('still reads a song, and not its album or length', () => {
    const track = mapTrack(
      playable('ATV', 'Get Lucky', [
        run('Daft Punk', 'UCa'), run(' & '), run('Pharrell Williams', 'UCb'), dot,
        run('Random Access Memories', 'MPREb_1'), dot, run('6:10'),
      ])
    );
    expect(track).toMatchObject({
      artist: 'Daft Punk, Pharrell Williams', artistId: 'UCa', album: 'Random Access Memories', duration: 370,
    });
  });

  it('reads artists that have no channel link', () => {
    expect(mapTrack(playable('UGC', 'Demo', [run('Some Uploader'), dot, run('1.2K views'), dot, run('3:45')]))?.artist)
      .toBe('Some Uploader');
    expect(mapTrack(playable('ATV', 'Duet', [run('Linked', 'UCa'), run(' & '), run('Not Linked'), dot, run('3:45')]))?.artist)
      .toBe('Linked, Not Linked');
  });

  it('falls back to the album artist for an album row without a credit', () => {
    const row = playable('ATV', 'Within', []);
    expect(mapTrack(row, 'Daft Punk')?.artist).toBe('Daft Punk');
    expect(mapTrack(row)?.artist).toBe('Unknown Artist');
  });

  it('shows artists under videos and albums in search', () => {
    const video = playable('OMV', 'Digital Love', [run('Daft Punk', 'UCa'), dot, run('36M views'), dot, run('4:25')]);
    expect(mapMedia(video, 'video')).toMatchObject({ kind: 'video', subtitle: 'Daft Punk' });

    const several = [run('EP'), dot, run('Nu Deco Ensemble', 'UCa'), run(' & '), run('Sam Hyken', 'UCb'), dot, run('2021')];
    expect(mapMedia(album('Humans vs Robots', several))?.subtitle).toBe('Nu Deco Ensemble, Sam Hyken · 2021');

    const unlinked = [run('Single'), dot, run('翠花酸菜'), dot, run('2025')];
    expect(mapMedia(album('千年等一回', unlinked))?.subtitle).toBe('翠花酸菜 · 2025');
  });
});

describe('similarTracks', () => {
  const track = (id: string, title: string, artist = 'Radiohead'): Track => ({
    id, title, artist, thumbnail: '', duration: 200,
  });

  it('leaves out the playing song, repeats, and the same song under another id', () => {
    const queue = [
      track('creep', 'Creep'),
      track('creep-video', 'Creep (Official Video)'),
      track('surprises', 'No Surprises'),
      track('surprises', 'No Surprises'),
      track('surprises-2', 'No Surprises (Remastered)'),
      track('yellow', 'Yellow', 'Coldplay'),
      track('creep-live', 'Creep (Live)'),
    ];
    expect(similarTracks(queue, 'creep').map((t) => t.id)).toEqual(['surprises', 'yellow', 'creep-live']);
  });

  it('copes with an empty queue and with one that lacks the playing song', () => {
    expect(similarTracks([], 'creep')).toEqual([]);
    expect(similarTracks([track('yellow', 'Yellow')], 'creep')).toHaveLength(1);
  });
});

describe('Vercel /api/suggestions', () => {
  afterEach(() => vi.unstubAllGlobals());

  async function call(contents: object[]) {
    vi.stubGlobal('fetch', async () =>
      Response.json({
        contents: { singleColumnMusicWatchNextResultsRenderer: { tabbedRenderer: { watchNextTabbedResultsRenderer: {
          tabs: [{ tabRenderer: { content: { musicQueueRenderer: { content: { playlistPanelRenderer: { contents } } } } } }],
        } } } },
      })
    );
    const url = new URL('../../../api/suggestions.js', import.meta.url).href;
    const { default: handler } = await import(/* @vite-ignore */ url);
    const sent: { body?: any; headers: Record<string, string> } = { headers: {} };
    const res = {
      setHeader: (name: string, value: string) => void (sent.headers[name] = value),
      status: () => res,
      json: (body: unknown) => void (sent.body = body),
    };
    await handler({ method: 'GET', query: { id: 'playing' } }, res);
    return sent;
  }

  const row = (videoId: string, title: string) => ({
    playlistPanelVideoRenderer: {
      videoId, title: { runs: [{ text: title }] }, lengthText: { runs: [{ text: '3:50' }] },
      longBylineText: { runs: [run('Radiohead', 'UCa'), run(' & '), run('Someone', 'UCb'), dot, run('OK Computer', 'MPREb_1')] },
    },
  });

  it('returns the radio without the playing song or repeats', async () => {
    const { body } = await call([row('playing', 'Creep'), row('a', 'No Surprises'), row('a', 'No Surprises')]);
    expect(body).toEqual({
      videoId: 'playing',
      results: [{
        id: 'a', title: 'No Surprises', artist: 'Radiohead, Someone', duration: 230,
        thumbnail: 'https://i.ytimg.com/vi/a/hqdefault.jpg',
      }],
    });
  });

  it('does not let an empty answer be cached', async () => {
    const { body, headers } = await call([]);
    expect(body.results).toEqual([]);
    expect(headers['Cache-Control']).toBeUndefined();
  });
});

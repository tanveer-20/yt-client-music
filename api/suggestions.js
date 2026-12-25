/**
 * Vercel Serverless Function — Suggestions / Up Next
 * GET /api/suggestions?id=<videoId>
 *
 * Reads YouTube Music's radio for the song. The related list on youtube.com is
 * no use here: it no longer contains the `compactVideoRenderer` items this
 * function used to read, and it mixes in videos that are not music.
 */

function parseDurationText(text) {
  if (!text) return 0;
  const parts = text.split(':').map(Number);
  if (parts.length === 3) return (parts[0] || 0) * 3600 + (parts[1] || 0) * 60 + (parts[2] || 0);
  if (parts.length === 2) return (parts[0] || 0) * 60 + (parts[1] || 0);
  return 0;
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const videoId = req.query.id || req.query.videoId;
  if (!videoId || typeof videoId !== 'string') {
    return res.status(400).json({ error: 'Video ID is required' });
  }

  try {
    const ytRes = await fetch('https://music.youtube.com/youtubei/v1/next', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
        Referer: 'https://music.youtube.com/',
      },
      body: JSON.stringify({
        context: {
          client: {
            clientName: 'WEB_REMIX',
            clientVersion: '1.20240101.01.00',
            hl: 'en',
            gl: 'US',
          },
        },
        videoId,
        // "RDAMVM" + video id is the song's radio playlist.
        playlistId: `RDAMVM${videoId}`,
        isAudioOnly: true,
      }),
    });

    if (!ytRes.ok) {
      return res.status(200).json({ results: [], videoId });
    }

    const data = await ytRes.json();
    const results = [];
    const seenIds = new Set([videoId]);

    const resultsList =
      data.contents?.singleColumnMusicWatchNextResultsRenderer?.tabbedRenderer?.watchNextTabbedResultsRenderer
        ?.tabs?.[0]?.tabRenderer?.content?.musicQueueRenderer?.content?.playlistPanelRenderer?.contents || [];

    for (const item of resultsList) {
      const v =
        item.playlistPanelVideoRenderer ||
        item.playlistPanelVideoWrapperRenderer?.primaryRenderer?.playlistPanelVideoRenderer;
      if (v && v.videoId && !seenIds.has(v.videoId)) {
        seenIds.add(v.videoId);
        // The byline reads "Artist & Artist • Album • 2021"; artists link to a channel.
        const byline = v.longBylineText?.runs || [];
        const artists = byline.filter((run) =>
          run.navigationEndpoint?.browseEndpoint?.browseId?.startsWith('UC')
        );
        const thumbs = v.thumbnail?.thumbnails || [];

        results.push({
          id: v.videoId,
          title: v.title?.runs?.[0]?.text || 'Unknown',
          artist: artists.map((run) => run.text).join(', ') || byline[0]?.text || 'Unknown Artist',
          thumbnail: thumbs[thumbs.length - 1]?.url || `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`,
          duration: parseDurationText(v.lengthText?.runs?.[0]?.text),
        });

        if (results.length >= 15) break;
      }
    }

    // An empty list means YouTube did not answer; do not cache it.
    if (results.length) {
      res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
    }
    return res.status(200).json({ results, videoId });
  } catch (err) {
    return res.status(200).json({ results: [], videoId });
  }
}

/**
 * Resolve a playable googlevideo URL from the browser.
 *
 * VISIONOS leads because it returns plain deciphered URLs and is not a
 * PO-token client, so it needs no BotGuard work (the same client BitChord
 * plays through). It is also the only one whose URLs serve a whole song, and
 * even then only on a session YouTube accepts (see session.ts):
 * without a PO token the others answer 403 past the first 1 MiB, so they only
 * help with very short tracks. The web clients are deliberately omitted until
 * PO-token minting is wired up.
 */

import type { Innertube, Types } from 'youtubei.js/web';
import { Capacitor } from '@capacitor/core';
import { getInnertube, replaceInnertube } from './session';

export interface DirectStream {
  url: string;
  /** File container, e.g. "webm" or "m4a". */
  format: string;
  contentType: string;
  itag: number;
  /** Epoch milliseconds after which the URL should be re-resolved. */
  expiresAt: number;
}

const CLIENTS: Array<Types.InnerTubeClient> = ['VISIONOS', 'IOS', 'ANDROID_VR', 'TV_SIMPLY'];

/** Re-resolve this long before the URL's own `expire` timestamp. */
const EXPIRY_MARGIN_MS = 5 * 60_000;
const FALLBACK_TTL_MS = 30 * 60_000;

function expiryOf(url: string): number {
  try {
    const expire = Number(new URL(url).searchParams.get('expire'));
    if (Number.isFinite(expire) && expire > 0) {
      return Math.max(Date.now() + 60_000, expire * 1000 - EXPIRY_MARGIN_MS);
    }
  } catch {
    /* fall through */
  }
  return Date.now() + FALLBACK_TTL_MS;
}

/**
 * Ask for [url] exactly as the player will: open-ended from the start. A few
 * bytes are not enough of a test, because googlevideo serves the first 1 MiB
 * of a URL it refuses to serve whole. Only the headers are waited for.
 */
export async function probeStream(url: string, client: string): Promise<void> {
  let response: Response;
  const request = new AbortController();
  const timer = setTimeout(() => request.abort(), 8_000);
  try {
    response = await fetch(url, {
      headers: { Range: 'bytes=0-' },
      signal: request.signal,
    });
  } catch (error) {
    throw new Error(`${client} stream unreachable: ${error instanceof Error ? error.message : String(error)}`);
  } finally {
    clearTimeout(timer);
  }
  // The song itself is not wanted here; stop the download on every path.
  try {
    await response.body?.cancel();
  } catch {
    /* already consumed */
  }
  if (response.status !== 200 && response.status !== 206) {
    let host = 'googlevideo';
    try {
      host = new URL(url).hostname;
    } catch {
      /* keep the generic name */
    }
    throw new Error(`${client} stream refused by ${host} (HTTP ${response.status})`);
  }
}

export async function resolveDirectStream(videoId: string): Promise<DirectStream> {
  let yt: Innertube = await getInnertube();
  let lastError: unknown = null;
  const failures: string[] = [];

  // Only the first client serves whole songs, and only on a session YouTube
  // accepts, so give it fresh sessions before settling for the others.
  const attempts = [CLIENTS[0], CLIENTS[0], CLIENTS[0], ...CLIENTS];
  let sessionRefused = false;
  for (const [index, client] of attempts.entries()) {
    try {
      if (index > 0 && client === CLIENTS[0]) {
        if (!sessionRefused) continue;
        const fresh = await replaceInnertube(yt);
        if (!fresh) continue;
        yt = fresh;
      }
      sessionRefused = true;
      // getBasicInfo is player-only. getInfo would also fetch /next, which is
      // unnecessary for playback and slower.
      const info = await yt.getBasicInfo(videoId, { client });
      // The song itself is unavailable; another session would not change that.
      const status = info.playability_status?.status;
      if (status === 'UNPLAYABLE' || status === 'ERROR') {
        sessionRefused = false;
        throw new Error(info.playability_status?.reason || status);
      }
      const audio = (info.streaming_data?.adaptive_formats ?? []).filter(
        (format) => format.has_audio && !format.has_video
      );

      // Prefer Opus 251, then AAC 140, then the next-best audio-only format.
      // Choosing manually avoids a muxed fallback that would download video.
      let format = [251, 140, 250, 249]
        .map((itag) => audio.find((candidate) => candidate.itag === itag))
        .find((candidate) => candidate !== undefined);

      if (!format) {
        format = audio.sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0))[0];
      }

      if (!format) {
        throw new Error('no audio-only format in the player response');
      }

      const url = await format.decipher(yt.session.player);
      if (!url) {
        throw new Error(`no deciphered URL (itag ${format.itag})`);
      }

      // In the app, check that googlevideo actually serves the URL to this
      // device before handing it to the player, and try the next client if not.
      if (Capacitor.isNativePlatform()) await probeStream(url, client);

      const mime = format.mime_type || 'audio/webm; codecs="opus"';
      const name = mime.includes('mp4') ? 'm4a' : mime.includes('webm') ? 'webm' : 'audio';

      return {
        url,
        format: name,
        contentType: mime,
        itag: format.itag,
        expiresAt: expiryOf(url),
      };
    } catch (error) {
      lastError = error;
      failures.push(`${client}: ${error instanceof Error ? error.message : String(error)}`);
      console.warn(`[playback] ${client} could not resolve ${videoId}:`, error);
    }
  }

  if (failures.length > 1) throw new Error(failures.join('; '));
  throw lastError instanceof Error
    ? lastError
    : new Error('No YouTube client could resolve this track');
}

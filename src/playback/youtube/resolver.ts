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
import { getInnertube, loadPlayerScript, replaceInnertube } from './session';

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

/** How far a resolution has got, so that a timeout can say so. */
export interface ResolveProgress {
  step: string;
  failures: string[];
}

export function newProgress(): ResolveProgress {
  return { step: 'starting a YouTube session', failures: [] };
}

/** The failures in order, with repeats counted instead of repeated. */
export function describeFailures(failures: string[]): string {
  const counts = new Map<string, number>();
  for (const failure of failures) counts.set(failure, (counts.get(failure) ?? 0) + 1);
  return [...counts].map(([failure, count]) => (count > 1 ? `${failure} x${count}` : failure)).join('; ');
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** The check got no answer: a network problem, which says nothing about the session. */
class StreamUnreachable extends Error {}

/** The status for [range] of [url]. Only the headers are waited for. */
async function rangeStatus(url: string, range: string): Promise<number> {
  const request = new AbortController();
  const timer = setTimeout(() => request.abort(), 8_000);
  let response: Response;
  try {
    response = await fetch(url, { headers: { Range: range }, signal: request.signal });
  } catch (error) {
    throw new StreamUnreachable(`stream unreachable (${request.signal.aborted ? 'no answer in 8 s' : messageOf(error)})`);
  } finally {
    clearTimeout(timer);
  }
  // The song itself is not wanted here; stop the download on every path.
  try {
    await response.body?.cancel();
  } catch {
    /* already consumed */
  }
  return response.status;
}

/**
 * Ask for [url] exactly as the player will: open-ended from the start. A few
 * bytes are not enough of a test, because googlevideo serves the first 1 MiB
 * of a URL it refuses to serve whole. They do tell the two refusals apart: a
 * URL made for another address is refused from its first byte.
 */
export async function probeStream(url: string): Promise<void> {
  const status = await rangeStatus(url, 'bytes=0-');
  if (status === 200 || status === 206) return;
  const firstBytes = await rangeStatus(url, 'bytes=0-1').catch(() => null);
  const what = firstBytes === 200 || firstBytes === 206 ? 'refused the whole song' : firstBytes ? 'refused this device' : 'refused';
  throw new Error(`${what} (HTTP ${status})`);
}

export async function resolveDirectStream(
  videoId: string,
  progress: ResolveProgress = newProgress()
): Promise<DirectStream> {
  let yt: Innertube = await getInnertube();

  // Only the first client serves whole songs, and only on a session YouTube
  // accepts, so give it fresh sessions before settling for the others.
  const attempts = [CLIENTS[0], CLIENTS[0], CLIENTS[0], ...CLIENTS];
  let sessionRefused = false;
  let unreachable = false;
  for (const [index, client] of attempts.entries()) {
    try {
      if (index > 0 && client === CLIENTS[0]) {
        if (!sessionRefused && !unreachable) continue;
        if (sessionRefused) {
          progress.step = 'replacing a refused YouTube session';
          const fresh = await replaceInnertube(yt);
          if (!fresh) {
            progress.failures.push('no new session (too many in a minute)');
            sessionRefused = false;
            continue;
          }
          yt = fresh;
        }
      }
      sessionRefused = true;
      unreachable = false;
      progress.step = `asking YouTube for the song (${client})`;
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
        const said = info.playability_status?.reason;
        throw new Error(
          status && status !== 'OK' ? `${status}${said ? `: ${said}` : ''}` : 'no audio-only format in the player response'
        );
      }

      const scrambled = !format.url || new URL(format.url).searchParams.has('n');
      if (scrambled && !yt.session.player && Capacitor.isNativePlatform()) {
        // Not worth megabytes for a client that cannot serve a whole song.
        if (client !== CLIENTS[0]) throw new Error('needs the player script');
        progress.step = "loading YouTube's player script";
        await loadPlayerScript(yt);
      }
      const url = await format.decipher(yt.session.player);
      if (!url) {
        throw new Error(`no deciphered URL (itag ${format.itag})`);
      }

      // In the app, check that googlevideo actually serves the URL to this
      // device before handing it to the player, and try the next client if not.
      if (Capacitor.isNativePlatform()) {
        progress.step = `checking the stream (${client})`;
        await probeStream(url);
      }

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
      if (error instanceof StreamUnreachable) {
        sessionRefused = false;
        unreachable = true;
      }
      progress.failures.push(`${client}: ${messageOf(error)}`);
      console.warn(`[playback] ${client} could not resolve ${videoId}:`, error);
    }
  }

  throw new Error(describeFailures(progress.failures));
}

/**
 * Playback source selection.
 *
 * Two direct paths are supported:
 *  - `extension`: the companion extension supplies YouTube's Origin/Referer
 *    and the CORS response headers, and YouTube.js resolves in the page from
 *    the listener's own IP. The Capacitor app uses the same in-page resolver
 *    because CapacitorHttp bypasses CORS for it.
 *  - `server`: no extension on the web. A same-origin serverless function
 *    resolves the URL from the cloud; googlevideo re-signs it for the
 *    browser's address (`ipbypass`), so audio still streams from Google.
 *
 * When neither path can mint a URL — YouTube blocks datacenter IPs for most
 * music videos — `resolvePlaybackUrl` throws and the engine falls back to the
 * YouTube IFrame player, which resolves from the listener's own browser.
 */

import { Capacitor } from '@capacitor/core';
import type { Track } from '@/types';
import { directUrl } from '@/config';
import { isExtensionMarked } from '@/bridge';
import { describeFailures, newProgress, probeStream, resolveDirectStream } from './youtube/resolver';
import { withTimeout } from '@/lib/withTimeout';

export type DirectMode = 'extension' | 'server';

interface CachedStream {
  url: string;
  expiresAt: number;
}

const cache = new Map<string, CachedStream>();
const pending = new Map<string, Promise<CachedStream>>();

let mode: DirectMode | null = null;

/** The server resolver is skipped briefly after repeated bot-check failures. */
const SERVER_FAILURE_THRESHOLD = 2;
const SERVER_COOLDOWN_MS = 5 * 60_000;
let serverFailures = 0;
let serverRetryAt = 0;

/** How direct URLs are being resolved, or null before the first probe. */
export function directMode(): DirectMode | null {
  return mode;
}

/**
 * True when the audio element may use CORS mode (Web Audio). Only the web
 * extension supplies the missing googlevideo response headers; native and
 * server playback stay in no-CORS mode.
 */
export function directUsesCors(): boolean {
  return mode === 'extension' && !Capacitor.isNativePlatform();
}

/**
 * Select the direct path. The content script marks the document at
 * document_start, so this is synchronous and cannot race the first tap.
 * Without the marker, the serverless resolver is used.
 */
export function probeDirectPlayback(force = false): Promise<boolean> {
  if (!force && mode !== null) return Promise.resolve(true);
  mode = isExtensionMarked() || Capacitor.isNativePlatform() ? 'extension' : 'server';
  return Promise.resolve(true);
}

/**
 * The URL a deck should load for [url].
 *
 * In the Android app, googlevideo streams go through Rem's own native route
 * on the app origin (RemWebViewClient + StreamFetch). It fetches on the same
 * network stack that resolved the URL, sends none of the WebView's
 * Referer/Origin headers, and gets byte ranges right: Capacitor's generic
 * proxy forwarded the Range and WebView then skipped it again, which broke
 * any read past the start of the file.
 */
export function playableSrc(url: string): string {
  if (!Capacitor.isNativePlatform() || typeof window === 'undefined') return url;
  let host = '';
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:') return url;
    host = parsed.hostname.toLowerCase();
  } catch {
    return url;
  }
  if (host !== 'googlevideo.com' && !host.endsWith('.googlevideo.com')) return url;
  return `${window.location.origin}/_rem_stream_?u=${encodeURIComponent(url)}`;
}

/** A still-valid cached URL, or null. */
export function cachedDirectUrl(videoId: string): string | null {
  const hit = cache.get(videoId);
  if (!hit) return null;
  if (Date.now() >= hit.expiresAt) {
    cache.delete(videoId);
    return null;
  }
  return hit.url;
}

/** Drop a URL that googlevideo refused (expired or bound to another IP). */
export function invalidateDirectUrl(videoId: string): void {
  cache.delete(videoId);
}

function serverCoolingDown(): boolean {
  return Date.now() < serverRetryAt;
}

/** Start resolving ahead of time (next track, crossfade window). */
export function prefetchDirectUrl(videoId: string): void {
  if (mode === null || cachedDirectUrl(videoId)) return;
  if (mode === 'server' && serverCoolingDown()) return;
  void directStream(videoId).catch(() => {
    /* best-effort: playback falls back when the track actually loads */
  });
}

interface ServerStreamResponse {
  url?: string;
  expiresAt?: number;
  error?: string;
  message?: string;
}

async function resolveServerStream(videoId: string): Promise<CachedStream> {
  if (serverCoolingDown()) {
    throw new Error('The server resolver is cooling down after bot-check failures');
  }

  let response: Response;
  try {
    response = await fetch(directUrl(videoId), {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(7_000),
    });
  } catch (error) {
    serverFailures += 1;
    if (serverFailures >= SERVER_FAILURE_THRESHOLD) serverRetryAt = Date.now() + SERVER_COOLDOWN_MS;
    throw error;
  }

  if (!response.ok) {
    let detail = '';
    try {
      const body = (await response.json()) as ServerStreamResponse;
      detail = body.message || body.error || '';
    } catch {
      /* non-JSON error body */
    }
    serverFailures += 1;
    if (serverFailures >= SERVER_FAILURE_THRESHOLD) serverRetryAt = Date.now() + SERVER_COOLDOWN_MS;
    throw new Error(
      `Direct resolver responded ${response.status}${detail ? `: ${detail}` : ''}`
    );
  }

  const data = (await response.json()) as ServerStreamResponse;
  if (!data.url) throw new Error(data.error || 'Direct resolver returned no URL');

  serverFailures = 0;
  serverRetryAt = 0;
  // A URL made for the server's address may be refused to this phone.
  if (Capacitor.isNativePlatform()) await probeStream(data.url);
  return {
    url: data.url,
    expiresAt:
      typeof data.expiresAt === 'number' ? data.expiresAt : Date.now() + 30 * 60_000,
  };
}

/** In-page resolution takes several requests; never hang on them. */
const IN_PAGE_TIMEOUT_MS = 20_000;

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function pendingKey(source: DirectMode, videoId: string): string {
  return `${source}:${videoId}`;
}

async function directStream(
  videoId: string,
  source: DirectMode = mode ?? 'server'
): Promise<CachedStream> {
  const hit = cache.get(videoId);
  if (hit && Date.now() < hit.expiresAt) return hit;

  const key = pendingKey(source, videoId);
  const existing = pending.get(key);
  if (existing) return existing;

  // A stream found after the timeout is still cached, for the next play.
  const progress = newProgress();
  const found = (
    source === 'server' ? resolveServerStream(videoId) : resolveDirectStream(videoId, progress)
  ).then(
    (stream) => {
      const entry: CachedStream = { url: stream.url, expiresAt: stream.expiresAt };
      cache.set(videoId, entry);
      return entry;
    }
  );
  const request = (source === 'server'
    ? found
    : withTimeout(found, IN_PAGE_TIMEOUT_MS, () =>
        [`timed out while ${progress.step}`, describeFailures(progress.failures)].filter(Boolean).join('; ')
      )
  ).finally(() => {
    pending.delete(key);
  });

  pending.set(key, request);
  return request;
}

/**
 * A playable URL for [track], or a rejection when neither the extension nor
 * the server can mint one. The engine turns that rejection into the YouTube
 * IFrame player fallback.
 */
export async function resolvePlaybackUrl(track: Track): Promise<string> {
  if (track.streamUrl) return track.streamUrl;

  if (mode === null) await probeDirectPlayback();

  if (mode === 'extension') {
    try {
      return (await directStream(track.id, 'extension')).url;
    } catch (error) {
      console.warn(
        '[playback] In-page resolution failed; trying the server resolver:',
        error
      );
      try {
        return (await directStream(track.id, 'server')).url;
      } catch (serverError) {
        throw new Error(
          `No direct stream available: ${messageOf(error)}; server: ${messageOf(serverError)}`
        );
      }
    }
  }

  try {
    return (await directStream(track.id, 'server')).url;
  } catch (error) {
    throw new Error(
      `No direct stream available: ${error instanceof Error ? error.message : String(error)}`
    );
  }
}

/**
 * In-page YouTube.js session for browser-direct playback.
 *
 * Playback must be resolved from the user's own IP: googlevideo URLs are
 * bound to the address that asked for them, so a URL minted by the Render
 * server is useless in the browser (and the server's datacenter IP is refused
 * by YouTube's player endpoint anyway).
 *
 * YouTube's InnerTube endpoint answers CORS preflights with 400, so every
 * request is sent as a "simple" request (text/plain body, no custom headers).
 * The companion extension supplies the YouTube Origin/Referer and the CORS
 * response headers at the network layer (extension/background.js).
 */

import type { Innertube, Types } from 'youtubei.js/web';
import { Capacitor, CapacitorCookies } from '@capacitor/core';
import { withTimeout } from '@/lib/withTimeout';

const YOUTUBE_HOSTS = new Set(['music.youtube.com', 'www.youtube.com', 'youtube.com']);

/** Headers a page may send without triggering a CORS preflight. */
const SAFELISTED = new Set(['accept', 'accept-language', 'content-language']);

let instance: Promise<Innertube> | null = null;
let replacement: Promise<Innertube> | null = null;
let replacedAt: number[] = [];

/**
 * About one new session in five only ever gets URLs that refuse the whole song,
 * so one replacement is not always enough. The limit stops a phone that YouTube
 * refuses altogether from asking for sessions without end.
 */
const MAX_REPLACEMENTS = 4;
const REPLACEMENT_WINDOW_MS = 60_000;
const REPLACE_TIMEOUT_MS = 8_000;

/** Where YouTube.js keeps the session, visitor id included. */
const SESSION_CACHE_KEY = 'innertube_session_data';

async function simpleRequestFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const request = input instanceof Request ? input : null;
  const url = new URL(request ? request.url : input.toString());

  if (!YOUTUBE_HOSTS.has(url.hostname)) {
    return fetch(input, init);
  }

  const method = init?.method ?? request?.method ?? 'GET';
  const source = new Headers(init?.headers ?? request?.headers);
  const headers = new Headers();
  source.forEach((value, key) => {
    if (SAFELISTED.has(key.toLowerCase())) headers.set(key, value);
  });

  let body: BodyInit | null | undefined = init?.body;
  if (body === undefined && request && method !== 'GET' && method !== 'HEAD') {
    body = await request.text();
  }
  if (body != null) headers.set('Content-Type', 'text/plain;charset=UTF-8');

  return fetch(url, {
    method,
    headers,
    body: body ?? null,
    signal: init?.signal ?? request?.signal ?? null,
    // Anonymous: the user's YouTube cookies never ride along on page requests.
    credentials: 'omit',
  });
}

/** The page's YouTube.js instance, created on first use (the bundle is large). */
export function getInnertube(): Promise<Innertube> {
  instance ??= create().catch((error) => {
    instance = null;
    throw error;
  });
  return instance;
}

/**
 * A session to use instead of [refused], which YouTube turned down. Callers
 * refused on the same session share one replacement, and everyone else keeps
 * the current session until the new one is ready. Null when too many
 * were replaced in the last minute.
 */
export async function replaceInnertube(refused: Innertube): Promise<Innertube | null> {
  if (replacement) return replacement;
  const current = await getInnertube();
  if (current !== refused) return current;
  if (replacement) return replacement;
  const now = Date.now();
  replacedAt = replacedAt.filter((at) => now - at < REPLACEMENT_WINDOW_MS);
  if (replacedAt.length >= MAX_REPLACEMENTS) return null;
  replacedAt.push(now);
  const pending = withTimeout(createUnlike(refused), REPLACE_TIMEOUT_MS, 'A new YouTube session timed out')
    .then((fresh) => {
      instance = Promise.resolve(fresh);
      return fresh;
    })
    .finally(() => {
      replacement = null;
    });
  replacement = pending;
  return pending;
}

/** The part of a session's data that names its visitor; a timestamp follows it. */
function visitorOf(yt: Innertube): string | undefined {
  return yt.session.context?.client.visitorData?.slice(0, 17);
}

/**
 * In the app every native request shares the WebView's cookie jar, whatever
 * `credentials` says, and YouTube gives a known cookie its old visitor back.
 * Rem itself uses no cookies, so the jar can be emptied.
 */
async function forgetVisitor(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await CapacitorCookies.clearAllCookies();
  } catch (error) {
    console.warn('[playback] Could not clear YouTube cookies:', error);
  }
}

/** A session for another visitor than [refused]. */
async function createUnlike(refused: Innertube): Promise<Innertube> {
  // An answer still on its way can put the old cookie back, so check once more.
  for (let attempt = 0; attempt < 2; attempt++) {
    await forgetVisitor();
    const fresh = await create(true);
    const visitor = visitorOf(fresh);
    if (!visitor || visitor !== visitorOf(refused)) return fresh;
  }
  throw new Error('YouTube gave the refused session back');
}

/**
 * Add YouTube's player script to a session made without it, for a URL that
 * has to be deciphered.
 */
export async function loadPlayerScript(yt: Innertube): Promise<void> {
  const { Player, UniversalCache } = await import('youtubei.js/web');
  yt.session.player = await Player.create(new UniversalCache(true), simpleRequestFetch);
}

async function create(forgetSaved = false): Promise<Innertube> {
  const { Innertube, Platform, UniversalCache } = await import('youtubei.js/web');

  // Runs the player's signature and n-parameter functions, which YouTube.js
  // extracts from YouTube's player script.
  Platform.shim.eval = async (
    data: Types.BuildScriptResult,
    env: Record<string, Types.VMPrimative>
  ) => {
    const properties: string[] = [];
    if (env.n) properties.push(`n: exportedVars.nFunction(${JSON.stringify(env.n)})`);
    if (env.sig) properties.push(`sig: exportedVars.sigFunction(${JSON.stringify(env.sig)})`);
    return new Function(`${data.output}\nreturn { ${properties.join(', ')} }`)();
  };

  const cache = new UniversalCache(true);
  // Otherwise the refused visitor id comes straight back, now or after a restart.
  if (forgetSaved) await cache.remove(SESSION_CACHE_KEY);

  // The client the app plays through returns plain URLs. Its player script is
  // megabytes to download and parse, which took a slow phone past the timeout.
  const full = !Capacitor.isNativePlatform();
  return Innertube.create({
    cache,
    fetch: simpleRequestFetch,
    retrieve_player: full,
    retrieve_innertube_config: full,
    lang: 'en',
    location: 'US',
  });
}

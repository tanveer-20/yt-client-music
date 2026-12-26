import { getApiBase, getBackupApiBase } from '@/config';
import type {
  AlbumDetail,
  ArtistDetail,
  HomeFeed,
  PlaylistDetail,
  SearchResults,
  Track,
} from '@/types';

interface LyricsResponse {
  provider: string;
  syncedLyrics?: string;
  plainLyrics?: string;
}

/**
 * The hosted Rem server is asleep. Render's free plan stops it after a while
 * with no requests, and while it starts again Render answers with its own
 * "Application loading" page instead of data.
 */
export class ServerAsleepError extends Error {
  constructor(message = "Rem's server is asleep.") {
    super(message);
    this.name = 'ServerAsleepError';
  }
}

export function isServerAsleep(error: unknown): boolean {
  return error instanceof ServerAsleepError || (error instanceof Error && error.name === 'ServerAsleepError');
}

async function request<T>(path: string, signal?: AbortSignal, base = getApiBase()): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  const combined = signal ? anySignal([signal, controller.signal]) : controller.signal;

  try {
    const res = await fetch(`${base}${path}`, {
      signal: combined,
      headers: { Accept: 'application/json' },
    });
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      // Render's wake-up page, or any other page that is not the API.
      throw new ServerAsleepError();
    }
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as { error?: string } | null;
      throw new Error(body?.error || `Request failed (${res.status})`);
    }
    return (await res.json()) as T;
  } catch (error) {
    // Our own timeout fired (not the caller cancelling): the hosted server is
    // most likely waking from sleep. Say so instead of a bare abort message.
    if (controller.signal.aborted && !signal?.aborted) {
      throw new ServerAsleepError('Rem\'s server is taking a while to wake up.');
    }
    if (error instanceof TypeError) {
      throw new Error('Could not reach the Rem server. Check your connection and try again.');
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

function anySignal(signals: AbortSignal[]): AbortSignal {
  if (typeof AbortSignal.any === 'function') return AbortSignal.any(signals);
  const controller = new AbortController();
  for (const signal of signals) {
    if (signal.aborted) {
      controller.abort();
      break;
    }
    signal.addEventListener('abort', () => controller.abort(), { once: true });
  }
  return controller.signal;
}

export function fetchHome(signal?: AbortSignal): Promise<HomeFeed> {
  return request<HomeFeed>('/home', signal);
}

/** How long the cloud API may stay silent before the backup is asked too. */
const BACKUP_AFTER_MS = 2500;

interface BackupSearch {
  results?: Array<Track & { source?: 'music' | 'web' }>;
}

/** The hosted search function's flat list, in the shape of the full search. */
async function backupSearch(base: string, query: string, signal?: AbortSignal): Promise<SearchResults> {
  const data = await request<BackupSearch>(`/search?q=${encodeURIComponent(query)}`, signal, base);
  const all = (data.results ?? []).map(({ source, ...track }) => ({ track, source }));
  const music = all.filter((entry) => entry.source === 'music');
  const songs = (music.length ? music : all).map((entry) => entry.track);
  const videos = music.length ? all.filter((entry) => entry.source !== 'music') : [];
  const card = (track: Track, kind: 'track' | 'video') => ({
    id: track.id,
    kind,
    title: track.title,
    subtitle: track.artist,
    artwork: track.thumbnail,
    duration: track.duration,
  });
  return {
    query,
    top: songs[0] && card(songs[0], 'track'),
    songs,
    albums: [],
    artists: [],
    playlists: [],
    videos: videos.map(({ track }) => card(track, 'video')),
  };
}

/** YouTube refused the cloud API's catalogue call, so it sent plain videos. */
const isPlainVideoSearch = (found: SearchResults) =>
  !found.albums.length && !found.artists.length && !found.playlists.length;

/**
 * Search the cloud API. It sleeps when idle and can fail to wake, so the
 * hosted function is asked as well when it is slow, fails, or only has plain
 * videos. A full catalogue answer always wins if it arrives in time.
 */
export async function searchMusic(query: string, signal?: AbortSignal): Promise<SearchResults> {
  const main = request<SearchResults>(`/search?q=${encodeURIComponent(query)}`, signal);
  const base = getBackupApiBase();
  if (!base) return main;

  const settled = main.then(
    (found) => ({ found }),
    (error: unknown) => ({ error })
  );
  let timer: ReturnType<typeof setTimeout> | undefined;
  const slow = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), BACKUP_AFTER_MS);
  });
  const early = await Promise.race([settled, slow]);
  clearTimeout(timer);
  signal?.throwIfAborted();
  if (early && 'found' in early && !isPlainVideoSearch(early.found)) return early.found;

  const backup = await backupSearch(base, query, signal).catch(() => null);
  if (backup?.songs.length) return backup;
  return main;
}

export function fetchAlbum(id: string, signal?: AbortSignal): Promise<AlbumDetail> {
  return request<AlbumDetail>(`/album/${encodeURIComponent(id)}`, signal);
}

export function fetchArtist(id: string, signal?: AbortSignal): Promise<ArtistDetail> {
  return request<ArtistDetail>(`/artist/${encodeURIComponent(id)}`, signal);
}

export function fetchPlaylist(id: string, signal?: AbortSignal): Promise<PlaylistDetail> {
  return request<PlaylistDetail>(`/playlist/${encodeURIComponent(id)}`, signal);
}

export async function fetchSuggestions(videoId: string): Promise<Track[]> {
  const path = `/suggestions/${encodeURIComponent(videoId)}`;
  try {
    const data = await request<{ results: Track[] }>(path);
    if (data.results?.length) return data.results;
  } catch {
    // The backup below may still answer.
  }
  const base = getBackupApiBase();
  if (!base) return [];
  try {
    return (await request<{ results: Track[] }>(path, undefined, base)).results || [];
  } catch {
    return [];
  }
}

export async function fetchLyrics(track: Track): Promise<LyricsResponse | null> {
  const params = new URLSearchParams({
    videoId: track.id,
    title: track.title,
    artist: track.artist,
  });
  if (track.album) params.set('album', track.album);
  if (track.duration) params.set('duration', String(Math.round(track.duration)));

  try {
    return await request<LyricsResponse>(`/lyrics?${params.toString()}`);
  } catch {
    return null;
  }
}

const WAKE_LIMIT_MS = 90_000;
const WAKE_POLL_MS = 3_000;

/**
 * Wake the hosted server and wait until it answers. Render starts a sleeping
 * free instance on the first request and keeps showing its loading page
 * until the server is up, so ask its health check until it returns JSON.
 * Resolves true once it is awake, false after a minute and a half.
 */
export async function wakeServer(signal?: AbortSignal): Promise<boolean> {
  const deadline = Date.now() + WAKE_LIMIT_MS;
  while (Date.now() < deadline) {
    if (signal?.aborted) return false;
    if (await checkHealth(10_000)) return true;
    await new Promise((resolve) => setTimeout(resolve, WAKE_POLL_MS));
  }
  return false;
}

export async function checkHealth(timeoutMs = 4000): Promise<boolean> {
  try {
    const res = await fetch(`${getApiBase()}/health`, {
      signal: AbortSignal.timeout(timeoutMs),
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });
    return res.ok && (res.headers.get('content-type') || '').includes('application/json');
  } catch {
    return false;
  }
}

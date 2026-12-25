import { keepPreviousData, queryOptions } from '@tanstack/react-query';
import type { Track } from '@/types';
import {
  fetchSuggestions,
  fetchAlbum,
  fetchArtist,
  fetchHome,
  fetchPlaylist,
  searchMusic,
} from './api';

export const homeQuery = () =>
  queryOptions({
    queryKey: ['home'],
    queryFn: ({ signal }) => fetchHome(signal),
    staleTime: 10 * 60 * 1000,
  });

/**
 * Candidates for "Picked for you": for each seed, its best song and that
 * song's radio. A seed that fails gives an empty list; the shelf is simply
 * smaller. Merge them with mergePicks.
 */
const PICK_SEED_TIMEOUT_MS = 9_000;

export const picksQuery = (seeds: string[]) =>
  queryOptions({
    queryKey: ['picks', seeds],
    enabled: seeds.length > 0,
    staleTime: 30 * 60 * 1000,
    // New seeds refresh the shelf in place instead of blanking it.
    placeholderData: keepPreviousData,
    queryFn: async ({ signal }) => {
      const lists = await Promise.all(
        seeds.map(async (seed): Promise<Track[]> => {
          // A slow seed must not hold up the shelf: give each one a few
          // seconds, keeping its best song if the radio is what's late.
          let best: Track | undefined;
          const work = (async () => {
            const results = await searchMusic(seed, signal);
            best = results.songs[0];
            if (!best) return [];
            const radio = await fetchSuggestions(best.id);
            return [best, ...radio];
          })();
          const late = new Promise<null>((resolve) => setTimeout(() => resolve(null), PICK_SEED_TIMEOUT_MS));
          try {
            const result = await Promise.race([work, late]);
            if (result) return result;
            return best ? [best] : [];
          } catch {
            return best ? [best] : [];
          }
        })
      );
      return lists;
    },
  });

export const searchQuery = (query: string) =>
  queryOptions({
    queryKey: ['search', query],
    queryFn: ({ signal }) => searchMusic(query, signal),
    enabled: query.trim().length > 0,
    staleTime: 5 * 60 * 1000,
  });

export const albumQuery = (id: string) =>
  queryOptions({
    queryKey: ['album', id],
    queryFn: async ({ signal }) => {
      const album = await fetchAlbum(id, signal);
      // Album tracks arrive without their own artwork; give each one the cover
      // so the player, queue and full-screen view never fall back to a glyph.
      return {
        ...album,
        tracks: album.tracks.map((track) => ({
          ...track,
          thumbnail: track.thumbnail || album.artwork,
          album: track.album || album.title,
          albumId: track.albumId || album.id,
        })),
      };
    },
    enabled: Boolean(id),
    staleTime: 30 * 60 * 1000,
  });

export const artistQuery = (id: string) =>
  queryOptions({
    queryKey: ['artist', id],
    queryFn: ({ signal }) => fetchArtist(id, signal),
    enabled: Boolean(id),
    staleTime: 30 * 60 * 1000,
  });

export const playlistQuery = (id: string) =>
  queryOptions({
    queryKey: ['playlist', id],
    queryFn: ({ signal }) => fetchPlaylist(id, signal),
    enabled: Boolean(id),
    staleTime: 15 * 60 * 1000,
  });

import type { MediaItem, Track } from '@/types';

/**
 * "Picked for you": songs found from what you search for and play.
 *
 * Seeds are your latest searches first, then the artists you play most.
 * Each seed is searched, and its best song and that song's radio become
 * candidates. The lists are interleaved so no one seed takes over, songs you
 * played lately are left out, and each song appears once. With no history
 * there are no seeds, and Home shows YouTube Music's own feed as before.
 */

export const MAX_SEARCH_SEEDS = 3;
export const MAX_ARTIST_SEEDS = 2;
export const MAX_PICKS = 20;

const norm = (text: string) => text.toLowerCase().replace(/\s+/g, ' ').trim();

/** The queries to look up, newest searches first, then your most played artists. */
export function pickSeeds(searches: string[], played: Track[], liked: Track[]): string[] {
  const seeds: string[] = [];
  const seen = new Set<string>();
  const add = (query: string) => {
    const key = norm(query);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    seeds.push(query.trim());
    return true;
  };

  let fromSearch = 0;
  for (const query of searches) {
    if (fromSearch === MAX_SEARCH_SEEDS) break;
    if (add(query)) fromSearch += 1;
  }

  // Favourites count twice: a heart says more than one play.
  const counts = new Map<string, { name: string; score: number }>();
  for (const [list, weight] of [
    [played, 1],
    [liked, 2],
  ] as const) {
    for (const track of list) {
      const name = track.artist?.trim();
      if (!name || /^unknown artist$/i.test(name)) continue;
      const key = norm(name);
      const entry = counts.get(key) ?? { name, score: 0 };
      entry.score += weight;
      counts.set(key, entry);
    }
  }
  const artists = [...counts.values()].sort((a, b) => b.score - a.score);
  let fromArtists = 0;
  for (const { name } of artists) {
    if (fromArtists === MAX_ARTIST_SEEDS) break;
    if (add(name)) fromArtists += 1;
  }

  return seeds;
}

const songKey = (track: Track) => `${norm(track.title)}|${norm(track.artist)}`;

/**
 * Interleave the candidate lists one song at a time, skipping songs you
 * played lately and songs already picked (by id, or by title and artist).
 */
export function mergePicks(lists: Track[][], exclude: Iterable<string>, limit = MAX_PICKS): Track[] {
  const skipIds = new Set(exclude);
  const usedIds = new Set<string>();
  const usedSongs = new Set<string>();
  const picks: Track[] = [];
  const longest = Math.max(0, ...lists.map((list) => list.length));

  for (let i = 0; i < longest && picks.length < limit; i += 1) {
    for (const list of lists) {
      const track = list[i];
      if (!track || skipIds.has(track.id) || usedIds.has(track.id) || usedSongs.has(songKey(track))) continue;
      usedIds.add(track.id);
      usedSongs.add(songKey(track));
      picks.push(track);
      if (picks.length === limit) break;
    }
  }
  return picks;
}

/** A pick as a cover on a shelf; tapping it plays the song. */
export function pickItem(track: Track): MediaItem {
  return {
    id: track.id,
    kind: 'track',
    title: track.title,
    subtitle: track.artist,
    artwork: track.thumbnail,
    duration: track.duration,
  };
}

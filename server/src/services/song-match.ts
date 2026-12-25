/**
 * Decides whether two catalogue entries are the same recording.
 *
 * Spotify and YouTube Music word the same song differently ("Song - 2011
 * Remaster" / "Song (Remastered)"), while covers, karaoke tracks and live takes
 * share its title. So a title is split into its name and its qualifiers:
 * harmless qualifiers are dropped, and the ones that mean another recording
 * have to agree on both sides.
 */

export interface SongRef {
  title: string;
  artist: string;
  /** Seconds. 0 or missing means unknown. */
  duration?: number;
}

/** `unreadable`: written in another script, or missing, so it proves nothing. */
type Verdict = 'same' | 'loose' | 'unreadable' | 'different';

/** Lengths this close back up a title that only partly agrees. */
const LOOSE_WINDOW_SECONDS = 10;
/** Lengths this close can stand in for a name that is unreadable. */
const TIGHT_WINDOW_SECONDS = 3;
/** Edits of one song (radio edit, album version) stay above this. */
const MIN_LENGTH_RATIO = 0.6;

const LETTERS: Record<string, string> = {
  ø: 'o', ł: 'l', đ: 'd', ð: 'd', þ: 'th', ß: 'ss', æ: 'ae', œ: 'oe', ı: 'i',
};
const ROMAN: Record<string, string> = { i: '1', ii: '2', iii: '3', iv: '4', v: '5' };

/** Qualifiers that make it another recording. */
const VERSION_WORDS = new Set([
  'live', 'unplugged', 'session', 'sessions', 'concert', 'acoustic', 'instrumental', 'karaoke',
  'cover', 'covers', 'tribute', 'demo', 'remix', 'remixed', 'rework', 'bootleg', 'mashup', 'dub',
  'vip', 'extended', 'reprise', 'rerecorded', 'recorded', 'slowed', 'sped', 'speed', 'reverb',
  'nightcore', '8d', 'drumless', 'acapella', 'cappella', 'orchestral', 'piano', 'lofi', 'part',
  'volume', 'chapter', 'medley', 'originally', 'style', 'loop',
]);
/** These only mean another recording when something names it ("Taylor's Version"). */
const NAMED_VERSION_WORDS = new Set(['version', 'edit', 'mix']);

const NEUTRAL_PHRASES =
  /\b(?:(?:radio|single|album|original|full|main|deluxe|standard|explicit|clean|mono|stereo|(?:19|20)\d\d)(?: (?:mono|stereo|digital|single|album))? (?:edit|version|mix)|m v)\b/g;
const NEUTRAL_WORDS =
  /^(?:remaster(?:ed|ing)?|digital(?:ly)?|mono|stereo|deluxe|expanded|anniversary|edition|bonus|track|explicit|clean|official|music|video|audio|lyrics?|visuali[sz]er|hd|hq|4k|mv|(?:19|20)\d\d)$/;
const FILLER = /^(?:the|a|an|at|in|on|of|by|from|and|for|to|dj)$/;

const BRACKETED = /[([]([^()[\]]*)[)\]]/g;
const DASH = /\s+[-–—]\s+/;
const FEATURING =
  /\s*[([]\s*(?:feat|ft|featuring|with)\b[^)\]]*[)\]]|\s+(?:feat|ft|featuring)\b\.?\s.*?(?=\s[-–—]\s|\s*[()[\]]|$)/gi;

function normalize(value: string): string {
  const folded = value
    .normalize('NFKD')
    // Accents only: vowel signs in Indic, Thai or Arabic text carry meaning.
    .replace(/[\u0300-\u036f]/g, '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/[øłđðþßæœı]/g, (letter) => LETTERS[letter])
    .replace(/['’‘`´]/g, '')
    .replace(/[&+]/g, ' and ');
  const words = folded.replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
  // Titles such as "???" or "★" have nothing left; compare them as written.
  if (!words) return folded.replace(/\s+/g, '');
  return words
    .replace(/\bpt\b/g, 'part')
    .replace(/\bvol\b/g, 'volume')
    .replace(
      /\b(part|volume|chapter) (i{1,3}|iv|v)\b/g,
      (_, word: string, numeral: string) => `${word} ${ROMAN[numeral]}`
    );
}

function sameText(a: string, b: string): boolean {
  return a === b || a.replace(/ /g, '') === b.replace(/ /g, '');
}

/** True when one is written in Latin letters and the other in another script. */
function scriptsDiffer(a: string, b: string): boolean {
  const latin = (value: string) => /\p{Script=Latin}/u.test(value);
  const other = (value: string) => /[^\p{Script=Latin}\P{L}]/u.test(value);
  return (
    (latin(a) && !other(a) && other(b) && !latin(b)) ||
    (latin(b) && !other(b) && other(a) && !latin(a))
  );
}

// ─── Titles ──────────────────────────────────────────────────

interface ParsedTitle {
  /** The name without its qualifiers, e.g. "satisfaction". */
  name: string;
  /** The name and its meaningful qualifiers, in reading order. */
  full: string;
  /** Which kind of other recording this is, e.g. "remix". */
  versions: Set<string>;
  /** What that recording is called, e.g. "skrillex". */
  versionNames: Set<string>;
  /** Remaining qualifiers, e.g. "pina colada song". */
  others: Set<string>;
  /** The title spells out one of the given artists: "Artist - Song". */
  namesArtist: boolean;
}

/** A qualifier without the words that never tell two recordings apart. */
function meaningful(qualifier: string): string {
  const words = normalize(qualifier)
    .replace(NEUTRAL_PHRASES, ' ')
    .split(' ')
    .filter((word) => word && !NEUTRAL_WORDS.test(word));
  // `From "Some Film"` says where a song was used, not which recording it is.
  const isOrigin = words[0] === 'from' || (words[0] === 'theme' && words[1] === 'from');
  return isOrigin && !words.some((word) => VERSION_WORDS.has(word)) ? '' : words.join(' ');
}

function parseTitle(title: string, artists: string[] = []): ParsedTitle {
  const source = title.replace(FEATURING, '');

  const segments = (text: string) => {
    const all = text.split(DASH).filter((part) => part.trim());
    const kept = all.filter((part) => !artists.some((name) => sameText(name, normalize(part))));
    return { all, kept: kept.length ? kept : all };
  };

  const { all, kept } = segments(source.replace(BRACKETED, ' '));
  const [name = source, ...suffixes] = kept;
  const [first = source, ...rest] = segments(
    source.replace(BRACKETED, (_, inner: string) => ` ${meaningful(inner)} `)
  ).kept;

  const parsed: ParsedTitle = {
    name: normalize(name),
    full: normalize([first, ...rest.map(meaningful)].join(' ')),
    versions: new Set(),
    versionNames: new Set(),
    others: new Set(),
    namesArtist: kept.length < all.length,
  };

  const brackets = [...source.matchAll(BRACKETED)].map((match) => match[1]);
  for (const qualifier of [...suffixes, ...brackets]) {
    const words = meaningful(qualifier).split(' ').filter((word) => word && !FILLER.test(word));
    const strong = words.filter((word) => VERSION_WORDS.has(word));
    const weak = words.filter((word) => NAMED_VERSION_WORDS.has(word));
    const names = words.filter((word) => !strong.includes(word) && !weak.includes(word));

    const kinds = strong.length ? strong : names.length ? weak : [];
    kinds.forEach((word) => parsed.versions.add(word));
    names.forEach((word) => (kinds.length ? parsed.versionNames : parsed.others).add(word));
  }
  return parsed;
}

function sameSet(a: Set<string>, b: Set<string>): boolean {
  return a.size === b.size && [...a].every((word) => b.has(word));
}

/** One side says nothing, or both mention something in common. */
function compatible(a: Set<string>, b: Set<string>): boolean {
  return !a.size || !b.size || [...a].some((word) => b.has(word));
}

function compareTitles(a: ParsedTitle, b: ParsedTitle): Verdict {
  if (sameText(a.full, b.full)) return 'same';
  if (!sameSet(a.versions, b.versions)) return 'different';
  if (!sameText(a.name, b.name)) return scriptsDiffer(a.name, b.name) ? 'unreadable' : 'different';
  if (sameSet(a.versionNames, b.versionNames) && sameSet(a.others, b.others)) return 'same';
  return compatible(a.versionNames, b.versionNames) && compatible(a.others, b.others)
    ? 'loose'
    : 'different';
}

// ─── Artists ─────────────────────────────────────────────────

function artistNames(artist: string): string[] {
  const clean = artist
    .replace(/\s+-\s+topic$/i, '')
    .replace(/vevo$/i, '')
    .replace(/\s+official$/i, '');
  const names = clean.split(/[,;&+/•()]|\s(?:and|x|feat\.?|ft\.?|featuring|with)\s/i);
  return [clean, ...names].map((name) => normalize(name).replace(/^the /, '')).filter(Boolean);
}

function compareArtists(a: string, b: string): Verdict {
  if ([a, b].some((name) => !name.trim() || /^unknown artist$/i.test(name.trim()))) {
    return 'unreadable';
  }
  const others = artistNames(b);
  if (artistNames(a).some((name) => others.some((other) => sameText(name, other)))) return 'same';
  return scriptsDiffer(a, b) ? 'unreadable' : 'different';
}

// ─── Public API ──────────────────────────────────────────────

/** Same title and artist, whatever the length. Live takes and remixes are other songs. */
export function isSameSong(a: SongRef, b: SongRef): boolean {
  return (
    compareTitles(parseTitle(a.title), parseTitle(b.title)) === 'same' &&
    compareArtists(a.artist, b.artist) === 'same'
  );
}

/**
 * The search result that is the wanted song, or null when none plausibly is.
 * `results` must be in search order.
 */
export function pickMatch<T extends SongRef>(wanted: SongRef, results: T[]): T | null {
  const wantedTitle = parseTitle(wanted.title);
  const wantedArtists = artistNames(wanted.artist);
  let best: T | null = null;
  let bestScore = Number.POSITIVE_INFINITY;

  for (const [rank, result] of results.entries()) {
    const resultTitle = parseTitle(result.title, wantedArtists);
    let title = compareTitles(wantedTitle, resultTitle);
    let artist = compareArtists(wanted.artist, result.artist);
    if (artist !== 'same' && resultTitle.namesArtist) {
      // Somebody else's upload of the song: believable only at the right length.
      artist = 'same';
      if (title === 'same') title = 'loose';
    }
    if (title === 'different' || artist === 'different') continue;

    const [a, b] = [wanted.duration || 0, result.duration || 0];
    const known = a > 0 && b > 0;
    const gap = known ? Math.abs(a - b) : LOOSE_WINDOW_SECONDS;

    if (title === 'unreadable') {
      // A romanised or translated title: trust only the top hit, by this artist.
      if (rank > 0 || artist !== 'same' || !known || gap > TIGHT_WINDOW_SECONDS) continue;
    } else if (artist === 'unreadable') {
      if (title !== 'same' || !known || gap > TIGHT_WINDOW_SECONDS) continue;
    } else if (title === 'loose') {
      if (gap > LOOSE_WINDOW_SECONDS) continue;
    } else if (known && Math.min(a, b) / Math.max(a, b) < MIN_LENGTH_RATIO) {
      continue;
    }

    const score = gap + (title === 'same' ? 0 : LOOSE_WINDOW_SECONDS);
    // Strict < keeps the earlier result on a tie.
    if (score < bestScore) {
      best = result;
      bestScore = score;
    }
  }

  return best;
}

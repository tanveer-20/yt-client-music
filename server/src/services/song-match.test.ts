// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { isSameSong, pickMatch, type SongRef } from './song-match.js';

const song = (title: string, artist: string, duration = 0): SongRef => ({ title, artist, duration });

const accepted: Array<[string, SongRef, SongRef]> = [
  ['identical', song('Creep', 'Radiohead', 239), song('Creep', 'Radiohead', 239)],
  ['remaster suffix', song('Here Comes The Sun - Remastered 2009', 'The Beatles', 185), song('Here Comes the Sun (Remastered 2009)', 'The Beatles', 186)],
  ['remaster on one side', song('Africa - 2011 Remaster', 'TOTO', 295), song('Africa', 'Toto', 296)],
  ['remastered version', song('Heroes - Remastered Version', 'David Bowie', 371), song('"Heroes"', 'David Bowie', 371)],
  ['featured artist', song('Get Lucky (feat. Pharrell Williams & Nile Rodgers)', 'Daft Punk, Pharrell Williams, Nile Rodgers', 369), song('Get Lucky', 'Daft Punk', 370)],
  ['featured artist without brackets', song('Get Lucky', 'Daft Punk', 369), song('Get Lucky feat. Pharrell Williams', 'Daft Punk', 370)],
  ['radio edit is the same song', song('Get Lucky - Radio Edit', 'Daft Punk', 248), song('Get Lucky', 'Daft Punk', 369)],
  ['accents and case', song('Déjà Vu', 'Beyoncé', 240), song('deja vu', 'BEYONCE', 241)],
  ['letters that do not decompose', song('Eple', 'Röyksopp', 217), song('Eple', 'Royksopp', 217)],
  ['punctuation', song("Don't Stop 'Til You Get Enough", 'Michael Jackson', 365), song('Don’t Stop ‘Til You Get Enough', 'Michael Jackson', 366)],
  ['leading bracket', song("(I Can't Get No) Satisfaction - Mono", 'The Rolling Stones', 222), song("(I Can't Get No) Satisfaction", 'The Rolling Stones', 223)],
  ['bracket written out', song("Don't You (Forget About Me)", 'Simple Minds', 260), song("Don't You Forget About Me", 'Simple Minds', 261)],
  ['subtitle on one side', song('Escape', 'Rupert Holmes', 276), song('Escape (The Piña Colada Song)', 'Rupert Holmes', 277)],
  ['film credit', song('Tum Hi Ho (From "Aashiqui 2")', 'Mithoon, Arijit Singh', 262), song('Tum Hi Ho', 'Arijit Singh', 262)],
  ['ampersand', song('Mrs. Robinson', 'Simon & Garfunkel', 244), song('Mrs. Robinson', 'Simon and Garfunkel', 244)],
  ['topic channel', song('Yellow', 'Coldplay', 267), song('Yellow', 'Coldplay - Topic', 267)],
  ['part numbers', song('Another Brick in the Wall, Pt. 2', 'Pink Floyd', 239), song('Another Brick In The Wall (Part II)', 'Pink Floyd', 239)],
  ['live on both sides', song('Alive - Live', 'Pearl Jam', 340), song('Alive (Live)', 'Pearl Jam', 342)],
  ['live version', song('Alive - Live Version', 'Pearl Jam', 340), song('Alive (Live)', 'Pearl Jam', 342)],
  ['named remix', song('Cola - Joris Voorn Remix', 'CamelPhat, Elderbrook', 420), song('Cola (Joris Voorn Remix)', 'CamelPhat & Elderbrook', 421)],
  ['Japanese', song('夜に駆ける', 'YOASOBI', 261), song('夜に駆ける', 'YOASOBI', 262)],
  ['romanised title, same length', song('夜に駆ける', 'YOASOBI', 261), song('Yoru ni Kakeru', 'YOASOBI', 262)],
  ['Hindi', song('केसरिया', 'अरिजीत सिंह', 268), song('केसरिया', 'अरिजीत सिंह', 268)],
  ['artist in another script', song('Группа крови', 'Кино', 285), song('Группа крови', 'Kino', 286)],
  ['fan upload with the artist in the title', song('Da Funk', 'Daft Punk', 329), song('Daft Punk - Da Funk (original version) [HQ]', 'aftkt', 330)],
  ['VEVO upload', song('Hello', 'Adele', 295), song('Adele - Hello (Official Music Video)', 'AdeleVEVO', 366)],
  ['symbols only', song('???', 'Artist', 100), song('???', 'Artist', 100)],
];

const rejected: Array<[string, SongRef, SongRef]> = [
  ['another song by the artist', song('Karma Police', 'Radiohead', 264), song('Creep', 'Radiohead', 264)],
  ['same title, other artist', song('Hello', 'Adele', 295), song('Hello', 'Lionel Richie', 295)],
  ['karaoke', song('Hello', 'Adele', 295), song('Hello (Karaoke Version)', 'Adele', 295)],
  ['tribute band', song('Bohemian Rhapsody', 'Queen', 354), song('Bohemian Rhapsody', 'Queen Tribute Band', 354)],
  ['cover upload naming the artist', song('Hello', 'Adele', 295), song('Adele - Hello (cover)', 'Some Singer', 295)],
  ['live take instead of the studio one', song('Alive', 'Pearl Jam', 341), song('Alive (Live)', 'Pearl Jam', 341)],
  ['studio take instead of the live one', song('Alive - Live', 'Pearl Jam', 341), song('Alive', 'Pearl Jam', 341)],
  ['another remix', song('Cola - Joris Voorn Remix', 'CamelPhat', 420), song('Cola (Mousse T. Remix)', 'CamelPhat', 420)],
  ['re-recording', song('Love Story', 'Taylor Swift', 236), song("Love Story (Taylor's Version)", 'Taylor Swift', 236)],
  ['another part', song('Interlude (Part 1)', 'Artist', 90), song('Interlude (Part 2)', 'Artist', 90)],
  ['sped up', song('Escapism', 'RAYE', 272), song('Escapism (Sped Up)', 'RAYE', 230)],
  ['hour-long loop', song('Yellow', 'Coldplay', 267), song('Yellow', 'Coldplay', 3600)],
  ['fan upload of another length', song('Da Funk', 'Daft Punk', 329), song('Daft Punk - Da Funk', 'aftkt', 600)],
  ['romanised title of another length', song('夜に駆ける', 'YOASOBI', 261), song('Gunjou', 'YOASOBI', 248)],
  ['nothing readable in common', song('夜に駆ける', 'ヨアソビ', 261), song('Yoru ni Kakeru', 'Yoasobi', 261)],
  ['unknown artist, unknown length', song('Hello', 'Adele', 295), song('Hello', 'Unknown Artist')],
];

describe('pickMatch', () => {
  it.each(accepted)('accepts: %s', (_, wanted, result) => {
    expect(pickMatch(wanted, [result])).toBe(result);
  });

  it.each(rejected)('rejects: %s', (_, wanted, result) => {
    expect(pickMatch(wanted, [result])).toBeNull();
  });

  it('returns null without results', () => {
    expect(pickMatch(song('Creep', 'Radiohead', 239), [])).toBeNull();
  });

  it('skips a wrong first result and takes the right one below it', () => {
    const right = song('Creep', 'Radiohead', 239);
    expect(pickMatch(song('Creep', 'Radiohead', 239), [song('No Surprises', 'Radiohead', 239), right])).toBe(right);
  });

  it('prefers the closest length, and search order on a tie', () => {
    const wanted = song('One More Time', 'Daft Punk', 320);
    const album = song('One More Time', 'Daft Punk', 321);
    const short = song('One More Time', 'Daft Punk', 236);
    expect(pickMatch(wanted, [short, album])).toBe(album);
    expect(pickMatch(wanted, [album, { ...album }])).toBe(album);
  });

  it('works when Spotify gives no length', () => {
    const first = song('Creep', 'Radiohead', 239);
    expect(pickMatch(song('Creep', 'Radiohead'), [first, song('Creep', 'Radiohead', 500)])).toBe(first);
  });

  it('trusts a romanised title only for the top hit', () => {
    const results = [song('Idol', 'Someone Else', 261), song('Gunjou', 'YOASOBI', 261)];
    expect(pickMatch(song('夜に駆ける', 'YOASOBI', 261), results)).toBeNull();
  });
});

describe('isSameSong', () => {
  it('sees through the video and album versions of a song', () => {
    expect(isSameSong(song('Creep (Official Video)', 'Radiohead'), song('Creep', 'Radiohead'))).toBe(true);
  });

  it('keeps live takes and other songs apart', () => {
    expect(isSameSong(song('Creep (Live)', 'Radiohead'), song('Creep', 'Radiohead'))).toBe(false);
    expect(isSameSong(song('Yellow', 'Coldplay'), song('Creep', 'Radiohead'))).toBe(false);
  });
});

import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Track } from '@/types';

const song = (id: string, thumbnail = ''): Track => ({ id, title: id, artist: 'x', duration: 1, thumbnail });
const saved = (key: string) => JSON.parse(localStorage.getItem(key)!).state;
const ids = (tracks: Track[]) => tracks.map((track) => track.id).join();

/** Another tab: the same code and the same storage, with its own copy of the state. */
async function openTab() {
  vi.resetModules();
  const { useLibraryStore } = await import('./library');
  const { useLocalPlaylists } = await import('@/library/store');
  return { library: useLibraryStore.getState, playlists: useLocalPlaylists.getState };
}

/** Clears the data and tells the tabs of earlier tests, which share this window. */
function clearStorage() {
  localStorage.clear();
  window.dispatchEvent(new StorageEvent('storage', { key: null }));
}

// No `storage` event is fired here unless a test does it, so each tab is as far
// behind as a tab can be.
describe('stores shared between tabs', () => {
  beforeEach(clearStorage);

  it('loads data saved by earlier versions', async () => {
    localStorage.setItem('rem-library', JSON.stringify({ state: { liked: [song('a')], recent: [] }, version: 0 }));
    expect((await openTab()).library().isLiked('a')).toBe(true);
  });

  it('keeps likes, unlikes and recents from both tabs', async () => {
    const a = await openTab();
    a.library().toggleLike(song('old'));
    const b = await openTab();
    a.library().toggleLike(song('1'));
    a.library().addRecent(song('1'));
    b.library().toggleLike(song('2'));
    b.library().addRecent(song('2'));
    a.library().toggleLike(song('old'));
    b.library().fillArtwork('1', 'cover');
    expect(ids(saved('rem-library').liked)).toBe('2,1');
    expect(ids(saved('rem-library').recent)).toBe('2,1');
    expect(saved('rem-library').recent[1].thumbnail).toBe('cover');
  });

  it('does what the heart showed when the other tab got there first', async () => {
    const [a, b] = [await openTab(), await openTab()];
    a.library().toggleLike(song('1'));
    b.library().toggleLike(song('1'));
    expect(ids(saved('rem-library').liked)).toBe('1');
  });

  it('merges playlist edits and does not bring back a deleted playlist', async () => {
    const a = await openTab();
    const kept = a.playlists().create('Kept')!;
    const gone = a.playlists().create('Gone')!;
    const b = await openTab();
    a.playlists().addTrack(kept.id, song('1'));
    b.playlists().addTrack(kept.id, song('2'));
    a.playlists().removeTrack(kept.id, '1');
    a.playlists().remove(gone.id);
    b.playlists().addTrack(kept.id, song('3'));
    b.playlists().rename(gone.id, 'Still here?');
    expect(saved('rem-local-playlists').playlists).toHaveLength(1);
    expect(ids(saved('rem-local-playlists').playlists[0].tracks)).toBe('2,3');
  });

  it('makes an edit again when another tab saved over it without seeing it', async () => {
    const a = await openTab();
    a.library().toggleLike(song('old'));
    const b = await openTab();
    const before = localStorage.getItem('rem-library')!;
    a.library().toggleLike(song('old'));
    a.library().toggleLike(song('1'));
    localStorage.setItem('rem-library', before); // what b still sees
    b.library().toggleLike(song('2'));
    expect(ids(saved('rem-library').liked)).toBe('2,old');
    window.dispatchEvent(new StorageEvent('storage', { key: 'rem-library' }));
    expect(ids(saved('rem-library').liked)).toBe('1,2');
    expect(ids(b.library().liked)).toBe('1,2');
    // An edit the other tab did see is not made again.
    b.library().toggleLike(song('1'));
    window.dispatchEvent(new StorageEvent('storage', { key: 'rem-library' }));
    expect(ids(a.library().liked)).toBe('2');
  });

  it('shows changes from another tab, including cleared data', async () => {
    const [a, b] = [await openTab(), await openTab()];
    a.library().toggleLike(song('1'));
    window.dispatchEvent(new StorageEvent('storage', { key: 'rem-library' }));
    expect(b.library().isLiked('1')).toBe(true);
    clearStorage();
    expect(b.library().liked).toEqual([]);
  });
});

describe('local playlist songs', () => {
  beforeEach(clearStorage);

  it('ignores a song that is already there and moves songs within bounds', async () => {
    const { playlists } = await openTab();
    const { id } = playlists().create(' Mix ')!;
    for (const name of ['1', '2', '3', '2']) playlists().addTrack(id, song(name));
    const order = () => ids(playlists().playlists[0].tracks);
    expect(order()).toBe('1,2,3');
    playlists().moveTrack(id, '3', -1);
    expect(order()).toBe('1,3,2');
    playlists().moveTrack(id, '1', -1);
    playlists().moveTrack(id, '2', 1);
    expect(order()).toBe('1,3,2');
    playlists().rename(id, '   ');
    expect(playlists().playlists[0].title).toBe('Mix');
  });
});

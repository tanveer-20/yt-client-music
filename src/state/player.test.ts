import { beforeEach, describe, expect, it } from 'vitest';
import type { Track } from '@/types';
import { usePlayerStore } from './player';

const song = (n: number): Track => ({ id: `song-${n}`, title: `Song ${n}`, artist: 'Artist', thumbnail: '', duration: 100 });
const songs = (count: number) => Array.from({ length: count }, (_, i) => song(i + 1));

const player = () => usePlayerStore.getState();
const order = (queue: Track[] | null) => queue?.map((t) => Number(t.id.slice(5)));

/** The song the queue says is current must be the song that is playing. */
function expectPlaying(n: number) {
  expect(player().currentTrack?.id).toBe(`song-${n}`);
  expect(player().queue[player().queueIndex]?.id).toBe(`song-${n}`);
}

beforeEach(() => {
  usePlayerStore.setState(usePlayerStore.getInitialState(), true);
});

describe('playQueue with shuffle on', () => {
  beforeEach(() => usePlayerStore.setState({ shuffle: true }));

  it('plays the chosen song first and shuffles the rest', () => {
    const list = songs(30);
    player().playQueue(list, 4);

    expectPlaying(5);
    expect(player().queueIndex).toBe(0);
    expect(order(player().queue)).not.toEqual([5, ...order(list)!.filter((n) => n !== 5)]);
    expect(order(player().queue)!.sort((a, b) => a - b)).toEqual(order(list));
  });

  it('restores the original order when shuffle is turned off', () => {
    player().playQueue(songs(30), 4);
    player().next();
    const current = Number(player().currentTrack!.id.slice(5));
    player().toggleShuffle();

    expect(order(player().queue)).toEqual(order(songs(30)));
    expectPlaying(current);
  });

  it('keeps the given order with keepOrder', () => {
    player().playQueue(songs(30), 4, 'Party', { keepOrder: true });

    expect(order(player().queue)).toEqual(order(songs(30)));
    expectPlaying(5);
    expect(player().shuffle).toBe(true);
  });

  it('jumps within the queue without reshuffling', () => {
    player().playQueue(songs(10), 0, 'Album');
    const before = order(player().queue)!;
    const request = player().playRequestId;
    player().playAt(6);

    expect(order(player().queue)).toEqual(before);
    expectPlaying(before[6]);
    expect(player().playRequestId).toBe(request + 1);
    player().toggleShuffle();
    expect(order(player().queue)).toEqual(order(songs(10)));
  });

  it('carries queue edits over when shuffle is turned off', () => {
    player().playQueue(songs(5), 0);
    player().enqueue(song(8));
    player().playNext(song(9));
    player().removeAt(player().queue.findIndex((t) => t.id === 'song-3'));
    player().toggleShuffle();

    expect(order(player().queue)).toEqual([1, 9, 2, 4, 5, 8]);
    expectPlaying(1);
  });
});

describe('playNext', () => {
  beforeEach(() => player().playQueue(songs(6), 3));

  it.each([
    ['an earlier song', 2, [1, 3, 4, 2, 5, 6]],
    ['a later song', 6, [1, 2, 3, 4, 6, 5]],
    ['a new song', 9, [1, 2, 3, 4, 9, 5, 6]],
    ['the current song', 4, [1, 2, 3, 4, 5, 6]],
  ])('keeps your place for %s', (_, added, expected) => {
    player().playNext(song(added));

    expect(order(player().queue)).toEqual(expected);
    expectPlaying(4);
    player().next();
    expectPlaying(expected[expected.indexOf(4) + 1]);
  });

  it('starts playing when the queue is empty', () => {
    player().clearQueue();
    player().playNext(song(1));

    expectPlaying(1);
  });
});

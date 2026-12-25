import { describe, expect, it } from 'vitest';
import { mergePicks, pickSeeds } from './picks';
import type { Track } from '@/types';

const t = (id: string, title = id, artist = 'A'): Track => ({ id, title, artist, thumbnail: '', duration: 0 });

describe('pickSeeds', () => {
  it('has no seeds without history, so Home keeps the YouTube Music feed', () => {
    expect(pickSeeds([], [], [])).toEqual([]);
  });

  it('puts the newest searches first, at most three, without repeats', () => {
    expect(pickSeeds(['lofi', 'Arijit Singh', 'LOFI ', 'jazz', 'rock'], [], [])).toEqual([
      'lofi',
      'Arijit Singh',
      'jazz',
    ]);
  });

  it('adds the most played artists, counting favourites twice', () => {
    const played = [t('1', 'a', 'Ed'), t('2', 'b', 'Ed'), t('3', 'c', 'Sia')];
    const liked = [t('4', 'd', 'Sia'), t('5', 'e', 'Adele')];
    expect(pickSeeds([], played, liked)).toEqual(['Sia', 'Ed']);
  });

  it('does not repeat an artist already searched for, and skips unknown artists', () => {
    const played = [t('1', 'a', 'Unknown artist'), t('2', 'b', 'ed'), t('3', 'c', 'Sia')];
    expect(pickSeeds(['Ed'], played, [])).toEqual(['Ed', 'Sia']);
  });
});

describe('mergePicks', () => {
  it('takes one song from each seed in turn', () => {
    const picks = mergePicks([[t('a1'), t('a2')], [t('b1'), t('b2')]], []);
    expect(picks.map((x) => x.id)).toEqual(['a1', 'b1', 'a2', 'b2']);
  });

  it('leaves out songs played lately and repeats, by id or by title and artist', () => {
    const picks = mergePicks(
      [
        [t('a1'), t('x', 'Song', 'Band')],
        [t('a1'), t('y', 'song ', 'band'), t('b2')],
      ],
      ['b2']
    );
    expect(picks.map((x) => x.id)).toEqual(['a1', 'x']);
  });

  it('stops at the limit', () => {
    const many = Array.from({ length: 30 }, (_, i) => t(`s${i}`));
    expect(mergePicks([many], [], 5)).toHaveLength(5);
  });
});

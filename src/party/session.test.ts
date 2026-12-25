import { act, createElement, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePlayerStore } from '@/state/player';
import type { Track } from '@/types';
import { joinRoom, leaveRoom, usePartyStore } from './session';
import type { PartyPlayback, PartyRole } from './types';
import { useParty } from './useParty';

class FakeSocket {
  static OPEN = 1;
  static all: FakeSocket[] = [];
  readyState = 1;
  sent: Array<Record<string, any>> = [];
  onopen?: () => void;
  onmessage?: (event: { data: string }) => void;
  onclose?: (event: { code: number; reason: string }) => void;
  constructor(readonly url: string) {
    FakeSocket.all.push(this);
  }
  send(data: string) {
    this.sent.push(JSON.parse(data));
  }
  close(code = 1000) {
    this.readyState = 3;
    this.closedWith = code;
  }
  closedWith: number | null = null;
  receive(type: string, payload: Record<string, unknown> = {}) {
    this.onmessage?.({ data: JSON.stringify({ type, ...payload }) });
  }
  states() {
    return this.sent.filter((frame) => frame.type === 'state');
  }
}

const track = (id: string): Track => ({ id, title: id.toUpperCase(), artist: 'X', thumbnail: '', duration: 200 });
const queue = ['a', 'b', 'c'].map(track);
const playback = (over: Partial<PartyPlayback> = {}): PartyPlayback => ({
  trackId: 'a',
  title: 'A',
  artist: 'X',
  duration: 200,
  position: 50,
  playing: true,
  loading: false,
  rate: 1,
  updatedAt: Date.now(),
  ...over,
});
const members = (host: string) => ['me', 'other'].map((id) => ({ id, name: id, colour: '', role: id === host ? 'host' : 'guest' }));

const player = () => usePlayerStore.getState();
const last = <T,>(items: T[]): T => items[items.length - 1];
const settle = () => new Promise((resolve) => setTimeout(resolve));

function join(role: PartyRole, room: PartyPlayback | null) {
  joinRoom({ room: 'ABC234', name: 'Me', ...(role === 'host' ? { token: 't' } : {}) });
  const socket = last(FakeSocket.all);
  socket.onopen?.();
  socket.receive('welcome', {
    memberId: 'me',
    role,
    serverTime: Date.now(),
    room: { code: 'ABC234', name: 'Room', hostName: 'Host' },
    members: members(role === 'host' ? 'me' : 'other'),
    playback: room,
    queue: room ? queue : [],
    queueIndex: 0,
    contextLabel: '',
  });
  return socket;
}

beforeEach(() => {
  FakeSocket.all = [];
  vi.stubGlobal('WebSocket', FakeSocket);
  usePlayerStore.setState({ queue: [], queueIndex: -1, currentTrack: null, state: 'idle', progress: 0, duration: 0, shuffle: false });
});
afterEach(() => {
  leaveRoom();
  sessionStorage.clear();
  vi.unstubAllGlobals();
});

describe('the party session', () => {
  it('survives the page closing, opens one socket in StrictMode, and ends on Leave', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    sessionStorage.setItem('rem-party', JSON.stringify({ room: 'ABC234', name: 'Me', token: 't' }));
    const Page = () => createElement('p', null, useParty().status);
    const show = async () => {
      const root = createRoot(document.createElement('div'));
      await act(async () => root.render(createElement(StrictMode, null, createElement(Page))));
      return () => act(async () => root.unmount());
    };

    await (await show())();
    await (await show())();
    expect(FakeSocket.all).toHaveLength(1);
    expect(FakeSocket.all[0].closedWith).toBeNull();
    expect(FakeSocket.all[0].url).toContain('role=host&token=t');

    leaveRoom();
    expect(FakeSocket.all[0].closedWith).toBe(1000);
    expect(sessionStorage.getItem('rem-party')).toBeNull();
    expect(usePartyStore.getState().status).toBe('idle');
  });

  it('stops for good when the server refuses the join', () => {
    const socket = join('guest', null);
    socket.onclose?.({ code: 4000, reason: 'This room does not exist.' });
    expect(usePartyStore.getState()).toMatchObject({ status: 'closed', closedReason: 'This room does not exist.' });
    expect(sessionStorage.getItem('rem-party')).toBeNull();
  });
});

describe('a host', () => {
  it('publishes pause and seek from anywhere, and sends the queue only when it changes', () => {
    player().playQueue(queue, 0);
    player().setState('playing');
    const socket = join('host', null);
    player().pause();
    player().seek(90);

    expect(socket.states()).toMatchObject([
      { playback: { trackId: 'a', playing: true }, index: 0, seek: false },
      { playback: { playing: false } },
      { playback: { position: 90 }, seek: true },
    ]);
    expect(socket.states().map((state) => state.queue?.length)).toEqual([3, undefined, undefined]);
  });

  it('takes over the music of the room after a reload instead of silencing it', async () => {
    const socket = join('host', playback());
    expect(player()).toMatchObject({ currentTrack: { id: 'a' }, state: 'loading' });
    expect(socket.states()).toEqual([]);

    player().setState('playing');
    await settle();
    expect(player().seekTarget).toBeCloseTo(50, 0);
    expect(last(socket.states())).toMatchObject({ playback: { trackId: 'a', playing: true } });
  });
});

describe('a guest', () => {
  const inSync = async (room = playback()) => {
    const socket = join('guest', room);
    player().setState('playing');
    await settle();
    return socket;
  };

  it('plays the same order even with shuffle on', async () => {
    usePlayerStore.setState({ shuffle: true });
    await inSync();
    expect(player().queue.map((item) => item.id)).toEqual(['a', 'b', 'c']);
    expect(player().progress).toBeCloseTo(50, 0);
  });

  it('is pulled back after skipping, and never publishes', async () => {
    const socket = await inSync();
    player().next();
    await settle();
    expect(player().currentTrack?.id).toBe('a');
    expect(socket.states()).toEqual([]);
  });

  it('asks the host when pressing play in a paused party', async () => {
    const socket = await inSync();
    socket.receive('state', { playback: playback({ playing: false }), queueIndex: 0 });
    await expect.poll(() => player().state).toBe('paused');
    player().play();
    await expect.poll(() => player().state).toBe('paused');
    expect(socket.sent.filter((frame) => frame.type === 'control')).toEqual([{ type: 'control', action: 'play' }]);
  });

  it('starts publishing as the new host, and stops when the host returns', async () => {
    const socket = await inSync();
    socket.receive('members', { members: members('me') });
    expect(usePartyStore.getState().role).toBe('host');
    player().pause();
    expect(last(socket.states())).toMatchObject({ playback: { playing: false } });

    socket.receive('members', { members: members('other') });
    const published = socket.states().length;
    socket.receive('state', { playback: playback({ trackId: 'b', title: 'B' }), queueIndex: 1 });
    expect(player().currentTrack?.id).toBe('b');
    expect(socket.states()).toHaveLength(published);
  });
});

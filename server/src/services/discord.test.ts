// @vitest-environment node
import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const sockets = vi.hoisted(() => [] as FakeSocket[]);

interface FakeSocket extends EventEmitter {
  sent: { op: number; d: { activities?: { details: string }[] } }[];
  readyState: number;
}

vi.mock('ws', async () => {
  const { EventEmitter: Emitter } = await import('node:events');
  class Fake extends Emitter {
    static OPEN = 1;
    readyState = 1;
    sent: unknown[] = [];
    constructor() {
      super();
      sockets.push(this as unknown as FakeSocket);
    }
    send(data: string) {
      this.sent.push(JSON.parse(data));
    }
    close() {}
    terminate() {}
  }
  return { default: Fake };
});

const TOKEN_A = 'token-a-0123456789-0123456789';
const TOKEN_B = 'token-b-0123456789-0123456789';
const song = { title: 'Private song', artist: 'QA' };

let discord: typeof import('./discord');

const ready = (socket: FakeSocket, username = 'alice') =>
  socket.emit('message', JSON.stringify({ op: 0, t: 'READY', d: { user: { id: '42', username } } }));

async function connectAs(token: string, key?: string) {
  const attempt = discord.connect(token, undefined, key);
  ready(sockets.at(-1)!);
  return attempt;
}

beforeEach(async () => {
  vi.useFakeTimers();
  vi.resetModules();
  sockets.length = 0;
  discord = await import('./discord');
});

afterEach(() => vi.useRealTimers());

describe('discord ownership', () => {
  it('shows the account and activity only to the holder of the key', async () => {
    const { ownerKey, ...status } = await connectAs(TOKEN_A);
    discord.setActivity(song, ownerKey);

    expect(status).toMatchObject({ owned: true, connected: true, username: 'alice', userId: '42' });
    expect(discord.getStatus(ownerKey).activity?.title).toBe('Private song');
    for (const key of [undefined, '', 'guess', `${ownerKey}x`]) {
      const seen = discord.getStatus(key);
      expect(seen).toMatchObject({ owned: false, connected: false });
      expect(JSON.stringify(seen)).not.toMatch(/alice|42|Private/);
    }
  });

  it('refuses activity and disconnect without the key', async () => {
    const { ownerKey } = await connectAs(TOKEN_A);

    expect(() => discord.setActivity(song, undefined)).toThrow(discord.DiscordAccessError);
    expect(() => discord.clearActivity('guess')).toThrow(discord.DiscordAccessError);
    expect(() => discord.disconnect('guess')).toThrow(discord.DiscordAccessError);
    expect(discord.getStatus(ownerKey)).toMatchObject({ connected: true, activity: null });
  });

  it('lets only the owner, or the same Discord token, replace a connection', async () => {
    const first = await connectAs(TOKEN_A);
    await expect(discord.connect(TOKEN_B)).rejects.toMatchObject({ status: 409 });
    expect(discord.getStatus(first.ownerKey).connected).toBe(true);

    const second = await connectAs(TOKEN_A);
    expect(discord.getStatus(first.ownerKey).owned).toBe(false);

    const third = await connectAs(TOKEN_B, second.ownerKey);
    expect(discord.getStatus(third.ownerKey).connected).toBe(true);
  });

  it('is free for anyone after a disconnect', async () => {
    const { ownerKey } = await connectAs(TOKEN_A);
    discord.disconnect(ownerKey);

    expect(discord.disconnect(ownerKey).owned).toBe(false);
    expect((await connectAs(TOKEN_B)).connected).toBe(true);
  });
});

describe('discord activity', () => {
  it('stores nothing when Discord is not connected', async () => {
    expect(() => discord.setActivity(song, undefined)).toThrow();

    const { ownerKey } = await connectAs(TOKEN_A);
    discord.setActivity(song, ownerKey);
    sockets[0].emit('close', 4004, Buffer.from(''));
    expect(discord.getStatus(ownerKey)).toMatchObject({ connected: false, username: null, activity: null });
    expect(discord.getStatus(ownerKey).error).toMatch(/4004/);
    expect(() => discord.setActivity(song, ownerKey)).toThrow(/not connected/);
    expect(discord.getStatus(ownerKey).activity).toBeNull();
  });

  it('clears what is shown', async () => {
    const { ownerKey } = await connectAs(TOKEN_A);
    discord.setActivity(song, ownerKey);
    expect(sockets[0].sent.at(-1)?.d.activities).toMatchObject([{ details: 'Private song' }]);

    expect(discord.clearActivity(ownerKey).activity).toBeNull();
    expect(sockets[0].sent.at(-1)?.d.activities).toEqual([]);
  });

  it('sends a song chosen during a reconnect once it is back', async () => {
    const { ownerKey } = await connectAs(TOKEN_A);
    sockets[0].emit('close', 1006, Buffer.from(''));
    expect(discord.setActivity(song, ownerKey)).toMatchObject({ connected: false, connecting: true });

    vi.advanceTimersByTime(1000);
    ready(sockets[1]);
    expect(sockets[1].sent.at(-1)?.d.activities).toMatchObject([{ details: 'Private song' }]);
  });
});

it('does not keep retrying a first connection whose key nobody received', async () => {
  const attempt = discord.connect(TOKEN_A);
  sockets[0].emit('close', 1006, Buffer.from(''));

  await expect(attempt).rejects.toThrow(/1006/);
  vi.advanceTimersByTime(60_000);
  expect(sockets).toHaveLength(1);
  expect((await connectAs(TOKEN_B)).connected).toBe(true);
});

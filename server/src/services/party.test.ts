// @vitest-environment node
import { createServer, type Server } from 'node:http';
import { connect, type AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { attachPartyServer, createRoom } from './party.js';

type Message = Record<string, any>;

let server: Server;
let clients: WebSocket[];

beforeEach(async () => {
  clients = [];
  server = createServer();
  attachPartyServer(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
});

afterEach(async () => {
  for (const client of clients) client.terminate();
  await new Promise((resolve) => server.close(resolve));
});

/** A connected member that records what it receives. */
async function join(query: Record<string, string>) {
  const { port } = server.address() as AddressInfo;
  const socket = new WebSocket(`ws://127.0.0.1:${port}/api/party/ws?${new URLSearchParams(query)}`);
  clients.push(socket);
  const messages: Message[] = [];
  const closed = new Promise<{ code: number; reason: string }>((resolve) =>
    socket.on('close', (code, reason) => resolve({ code, reason: String(reason) }))
  );
  socket.on('message', (data) => messages.push(JSON.parse(String(data))));
  socket.on('error', () => {});
  await new Promise((resolve) => socket.on('open', resolve));

  const member = {
    socket,
    messages,
    closed,
    send: (frame: unknown) => socket.send(typeof frame === 'string' ? frame : JSON.stringify(frame)),
    of: (type: string) => messages.filter((message) => message.type === type),
    /** Wait until the server has handled everything sent so far. */
    settle: async () => {
      const before = member.of('pong').length;
      member.send({ type: 'ping', clientTime: 1 });
      await expect.poll(() => member.of('pong').length).toBeGreaterThan(before);
    },
    role: () => {
      const { memberId } = member.of('welcome')[0];
      return member.of('members').at(-1)?.members.find((m: Message) => m.id === memberId)?.role;
    },
  };
  return member;
}

const hostCount = (message: Message) => message.members.filter((m: Message) => m.role === 'host').length;
const song = { trackId: 'a', title: 'A', artist: 'X', duration: 200, position: 10, playing: true };
const queue = [{ id: 'a', title: 'A' }, { id: 'b', title: 'B' }];

describe('bad frames', () => {
  const unprintable = { toString: 1, valueOf: 1 };
  const deep = `${'['.repeat(50_000)}${']'.repeat(50_000)}`;
  const values = [null, 0, -1, 'x', true, [], [null], {}, unprintable];
  const frames: unknown[] = [
    '{bad',
    '',
    deep,
    ...values,
    ...values.flatMap((value) => [
      { type: value },
      { type: 'state', playback: value },
      { type: 'state', playback: song, queue: value, index: value, contextLabel: value },
      { type: 'state', playback: song, queue: [value] },
      ...Object.keys(song).map((key) => ({ type: 'state', playback: { ...song, [key]: value } })),
      { type: 'state', playback: song, queue: [{ id: value, title: value, artist: value, duration: value }] },
      { type: 'queue', queue: value, index: value },
      { type: 'queue', queue: [value] },
      { type: 'control', action: value },
      { type: 'control', action: 'seek', position: value },
      { type: 'kick', memberId: value },
      { type: 'ping', clientTime: value },
    ]),
    `{"type":"state","playback":{"trackId":"a","title":"A"},"queue":[{"id":"a","extra":${deep}}]}`,
  ];

  it.each(['host', 'guest'])('from a %s never stop the server', async (role) => {
    const room = createRoom({});
    const watcher = await join({ room: room.code });
    const sender = await join({ room: room.code, role, ...(role === 'host' && { token: room.token }) });

    for (const frame of frames) sender.send(frame);
    sender.socket.send(Buffer.from([0, 1, 2, 255]));
    await sender.settle();
    await watcher.settle();

    expect(sender.of('error').length).toBeGreaterThan(0);
    for (const { queue: shared } of watcher.of('state')) {
      for (const track of shared ?? []) expect(typeof track.title).toBe('string');
    }
  });

  it('survives an oversized frame, also from someone without a room', async () => {
    const room = createRoom({});
    const watcher = await join({ room: room.code });
    const big = await join({ room: room.code });
    big.send('x'.repeat(600 * 1024));
    expect((await big.closed).code).toBe(1009);

    // In the same packet as the request, so it arrives before the refusal is sent.
    const request = [
      'GET /api/party/ws?room=ZZZZZZ HTTP/1.1',
      'Host: localhost',
      'Upgrade: websocket',
      'Connection: Upgrade',
      'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==',
      'Sec-WebSocket-Version: 13',
    ].join('\r\n');
    const header = Buffer.alloc(14);
    header.writeUInt16BE(0x81ff);
    header.writeBigUInt64BE(600_000n, 2);
    const stranger = connect((server.address() as AddressInfo).port, '127.0.0.1');
    stranger.write(Buffer.concat([Buffer.from(`${request}\r\n\r\n`), header]));
    await new Promise((resolve) => stranger.on('close', resolve).resume());
    await watcher.settle();
  });
});

describe('joining', () => {
  it('closes a join that can never succeed with its own code', async () => {
    const stranger = await join({ room: 'ZZZZZZ' });
    expect(await stranger.closed).toEqual({ code: 4000, reason: 'This room does not exist.' });
  });

  it('sends the queue to a late joiner, and only again when it changes', async () => {
    const room = createRoom({});
    const host = await join({ room: room.code, role: 'host', token: room.token });
    host.send({ type: 'state', playback: song, queue, index: 1 });
    await host.settle();

    const guest = await join({ room: room.code });
    host.send({ type: 'state', playback: song, index: 1 });
    await host.settle();
    await guest.settle();

    expect(guest.of('welcome')[0].queue.map((track: Message) => track.id)).toEqual(['a', 'b']);
    expect(guest.of('welcome')[0].queueIndex).toBe(1);
    expect(guest.of('state')[0].queue).toBeUndefined();
  });
});

describe('control', () => {
  it('lets a guest ask the host to resume, and nothing else', async () => {
    const room = createRoom({});
    const host = await join({ room: room.code, role: 'host', token: room.token });
    const guest = await join({ room: room.code, name: 'Bea' });
    const other = await join({ room: room.code });

    for (const action of ['play', 'pause', 'seek', 'next', 'prev']) guest.send({ type: 'control', action, position: 5 });
    await guest.settle();
    await other.settle();
    await host.settle();

    expect(host.of('request')).toMatchObject([{ action: 'play', name: 'Bea' }]);
    for (const member of [host, guest, other]) expect(member.of('control')).toEqual([]);
    expect(other.of('request')).toEqual([]);
    expect(guest.of('error')).toHaveLength(4);
  });

  it('does not bother the host while the music is playing', async () => {
    const room = createRoom({});
    const host = await join({ room: room.code, role: 'host', token: room.token });
    const guest = await join({ room: room.code });
    host.send({ type: 'state', playback: song });
    await host.settle();
    guest.send({ type: 'control', action: 'play' });
    await guest.settle();
    await host.settle();
    expect(host.of('request')).toEqual([]);
  });
});

describe('hosting', () => {
  it('passes to the longest-connected guest, and back when the creator returns', async () => {
    const room = createRoom({ hostName: 'Ann' });
    const asHost = { room: room.code, role: 'host', token: room.token, name: 'Ann' };
    const host = await join(asHost);
    const first = await join({ room: room.code, name: 'Bea' });
    const second = await join({ room: room.code, name: 'Cal' });

    host.socket.terminate();
    await expect.poll(() => first.role()).toBe('host');
    expect(second.role()).toBe('guest');

    first.send({ type: 'state', playback: { ...song, title: 'From Bea' } });
    second.send({ type: 'state', playback: { ...song, title: 'From Cal' } });
    await first.settle();
    await second.settle();
    expect(second.of('state').map((state) => state.playback.title)).toEqual(['From Bea']);

    const back = await join(asHost);
    await expect.poll(() => first.role()).toBe('guest');
    expect(back.of('welcome')[0]).toMatchObject({ role: 'host', playback: { title: 'From Bea' } });
    first.send({ type: 'state', playback: { ...song, title: 'Too late' } });
    await first.settle();
    await second.settle();
    expect(second.of('state')).toHaveLength(1);

    for (const message of second.of('members')) expect(hostCount(message)).toBe(1);
  });

  it('keeps one host when the token connects twice', async () => {
    const room = createRoom({});
    const asHost = { room: room.code, role: 'host', token: room.token };
    const old = await join(asHost);
    const guest = await join({ room: room.code });
    const fresh = await join(asHost);

    await old.closed;
    await fresh.settle();
    expect(old.of('bye')).toHaveLength(1);
    expect(fresh.role()).toBe('host');
    expect(guest.role()).toBe('guest');
    expect(guest.of('activity')).toEqual([]);
    for (const message of guest.of('members')) expect(hostCount(message)).toBe(1);
  });

  it('gives a room nobody is in to the next person who joins', async () => {
    const room = createRoom({});
    const host = await join({ room: room.code, role: 'host', token: room.token });
    host.socket.close();
    await host.closed;
    const guest = await join({ room: room.code });
    await guest.settle();
    expect(guest.role()).toBe('host');
  });
});

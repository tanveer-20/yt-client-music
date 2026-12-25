/**
 * Listen Together room service.
 *
 * REST routes create and inspect rooms; the WebSocket server syncs playback.
 * Room state is intentionally in-memory: a room disappears when the server
 * restarts and empty rooms expire after 10 minutes.
 *
 * Hosting: a room with anyone in it always has exactly one host. Whoever holds
 * the room token (the person who created it) hosts whenever they are
 * connected. If their connection goes away, the guest who has been there
 * longest stands in at once, and hands back when the token holder returns.
 */

import { WebSocketServer, WebSocket, type RawData } from 'ws';
import type { IncomingMessage, Server as HttpServer } from 'node:http';

const ROOM_TTL_MS = 10 * 60_000;
const MAX_MEMBERS = 24;
const MAX_QUEUE = 500;
const MAX_FRAME_BYTES = 512 * 1024;
const HEARTBEAT_MS = 15_000;
/** Close code for a join that cannot succeed, so the client does not retry. */
const CLOSE_REFUSED = 4000;
const CONTROL_ACTIONS: unknown[] = ['play', 'pause', 'seek', 'next', 'prev'];
const HOST_PORT_COLOURS = ['#fa586a', '#7d7aff', '#25c685', '#ff8a3d', '#36c2ce', '#c07cff'];

export type PartyRole = 'host' | 'guest';

export interface PartyMember {
  id: string;
  name: string;
  role: PartyRole;
  colour: string;
  /** Joined with the room token. */
  owner: boolean;
  /** Answered since the last heartbeat. */
  alive: boolean;
  socket: WebSocket;
}

export interface PartyPlayback {
  trackId: string;
  title: string;
  artist: string;
  album?: string;
  artwork?: string;
  duration: number;
  position: number;
  playing: boolean;
  /** Playing, but still buffering: the position is not moving yet. */
  loading: boolean;
  rate: number;
  updatedAt: number;
}

interface PartyTrack {
  id: string;
  title: string;
  artist: string;
  album?: string;
  thumbnail?: string;
  duration: number;
}

export interface PartyRoom {
  code: string;
  token: string;
  hostId: string;
  name: string;
  hostName: string;
  createdAt: number;
  members: Map<string, PartyMember>;
  playback: PartyPlayback | null;
  queue: PartyTrack[];
  queueIndex: number;
  contextLabel: string;
  paused: boolean;
  lastActivityAt: number;
}

interface Frame {
  type?: unknown;
  [key: string]: unknown;
}

export interface RoomSummary {
  code: string;
  name: string;
  hostName: string;
  memberCount: number;
  paused: boolean;
  queueLength: number;
  playback: PartyPlayback | null;
  expiresAt: number;
}

const rooms = new Map<string, PartyRoom>();

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------

function code(length = 6): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let value = '';
  for (let index = 0; index < length; index += 1) {
    value += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return value;
}

function token(): string {
  return Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
}

function validCode(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Z0-9]{5,8}$/.test(value.toUpperCase());
}

function normaliseName(value: unknown, fallback: string): string {
  const text = typeof value === 'string' ? value.trim() : '';
  return (text || fallback).slice(0, 32);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function send(socket: WebSocket, type: string, payload: Record<string, unknown> = {}): void {
  if (socket.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify({ type, ...payload }));
  }
}

function memberList(room: PartyRoom): Array<Pick<PartyMember, 'id' | 'name' | 'role' | 'colour'>> {
  return [...room.members.values()].map(({ id, name, role, colour }) => ({ id, name, role, colour }));
}

function broadcast(room: PartyRoom, type: string, payload: Record<string, unknown> = {}): void {
  const message = JSON.stringify({ type, ...payload });
  for (const member of room.members.values()) {
    if (member.socket.readyState === WebSocket.OPEN) member.socket.send(message);
  }
}

function publicState(room: PartyRoom) {
  return {
    playback: room.playback,
    queue: room.queue,
    queueIndex: room.queueIndex,
    contextLabel: room.contextLabel,
    paused: room.paused,
  };
}

// Frames come from anyone with the room code, and `String(value)` or
// `Number(value)` throws for some objects, so fields are read by type.

/** The JSON object in a frame, or null for anything else. */
function parseFrame(data: RawData, isBinary: boolean): Frame | null {
  if (isBinary) return null;
  try {
    const value: unknown = JSON.parse(String(data));
    return isPlainObject(value) ? value : null;
  } catch {
    return null;
  }
}

function text(value: unknown, maxLength?: number): string {
  return typeof value === 'string' ? value.slice(0, maxLength) : '';
}

function amount(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, value) : 0;
}

function validatePlayback(input: unknown): PartyPlayback | null {
  if (!isPlainObject(input)) return null;
  const trackId = text(input.trackId);
  const title = text(input.title, 160);
  if (!trackId || !title) return null;
  const duration = Math.min(2 * 60 * 60 * 1000, amount(input.duration));
  return {
    trackId,
    title,
    artist: text(input.artist, 120) || 'Unknown artist',
    album: text(input.album, 160) || undefined,
    artwork: text(input.artwork) || undefined,
    duration,
    position: Math.min(duration || Infinity, amount(input.position)),
    playing: input.playing === true,
    loading: input.loading === true,
    rate: Math.min(4, Math.max(0.25, amount(input.rate) || 1)),
    updatedAt: Date.now(),
  };
}

function validateQueue(input: unknown): PartyTrack[] | null {
  if (!Array.isArray(input) || input.length > MAX_QUEUE) return null;
  const queue: PartyTrack[] = [];
  for (const item of input as unknown[]) {
    // Dropping one bad item would shift the host's index, so refuse them all.
    if (!isPlainObject(item) || !text(item.id)) return null;
    queue.push({
      id: text(item.id),
      title: text(item.title, 160) || 'Unknown title',
      artist: text(item.artist, 120) || 'Unknown artist',
      album: text(item.album, 160) || undefined,
      thumbnail: text(item.thumbnail) || undefined,
      duration: amount(item.duration),
    });
  }
  return queue;
}

/** Store the queue, index and label from a host's frame. */
function applyQueue(room: PartyRoom, queue: PartyTrack[], frame: Frame): void {
  room.queue = queue;
  const index = Number.isInteger(frame.index) && Number(frame.index) >= 0 ? Number(frame.index) : room.queueIndex;
  room.queueIndex = Math.min(index, queue.length - 1);
  if (typeof frame.contextLabel === 'string') room.contextLabel = text(frame.contextLabel, 120);
}

/** Make [next] the only host. */
function appointHost(room: PartyRoom, next: PartyMember): void {
  for (const member of room.members.values()) member.role = member === next ? 'host' : 'guest';
  room.hostId = next.id;
  room.hostName = next.name;
}

function removeMember(room: PartyRoom, member: PartyMember): void {
  // Already gone: the host removed them, or a newer connection replaced them.
  if (!room.members.delete(member.id)) return;
  room.lastActivityAt = Date.now();
  const [next] = room.members.values();
  if (room.hostId === member.id && next) {
    appointHost(room, next);
    broadcast(room, 'activity', { message: `${next.name} is now hosting.` });
  }
  broadcast(room, 'members', { members: memberList(room) });
}

// ---------------------------------------------------------------------------
// REST
// ---------------------------------------------------------------------------

export function createRoom(input: { name?: unknown; hostName?: unknown }): {
  code: string;
  token: string;
  hostName: string;
  name: string;
} {
  let roomCode = code();
  while (rooms.has(roomCode)) roomCode = code();
  const hostName = normaliseName(input.hostName, 'Host');
  const name = normaliseName(input.name, `${hostName}'s room`);
  const room: PartyRoom = {
    code: roomCode,
    token: token(),
    hostId: '',
    name,
    hostName,
    createdAt: Date.now(),
    members: new Map(),
    playback: null,
    queue: [],
    queueIndex: -1,
    contextLabel: '',
    paused: true,
    lastActivityAt: Date.now(),
  };
  rooms.set(roomCode, room);
  return { code: room.code, token: room.token, hostName, name };
}

export function getRoomSummary(roomCode: string): RoomSummary | null {
  const room = rooms.get(roomCode.toUpperCase());
  if (!room) return null;
  return {
    code: room.code,
    name: room.name,
    hostName: room.hostName,
    memberCount: room.members.size,
    paused: room.paused,
    queueLength: room.queue.length,
    playback: room.playback,
    expiresAt: room.createdAt + ROOM_TTL_MS,
  };
}

export function closeRoom(roomCode: string, bearer: string | undefined): { closed: boolean } {
  const room = rooms.get(roomCode.toUpperCase());
  if (!room) throw new Error('Room not found.');
  if (!bearer || bearer.trim() !== room.token) throw new Error('Only the host can close this room.');
  rooms.delete(room.code);
  broadcast(room, 'bye', { reason: 'The host closed the room.' });
  for (const member of room.members.values()) member.socket.close(1000, 'room-closed');
  return { closed: true };
}

export function roomCount(): number {
  return rooms.size;
}

// ---------------------------------------------------------------------------
// WebSocket
// ---------------------------------------------------------------------------

export function attachPartyServer(server: HttpServer): void {
  const wss = new WebSocketServer({ server, path: '/api/party/ws', maxPayload: MAX_FRAME_BYTES });

  const expiry = setInterval(() => {
    const now = Date.now();
    for (const [roomCode, room] of rooms) {
      if (room.members.size === 0 && now - room.lastActivityAt > ROOM_TTL_MS) {
        rooms.delete(roomCode);
      }
    }
  }, 60_000);
  expiry.unref?.();

  // A connection lost without a close (sleep, dropped Wi-Fi) would otherwise
  // keep its place, and the host's role, for many minutes.
  const heartbeat = setInterval(() => {
    for (const room of rooms.values()) {
      for (const member of room.members.values()) {
        if (!member.alive) {
          member.socket.terminate();
          continue;
        }
        member.alive = false;
        member.socket.ping();
      }
    }
  }, HEARTBEAT_MS);
  heartbeat.unref?.();

  wss.on('connection', (socket: WebSocket, request: IncomingMessage) => {
    // Oversized and broken frames arrive here, and an unhandled 'error' event
    // stops the process. 'close' always follows and does the cleaning up.
    socket.on('error', () => {});

    const refuse = (message: string): void => {
      send(socket, 'error', { message });
      socket.close(CLOSE_REFUSED, message);
    };

    const rawQuery = (request.url || '').split('?')[1] || '';
    const query = new URLSearchParams(rawQuery);
    const roomCode = String(query.get('room') || '').toUpperCase();
    if (!validCode(roomCode)) return refuse('Invalid room code.');
    const room = rooms.get(roomCode);
    if (!room) return refuse('This room does not exist.');

    const owner = query.get('role') === 'host';
    if (owner && query.get('token') !== room.token) return refuse('Host token is missing or invalid.');
    if (room.members.size >= MAX_MEMBERS && !owner) return refuse('This room is full.');

    if (owner) {
      // The newest connection with the token wins. An older one is either a
      // dropped connection the server has not noticed yet, or another tab.
      for (const other of room.members.values()) {
        if (!other.owner) continue;
        room.members.delete(other.id);
        send(other.socket, 'bye', { reason: 'You are hosting this party from another tab or device now.' });
        other.socket.close(1000, 'replaced');
      }
    }

    const memberId = `m${Math.random().toString(36).slice(2, 10)}`;
    const member: PartyMember = {
      id: memberId,
      name: normaliseName(query.get('name'), owner ? room.hostName : `Guest ${room.members.size + 1}`),
      role: 'guest',
      colour: HOST_PORT_COLOURS[room.members.size % HOST_PORT_COLOURS.length],
      owner,
      alive: true,
      socket,
    };
    const standIn = room.members.get(room.hostId);
    room.members.set(memberId, member);
    room.lastActivityAt = Date.now();
    if (owner || !standIn) appointHost(room, member);

    send(socket, 'welcome', {
      memberId,
      role: member.role,
      colour: member.colour,
      serverTime: Date.now(),
      room: { code: room.code, name: room.name, hostName: room.hostName },
      members: memberList(room),
      ...publicState(room),
    });
    if (owner && standIn) broadcast(room, 'activity', { message: `${member.name} is hosting again.` });
    broadcast(room, 'members', { members: memberList(room) });

    socket.on('pong', () => {
      member.alive = true;
    });

    socket.on('message', (data: RawData, isBinary: boolean) => {
      if (!room.members.has(memberId)) return;
      const frame = parseFrame(data, isBinary);
      if (!frame) {
        send(socket, 'error', { message: 'Malformed frame.' });
        return;
      }
      member.alive = true;
      room.lastActivityAt = Date.now();

      switch (frame.type) {
        case 'state': {
          if (member.role !== 'host') return;
          const playback = validatePlayback(frame.playback);
          if (!playback) {
            send(socket, 'error', { message: 'Invalid playback state.' });
            return;
          }
          const queue = frame.queue === undefined ? undefined : validateQueue(frame.queue);
          if (queue === null) {
            send(socket, 'error', { message: 'Invalid queue.' });
            return;
          }
          room.playback = playback;
          room.paused = !playback.playing;
          applyQueue(room, queue ?? room.queue, frame);
          broadcast(room, 'state', {
            playback,
            // Left out when unchanged; this frame goes out every second.
            queue,
            queueIndex: room.queueIndex,
            contextLabel: room.contextLabel,
            seek: frame.seek === true,
            from: memberId,
          });
          break;
        }
        case 'control': {
          const action = frame.action;
          if (!CONTROL_ACTIONS.includes(action)) {
            send(socket, 'error', { message: 'Unknown control action.' });
            return;
          }
          if (member.role !== 'host') {
            // Guests can ask to resume but cannot navigate or seek.
            if (action !== 'play') {
              send(socket, 'error', { message: 'Only the host can control playback.' });
              return;
            }
            const host = room.members.get(room.hostId);
            if (host && room.paused) send(host.socket, 'request', { action, by: memberId, name: member.name });
            return;
          }
          broadcast(room, 'control', {
            action,
            position: typeof frame.position === 'number' ? amount(frame.position) : undefined,
            by: memberId,
          });
          if (action === 'play') room.paused = false;
          if (action === 'pause') room.paused = true;
          break;
        }
        case 'queue': {
          if (member.role !== 'host') return;
          const queue = validateQueue(frame.queue);
          if (!queue) {
            send(socket, 'error', { message: 'Invalid queue.' });
            return;
          }
          applyQueue(room, queue, frame);
          broadcast(room, 'queue', { queue, queueIndex: room.queueIndex, contextLabel: room.contextLabel, from: memberId });
          break;
        }
        case 'ping': {
          send(socket, 'pong', {
            clientTime: typeof frame.clientTime === 'number' ? frame.clientTime : undefined,
            serverTime: Date.now(),
          });
          break;
        }
        case 'kick': {
          if (member.role !== 'host') {
            send(socket, 'error', { message: 'Only the host can remove a member.' });
            return;
          }
          const target = room.members.get(text(frame.memberId));
          if (target && target !== member) {
            send(target.socket, 'bye', { reason: 'The host removed you from the room.' });
            target.socket.close(1000, 'kicked');
            removeMember(room, target);
          }
          break;
        }
        default:
          break;
      }
    });

    socket.on('close', () => removeMember(room, member));
  });
}

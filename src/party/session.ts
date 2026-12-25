import { create } from 'zustand';
import { getApiBase } from '@/config';
import { usePlayerStore } from '@/state/player';
import { useUIStore } from '@/state/ui';
import type { Track } from '@/types';
import { createPartyClient, type PartyClient } from './client';
import { DRIFT_LIMIT, END_GRACE, livePosition, nextStep } from './sync';
import type { PartyEvent, PartyMember, PartyPlayback, PartyRole, PartyTrack, WelcomeEvent } from './types';

/**
 * The party this tab is in.
 *
 * It lives outside React so it survives navigation, and ends only when the
 * listener leaves, is removed, or closes the tab. A host's player is the
 * source of truth and is published to the room; a guest's player is made to
 * match the room.
 */

export type PartyStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'closed';

interface PartyState {
  status: PartyStatus;
  role: PartyRole | null;
  welcome: WelcomeEvent | null;
  members: PartyMember[];
  playback: PartyPlayback | null;
  queue: PartyTrack[];
  queueIndex: number;
  contextLabel: string;
  latency: number | null;
  activity: string | null;
  error: string | null;
  closedReason: string | null;
  /** False once this guest paused, or their browser refused to play. */
  listening: boolean;
  /** Guest who asked this host to resume. */
  request: string | null;
}

const initial: PartyState = {
  status: 'idle',
  role: null,
  welcome: null,
  members: [],
  playback: null,
  queue: [],
  queueIndex: 0,
  contextLabel: '',
  latency: null,
  activity: null,
  error: null,
  closedReason: null,
  listening: true,
  request: null,
};

export const usePartyStore = create<PartyState>()(() => initial);

const STORAGE_KEY = 'rem-party';
const PUBLISH_INTERVAL_MS = 1000;
/** The server refuses longer queues, so a long one is shared in part. */
const MAX_SHARED_QUEUE = 500;
/** A pause this soon after a command came from the player, not the listener. */
const SETTLE_MS = 2500;
/** How long the host must play without a hitch before a fine correction. */
const STEADY_MS = 2000;
/** Least time between drift corrections, so slow seeking cannot stutter. */
const DRIFT_COOLDOWN_MS = 5000;
/** Least time between play and pause, whoever pressed them. The YouTube player answers late and would flip-flop. */
const TOGGLE_GAP_MS = 400;
const REQUEST_NOTICE_MS = 10_000;
const OPEN_PARTY = { label: 'Open party', to: '/listen-together' };

type Player = ReturnType<typeof usePlayerStore.getState>;

interface SavedParty {
  room: string;
  name: string;
  token?: string;
}

const freshSync = () => ({
  /** Hosting, but this player has not taken over the room's music yet. */
  adopting: false,
  /** Room song that is shown in the player without being loaded. */
  cuedId: null as string | null,
  /** Last room song this player was given. */
  givenId: null as string | null,
  givenQueue: null as PartyTrack[] | null,
  /** A song was just loaded or resumed, so one fine correction is due. */
  fine: true,
  /** The host jumped and this player has not followed yet. */
  jumped: false,
  /** When the host started playing without a hitch. */
  steadySince: 0,
  /** Last jump in this player; its progress is stale until the jump lands. */
  jump: { to: 0, at: 0 },
  /** One retry is left if the player stops by itself. */
  retry: true,
  /** The player stopped by itself, so the next song is worth a try. */
  blocked: false,
  commandAt: 0,
  toggledAt: 0,
  /** The last pause cut a load short, so the player may still start by itself. */
  cutLoad: false,
  driftSeekAt: 0,
  /** The guest's own speed, to give back afterwards. */
  ownRate: null as number | null,
  publishedAt: 0,
  publishedTrack: null as Track | null,
  publishedQueue: null as Track[] | null,
  publishedStart: 0,
  requestedAt: 0,
});

let client: PartyClient | null = null;
let stopWatching: (() => void) | null = null;
let sync = freshSync();
let commanding = false;
let followQueued = false;
let followTimer: number | undefined;

const get = usePartyStore.getState;
const set = usePartyStore.setState;

// ── Joining and leaving ────────────────────────────────────

export function joinRoom(options: SavedParty): void {
  end({});
  set({ status: 'connecting' });
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(options));
  } catch {
    /* private mode: the party just won't survive a reload */
  }

  const current = createPartyClient({
    ...options,
    onEvent: (event) => {
      if (client === current) onEvent(event);
    },
  });
  client = current;
  stopWatching = usePlayerStore.subscribe(onPlayerChange);
  try {
    current.connect();
  } catch (error) {
    end({});
    throw error;
  }
}

export async function createRoom(name: string, hostName: string): Promise<void> {
  const res = await fetch(`${getApiBase()}/party`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, hostName }),
  });
  const payload = (await res.json().catch(() => ({}))) as { code?: string; token?: string };
  if (!res.ok || !payload.code || !payload.token) {
    throw new Error('Could not create a Listen Together room.');
  }
  joinRoom({ room: payload.code, name: hostName, token: payload.token });
}

export function leaveRoom(): void {
  end({});
}

/** Return to the party this tab was in before a reload, unless invited to another. */
export function resumeRoom(invite?: string | null): void {
  if (client) return;
  let saved: SavedParty | null = null;
  try {
    saved = JSON.parse(sessionStorage.getItem(STORAGE_KEY) || 'null') as SavedParty | null;
  } catch {
    /* damaged value: nothing to return to */
  }
  if (!saved?.room || (invite && invite.toUpperCase() !== saved.room.toUpperCase())) return;
  joinRoom(saved);
}

function end(outcome: Partial<PartyState>): void {
  window.clearTimeout(followTimer);
  stopWatching?.();
  stopWatching = null;
  client?.dispose();
  client = null;
  if (sync.ownRate !== null) usePlayerStore.getState().setPlaybackRate(sync.ownRate);
  sync = freshSync();
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    /* storage is unavailable */
  }
  set({ ...initial, ...outcome });
}

// ── Room events ────────────────────────────────────────────

function onEvent(event: PartyEvent): void {
  switch (event.type) {
    case 'connection':
      set({ status: event.status === 'open' ? 'connected' : get().welcome ? 'reconnecting' : 'connecting' });
      break;
    case 'welcome': {
      const { welcome } = event;
      set({
        welcome,
        members: welcome.members,
        playback: welcome.playback,
        queue: welcome.queue,
        queueIndex: welcome.queueIndex,
        contextLabel: welcome.contextLabel,
      });
      sync.fine = true;
      sync.steadySince = Date.now();
      sync.publishedQueue = null;
      client?.sendPing();
      setRole(welcome.role);
      break;
    }
    case 'members': {
      const id = get().welcome?.memberId;
      set({ members: event.members });
      const role = event.members.find((member) => member.id === id)?.role;
      if (role && role !== get().role) setRole(role);
      break;
    }
    case 'state': {
      const { playback } = event;
      if (playback.trackId !== get().playback?.trackId) {
        sync.fine = true;
        if (sync.blocked) set({ listening: true });
      }
      if (!playback.playing || playback.loading) sync.steadySince = 0;
      else sync.steadySince ||= Date.now();
      set({
        playback,
        queue: event.queue ?? get().queue,
        queueIndex: event.queueIndex,
        contextLabel: event.contextLabel,
      });
      if (event.seek) sync.jumped = true;
      follow();
      break;
    }
    case 'queue':
      set({ queue: event.queue, queueIndex: event.queueIndex, contextLabel: event.contextLabel });
      follow();
      break;
    case 'request': {
      set({ request: event.name });
      if (Date.now() - sync.requestedAt < REQUEST_NOTICE_MS) break;
      sync.requestedAt = Date.now();
      useUIStore.getState().showNotice(`${event.name} asked you to resume the music.`, OPEN_PARTY);
      break;
    }
    case 'pong':
      set({ latency: Math.round(event.latency) });
      break;
    case 'activity':
      set({ activity: event.message });
      break;
    case 'error':
      set({ error: event.message });
      break;
    case 'bye':
      end({ status: 'closed', closedReason: event.reason });
      break;
  }
}

function setRole(role: PartyRole): void {
  const { role: previous, playback, listening, members } = get();
  const player = usePlayerStore.getState();
  set({ role, request: null });

  if (role === 'host') {
    if (previous === 'guest') useUIStore.getState().showNotice('You are hosting the party now.', OPEN_PARTY);
    // Publishing a player that is empty, paused by its owner or on another
    // song would stop the music for everyone. Take the room's music over first.
    const inLine =
      previous === 'guest'
        ? listening && !sync.cuedId && player.currentTrack?.id === playback?.trackId
        : Boolean(player.currentTrack);
    sync.adopting = Boolean(playback) && !inLine;
    if (sync.adopting) follow();
    else publish();
    return;
  }

  if (previous === 'host') {
    const host = members.find((member) => member.role === 'host');
    useUIStore.getState().showNotice(`${host?.name ?? 'Someone else'} is hosting the party now.`, OPEN_PARTY);
    if (!sync.adopting) set({ listening: true });
    sync.adopting = false;
    sync.fine = true;
  }
  follow();
}

// ── Player changes ─────────────────────────────────────────

function onPlayerChange(now: Player, before: Player): void {
  const jumped = now.seekNonce !== before.seekNonce;
  if (jumped) sync.jump = { to: now.seekTarget, at: Date.now() };
  if (commanding) return;
  if (now.state !== before.state && now.state !== 'loading') sync.toggledAt = Date.now();
  const { role, playback } = get();
  const changedSong = now.currentTrack?.id !== before.currentTrack?.id;
  if (changedSong) sync.jump.at = 0;

  if (role === 'host' && (!sync.adopting || changedSong)) {
    sync.adopting = false;
    if (changedSong) sync.cuedId = null;
    if (now.state === 'playing' && get().request) set({ request: null });
    const changed =
      changedSong ||
      jumped ||
      now.state !== before.state ||
      now.queue !== before.queue ||
      now.queueIndex !== before.queueIndex ||
      now.playbackRate !== before.playbackRate;
    const due =
      now.state === 'playing' &&
      now.progress !== before.progress &&
      Date.now() - sync.publishedAt >= PUBLISH_INTERVAL_MS;
    if (changed || due) publish(jumped);
    return;
  }

  if (!role || !playback) return;
  const settling = Date.now() - sync.commandAt < SETTLE_MS;

  if (changedSong || jumped) {
    if (!get().listening) return;
    const endedHere = before.duration > 0 && before.duration - before.progress < END_GRACE;
    if (endedHere) return;
    if (jumped) sync.jumped = true;
    if (!settling) useUIStore.getState().showNotice('The host picks the music in this party.', OPEN_PARTY);
    queueFollow();
    return;
  }

  // A listener who paused and then picked something else is on their own.
  if (now.state === before.state || now.currentTrack?.id !== sync.givenId) return;

  if (now.state === 'paused') {
    if (!playback.playing || !get().listening) return;
    if (settling && sync.retry) {
      sync.retry = false;
      queueFollow();
      return;
    }
    sync.blocked = settling || before.state === 'loading';
    set({ listening: false });
  } else if (before.state === 'paused') {
    if (playback.playing) set({ listening: true });
    else if (role === 'guest' && !(settling && sync.cutLoad)) askToPlay();
    sync.fine = true;
    queueFollow();
  } else {
    queueFollow();
  }
}

/** The player's position. After a jump it reports the old one while it buffers. */
function positionOf(player: Player): number {
  const { to, at } = sync.jump;
  const landing = at > 0 && (player.state === 'loading' || Date.now() - at < 1000);
  if (landing) return to;
  sync.jump.at = 0;
  return player.progress;
}

// ── Hosting ────────────────────────────────────────────────

function publish(seek = false): void {
  const player = usePlayerStore.getState();
  // A cleared queue has no song to report; the last one is reported as stopped.
  const track = player.currentTrack ?? sync.publishedTrack;
  if (!track || !client) return;

  const last = player.queue.length - MAX_SHARED_QUEUE;
  const start = Math.max(0, Math.min(player.queueIndex - 50, last));
  const newQueue = player.queue !== sync.publishedQueue || start !== sync.publishedStart;
  const active = Boolean(player.currentTrack) && (player.state === 'playing' || player.state === 'loading');

  const sent = client.send('state', {
    playback: {
      trackId: track.id,
      title: track.title || 'Unknown title',
      artist: track.artist,
      album: track.album,
      artwork: track.thumbnail,
      duration: player.duration,
      position: positionOf(player),
      playing: active,
      loading: player.state === 'loading',
      rate: player.playbackRate,
    },
    queue: newQueue
      ? player.queue.slice(start, start + MAX_SHARED_QUEUE).map(({ id, title, artist, album, thumbnail, duration }) => ({
          id,
          title,
          artist,
          album,
          thumbnail,
          duration,
        }))
      : undefined,
    index: Math.max(0, player.queueIndex - start),
    contextLabel: player.contextLabel,
    seek,
  });
  if (!sent) return;
  sync.publishedAt = Date.now();
  sync.publishedTrack = track;
  sync.publishedQueue = player.queue;
  sync.publishedStart = start;
}

// ── Following the room ─────────────────────────────────────

/** Follow after the current player update has reached every listener. */
function queueFollow(): void {
  if (followQueued) return;
  followQueued = true;
  queueMicrotask(() => {
    followQueued = false;
    follow();
  });
}

/** Run a change to the player without mistaking it for the listener's own. */
function command(change: (player: Player) => void): void {
  commanding = true;
  try {
    change(usePlayerStore.getState());
  } finally {
    commanding = false;
  }
}

function toTrack(item: PartyTrack): Track {
  return { ...item, thumbnail: item.thumbnail || '', duration: item.duration || 0 };
}

/** The room's queue, positioned on the song that is playing. */
function roomQueue(playback: PartyPlayback): { tracks: Track[]; index: number } {
  const { queue, queueIndex } = get();
  const index =
    queue[queueIndex]?.id === playback.trackId
      ? queueIndex
      : queue.findIndex((item) => item.id === playback.trackId);
  if (index >= 0) return { tracks: queue.map(toTrack), index };
  const { trackId, artwork, title, artist, album, duration } = playback;
  return { tracks: [toTrack({ id: trackId, title, artist, album, thumbnail: artwork, duration })], index: 0 };
}

/** Bring this player one step closer to the room. */
function follow(): void {
  const { role, playback, listening, queue, contextLabel } = get();
  if (!client || !playback || !role || (role === 'host' && !sync.adopting)) return;

  const player = usePlayerStore.getState();
  const trackId = player.currentTrack?.id;
  // Someone who paused and is now playing their own music is left alone.
  if (!listening && trackId && trackId !== sync.givenId) return;

  const active = player.state === 'playing' || player.state === 'loading';
  // A host taking over a paused room may simply press play.
  const room = role === 'host' && active && trackId === playback.trackId ? { ...playback, playing: true } : playback;
  const position = livePosition(playback, Date.now() + client.clockOffset());
  const steady = sync.steadySince > 0 && Date.now() - sync.steadySince >= STEADY_MS;
  const limit = sync.jumped ? DRIFT_LIMIT.exact : sync.fine && steady ? DRIFT_LIMIT.settling : DRIFT_LIMIT.steady;
  const step = nextStep(
    room,
    position,
    { trackId, state: player.state, progress: positionOf(player), cued: sync.cuedId === trackId },
    { listening, limit }
  );

  if (trackId === playback.trackId) {
    sync.givenId = playback.trackId;
    matchQueueAndRate(playback, queue);
  }

  if (!step) {
    if (player.state !== 'playing' || trackId !== playback.trackId) return;
    sync.jumped = false;
    if (steady) sync.fine = false;
    if (sync.adopting) finishAdopting();
    return;
  }

  if (step.type === 'seek' && active) {
    const now = Date.now();
    if (!sync.jumped && !sync.adopting && now - sync.driftSeekAt < DRIFT_COOLDOWN_MS) return;
    sync.driftSeekAt = now;
    sync.jumped = false;
    if (steady) sync.fine = false;
  }

  if (step.type === 'play' || step.type === 'pause') {
    const wait = sync.toggledAt + TOGGLE_GAP_MS - Date.now();
    window.clearTimeout(followTimer);
    if (wait > 0) {
      followTimer = window.setTimeout(follow, wait);
      return;
    }
    sync.toggledAt = Date.now();
  }

  sync.commandAt = Date.now();
  if (step.type !== 'play') sync.retry = true;
  command((target) => {
    switch (step.type) {
      case 'load': {
        const { tracks, index } = roomQueue(playback);
        sync.cuedId = null;
        sync.givenId = playback.trackId;
        sync.givenQueue = queue;
        sync.fine = true;
        sync.jumped = false;
        sync.blocked = false;
        sync.driftSeekAt = 0;
        target.playQueue(tracks, index, contextLabel, { keepOrder: true });
        break;
      }
      case 'cue': {
        const { tracks, index } = roomQueue(playback);
        sync.cuedId = playback.trackId;
        sync.givenId = playback.trackId;
        sync.givenQueue = queue;
        usePlayerStore.setState({
          queue: tracks,
          originalQueue: null,
          queueIndex: index,
          currentTrack: tracks[index],
          state: 'paused',
          progress: position,
          duration: playback.duration,
          contextLabel,
        });
        break;
      }
      case 'play':
        sync.fine = true;
        target.play();
        break;
      case 'pause':
        sync.cutLoad = target.state === 'loading';
        target.pause();
        break;
      case 'seek':
        target.seek(step.to);
        break;
    }
  });

  if (step.type === 'pause') queueFollow();
  if (step.type === 'seek' && active && sync.adopting) finishAdopting();
}

function finishAdopting(): void {
  sync.adopting = false;
  publish(true);
}

/** Take over queue edits and the host's speed without restarting the song. */
function matchQueueAndRate(playback: PartyPlayback, queue: PartyTrack[]): void {
  const player = usePlayerStore.getState();
  command(() => {
    if (sync.givenQueue !== queue) {
      const { tracks, index } = roomQueue(playback);
      sync.givenQueue = queue;
      usePlayerStore.setState({ queue: tracks, originalQueue: null, queueIndex: index });
    }
    if (player.playbackRate !== playback.rate) {
      sync.ownRate ??= player.playbackRate;
      player.setPlaybackRate(playback.rate);
    }
  });
}

/** Start hearing the party (again). Call from a tap, which lets browsers play sound. */
export function startListening(): void {
  sync.retry = true;
  sync.fine = true;
  set({ listening: true });
  follow();
}

/** Ask the host to resume; a guest cannot do it for everyone. */
export function askToPlay(): void {
  if (!client?.send('control', { action: 'play' })) return;
  useUIStore.getState().showNotice('Asked the host to resume the music.');
}

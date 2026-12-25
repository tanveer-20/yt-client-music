import { getApiBase } from '@/config';
import type {
  PartyEvent,
  PartyPlayback,
  PartyTrack,
  WelcomeEvent,
} from './types';

const PING_INTERVAL_MS = 4_000;
const RECONNECT_DELAY_MS = 2_000;
/** Pings without an answer before the connection counts as lost. */
const MAX_UNANSWERED = 3;
/** The server closes with this when the join can never succeed. */
const CLOSE_REFUSED = 4000;

export interface PartyClientOptions {
  room: string;
  name: string;
  /** The room token. Whoever holds it joins as the host. */
  token?: string;
  onEvent: (event: PartyEvent) => void;
}

/** WebSocket address of the party endpoint. The API base already ends in /api. */
export function partySocketUrl(query: URLSearchParams): string {
  const api = getApiBase();
  const base = api.startsWith('/') ? `${window.location.origin}${api}` : api;
  return `${base.replace(/^http/, 'ws')}/party/ws?${query.toString()}`;
}

export class PartyClient {
  private socket: WebSocket | null = null;
  private options: PartyClientOptions;
  private attempt = 0;
  private disposed = false;
  private pingTimer: number | null = null;
  private reconnectTimer: number | null = null;
  private unanswered = 0;
  private offsets: number[] = [];

  constructor(options: PartyClientOptions) {
    this.options = options;
  }

  connect(): void {
    this.disposed = false;
    const params = new URLSearchParams({
      room: this.options.room,
      name: this.options.name,
      role: this.options.token ? 'host' : 'guest',
    });
    if (this.options.token) params.set('token', this.options.token);

    this.options.onEvent({ type: 'connection', status: 'connecting', attempt: this.attempt });
    const socket = new WebSocket(partySocketUrl(params));
    this.socket = socket;

    socket.onopen = () => {
      if (this.socket !== socket) return;
      this.attempt = 0;
      this.options.onEvent({ type: 'connection', status: 'open', attempt: 0 });
      this.startPing();
    };

    socket.onmessage = (event) => {
      if (this.socket !== socket) return;
      this.unanswered = 0;
      let payload: Record<string, unknown>;
      try {
        payload = JSON.parse(String(event.data)) as Record<string, unknown>;
      } catch {
        return;
      }
      this.handleMessage(payload);
    };

    socket.onclose = (event) => {
      if (this.socket !== socket) return;
      if (event.code === CLOSE_REFUSED) {
        this.options.onEvent({ type: 'bye', reason: event.reason });
        return;
      }
      this.lost();
    };

    socket.onerror = () => {
      if (this.socket === socket) socket.close();
    };
  }

  /** Send a frame. False when there is no open connection to send it on. */
  send(type: string, payload: Record<string, unknown> = {}): boolean {
    if (this.socket?.readyState !== WebSocket.OPEN) return false;
    this.socket.send(JSON.stringify({ type, ...payload }));
    return true;
  }

  sendPing(): void {
    // A dropped network does not close the socket, so silence has to count.
    if (this.unanswered >= MAX_UNANSWERED) {
      this.socket?.close();
      this.lost();
      return;
    }
    this.unanswered += 1;
    this.send('ping', { clientTime: performance.now() });
  }

  dispose(): void {
    this.disposed = true;
    this.stopPing();
    if (this.reconnectTimer) window.clearTimeout(this.reconnectTimer);
    this.socket?.close(1000, 'left');
    this.socket = null;
  }

  private lost(): void {
    this.socket = null;
    this.stopPing();
    this.options.onEvent({ type: 'connection', status: 'closed', attempt: this.attempt });
    this.scheduleReconnect();
  }

  private scheduleReconnect(): void {
    if (this.disposed || this.reconnectTimer) return;
    this.attempt += 1;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, RECONNECT_DELAY_MS * Math.min(4, this.attempt));
  }

  private startPing(): void {
    this.stopPing();
    this.unanswered = 0;
    this.pingTimer = window.setInterval(() => this.sendPing(), PING_INTERVAL_MS);
  }

  private stopPing(): void {
    if (this.pingTimer !== null) window.clearInterval(this.pingTimer);
    this.pingTimer = null;
  }

  private handleMessage(payload: Record<string, unknown>): void {
    const type = String(payload.type || '');
    const serverTime = typeof payload.serverTime === 'number' ? payload.serverTime : null;

    switch (type) {
      case 'welcome': {
        // Positions are timed by the server's clock; this rough reading is
        // replaced by the pings, which also know the travel time.
        if (serverTime !== null) this.offsets = [serverTime - Date.now()];
        this.options.onEvent({
          type: 'welcome',
          welcome: payload as unknown as WelcomeEvent,
        });
        break;
      }
      case 'members':
        this.options.onEvent({ type: 'members', members: payload.members as never });
        break;
      case 'state':
        this.options.onEvent({
          type: 'state',
          playback: payload.playback as PartyPlayback,
          queue: payload.queue as PartyTrack[] | undefined,
          queueIndex: Number(payload.queueIndex ?? 0),
          contextLabel: String(payload.contextLabel || ''),
          seek: payload.seek === true,
        });
        break;
      case 'queue':
        this.options.onEvent({
          type: 'queue',
          queue: (payload.queue || []) as PartyTrack[],
          queueIndex: Number(payload.queueIndex ?? 0),
          contextLabel: String(payload.contextLabel || ''),
        });
        break;
      case 'request':
        this.options.onEvent({ type: 'request', name: String(payload.name || 'A guest') });
        break;
      case 'activity':
        this.options.onEvent({ type: 'activity', message: String(payload.message || '') });
        break;
      case 'pong': {
        const clientTime = typeof payload.clientTime === 'number' ? payload.clientTime : null;
        const latency = clientTime === null ? 0 : Math.max(0, performance.now() - clientTime);
        if (serverTime !== null) {
          this.offsets.push(serverTime + latency / 2 - Date.now());
          if (this.offsets.length > 8) this.offsets.shift();
        }
        this.options.onEvent({ type: 'pong', latency, serverTime: Number(payload.serverTime) });
        break;
      }
      case 'bye':
        this.options.onEvent({ type: 'bye', reason: String(payload.reason || '') });
        break;
      case 'error':
        this.options.onEvent({ type: 'error', message: String(payload.message || '') });
        break;
      default:
        break;
    }
  }

  /** Milliseconds to add to this device's clock to get the server's. */
  clockOffset(): number {
    if (!this.offsets.length) return 0;
    return this.offsets.reduce((sum, value) => sum + value, 0) / this.offsets.length;
  }
}

export function createPartyClient(options: PartyClientOptions): PartyClient {
  return new PartyClient(options);
}

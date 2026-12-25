export type PartyRole = 'host' | 'guest';

export interface PartyMember {
  id: string;
  name: string;
  role: PartyRole;
  colour: string;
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
  /** Server time when the host reported this. */
  updatedAt: number;
}

export interface PartyTrack {
  id: string;
  title: string;
  artist: string;
  album?: string;
  thumbnail?: string;
  duration: number;
}

export interface PartyRoomSummary {
  code: string;
  name: string;
  hostName: string;
  memberCount: number;
  paused: boolean;
  queueLength: number;
  playback: PartyPlayback | null;
  expiresAt: number;
}

export interface WelcomeEvent {
  memberId: string;
  role: PartyRole;
  colour: string;
  room: { code: string; name: string; hostName: string };
  members: PartyMember[];
  playback: PartyPlayback | null;
  queue: PartyTrack[];
  queueIndex: number;
  contextLabel: string;
}

export type PartyEvent =
  | { type: 'welcome'; welcome: WelcomeEvent }
  | { type: 'members'; members: PartyMember[] }
  | {
      type: 'state';
      playback: PartyPlayback;
      /** Missing when the queue has not changed. */
      queue?: PartyTrack[];
      queueIndex: number;
      contextLabel: string;
      /** The host jumped to this position on purpose. */
      seek: boolean;
    }
  | { type: 'queue'; queue: PartyTrack[]; queueIndex: number; contextLabel: string }
  | { type: 'request'; name: string }
  | { type: 'activity'; message: string }
  | { type: 'pong'; latency: number; serverTime: number }
  | { type: 'bye'; reason: string }
  | { type: 'error'; message: string }
  | { type: 'connection'; status: 'connecting' | 'open' | 'closed'; attempt: number };

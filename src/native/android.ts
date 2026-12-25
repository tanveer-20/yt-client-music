/**
 * Android shell integration.
 *
 * Audio plays in the WebView, which Android does not expose to the system.
 * This mirrors the player into Rem's native media service (MediaSession plus
 * a media-style foreground notification), so the song shows in the
 * notification shade, on the lock screen, on Bluetooth/car controls and in
 * the phone's island-style pill where the OS offers one, and so playback
 * keeps going with the screen off. It also maps the system back gesture onto
 * the app: back closes the full player first.
 */

import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { App } from '@capacitor/app';
import { getApiBase } from '@/config';
import { artwork, videoThumbnail } from '@/lib/artwork';
import { router } from '@/routes';
import { usePlayerStore } from '@/state/player';
import { useUIStore } from '@/state/ui';

interface NowPlayingUpdate {
  title: string;
  artist: string;
  album: string;
  artwork: string;
  playing: boolean;
  loading: boolean;
  position: number;
  duration: number;
  rate: number;
  hasNext: boolean;
  hasPrevious: boolean;
}

interface MediaAction {
  action: 'play' | 'pause' | 'next' | 'previous' | 'seekto' | 'seekforward' | 'seekbackward';
  position?: number;
}

interface RemMediaPlugin {
  update(options: NowPlayingUpdate): Promise<void>;
  clear(): Promise<void>;
  addListener(event: 'action', handler: (event: MediaAction) => void): Promise<PluginListenerHandle>;
}

const RemMedia = registerPlugin<RemMediaPlugin>('RemMedia');

/** The system extrapolates position from rate, so only a jump needs a push. */
const DRIFT_SECONDS = 1.5;

function bindNowPlaying(): void {
  let last: NowPlayingUpdate | null = null;
  let lastAt = 0;
  let active = false;

  const push = () => {
    const s = usePlayerStore.getState();
    const track = s.currentTrack;
    if (!track) {
      if (active) void RemMedia.clear().catch(() => {});
      active = false;
      last = null;
      return;
    }

    const next: NowPlayingUpdate = {
      title: track.title || 'Rem',
      artist: track.artist || '',
      album: track.album || '',
      artwork: artwork(track.thumbnail) || videoThumbnail(track.id) || '',
      playing: s.state === 'playing',
      loading: s.state === 'loading',
      position: Math.max(0, s.progress || 0),
      duration: Number.isFinite(s.duration) ? Math.max(0, s.duration) : 0,
      rate: s.playbackRate || 1,
      hasNext: true,
      hasPrevious: true,
    };

    const now = performance.now();
    if (last) {
      const elapsed = last.playing ? ((now - lastAt) / 1000) * last.rate : 0;
      const expected = last.position + elapsed;
      const same =
        last.title === next.title &&
        last.artist === next.artist &&
        last.artwork === next.artwork &&
        last.playing === next.playing &&
        last.loading === next.loading &&
        last.rate === next.rate &&
        Math.abs(last.duration - next.duration) < 1 &&
        Math.abs(expected - next.position) < DRIFT_SECONDS;
      if (same) return;
    }

    last = next;
    lastAt = now;
    active = true;
    void RemMedia.update(next).catch(() => {});
  };

  usePlayerStore.subscribe(push);
  push();

  void RemMedia.addListener('action', ({ action, position }) => {
    const s = usePlayerStore.getState();
    switch (action) {
      case 'play':
        s.play();
        break;
      case 'pause':
        s.pause();
        break;
      case 'next':
        s.next();
        break;
      case 'previous':
        s.previous();
        break;
      case 'seekto':
        if (typeof position === 'number') s.seek(position);
        break;
      case 'seekforward':
        s.seek(Math.min(s.duration || Infinity, s.progress + 10));
        break;
      case 'seekbackward':
        s.seek(Math.max(0, s.progress - 10));
        break;
    }
  });
}

function bindBackGesture(): void {
  void App.addListener('backButton', () => {
    const ui = useUIStore.getState();
    if (ui.fullScreenOpen) {
      ui.closeFullScreen();
      return;
    }
    if (ui.panel) {
      ui.closePanel();
      return;
    }
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    if (idx > 0) {
      void router.navigate(-1);
      return;
    }
    // Leave the app the way the home button does, so music keeps playing.
    void App.minimizeApp();
  });
}

/**
 * The hosted Rem server sleeps when idle, and the first request after that
 * waits for it to wake. Knock as the app opens and whenever it comes back to
 * the front, so the server is awake by the time you search.
 */
function wakeServer(): void {
  const knock = () => {
    void fetch(`${getApiBase()}/health`, { headers: { Accept: 'application/json' } }).catch(() => {});
  };
  knock();
  void App.addListener('resume', knock);
}

export function initAndroidShell(): void {
  if (Capacitor.getPlatform() !== 'android') return;
  document.documentElement.dataset.native = 'android';
  wakeServer();
  bindNowPlaying();
  bindBackGesture();
}

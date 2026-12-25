import {
  clearDiscordActivity,
  getDiscordStatus,
  setDiscordActivity,
  type DiscordActivity,
} from './api';
import { isDiscordLive, useIntegrationsStore } from '@/state/integrations';
import { usePlayerStore } from '@/state/player';
import { useUIStore } from '@/state/ui';

/** The current song as Discord should show it, or null with nothing loaded. */
export function currentDiscordActivity(): DiscordActivity | null {
  const { currentTrack: track, state, progress } = usePlayerStore.getState();
  if (!track) return null;
  return {
    title: track.title,
    artist: track.artist,
    album: track.album,
    artwork: track.thumbnail,
    startedAt: Date.now() - Math.round(progress * 1000),
    paused: state !== 'playing',
  };
}

/** Ask the server whether this browser's connection is still there. */
export async function refreshDiscordStatus(): Promise<void> {
  const { discordOwnerKey: key, setDiscordStatus } = useIntegrationsStore.getState();
  setDiscordStatus(await getDiscordStatus(key), key);
}

/** Send the current song, or clear it when sharing is off or nothing is loaded. */
async function send(): Promise<void> {
  const store = useIntegrationsStore.getState();
  if (!isDiscordLive(store)) return;
  const key = store.discordOwnerKey;
  const activity = store.discordShareNowPlaying ? currentDiscordActivity() : null;
  try {
    const status = await (activity ? setDiscordActivity(key, activity) : clearDiscordActivity(key));
    store.setDiscordStatus(status, key);
  } catch {
    // Find out whether the connection is gone. If the server is unreachable,
    // keep it and try again with the next song.
    await refreshDiscordStatus().catch(() => {});
    if (!activity && isDiscordLive(useIntegrationsStore.getState())) {
      useUIStore
        .getState()
        .showNotice('Your song may still show on Discord. Disconnect to remove it.', {
          label: 'Open Discord',
          to: '/discord',
        });
    }
  }
}

/**
 * Keep Discord in step with the player while this browser is connected and
 * sharing is on. Returns a function that stops it.
 */
export function startDiscordPresence(): () => void {
  let changed = false;
  let sending = false;

  // One request at a time, so a slow song update cannot land after a clear.
  const sync = async () => {
    changed = true;
    if (sending) return;
    sending = true;
    while (changed) {
      changed = false;
      await send();
    }
    sending = false;
  };

  const initial = useIntegrationsStore.getState();
  if (initial.discordOwnerKey || initial.discordConnected) refreshDiscordStatus().catch(() => {});

  const stopPlayer = usePlayerStore.subscribe((state, previous) => {
    if (state.currentTrack?.id === previous.currentTrack?.id && state.state === previous.state) return;
    const store = useIntegrationsStore.getState();
    if (store.discordShareNowPlaying && isDiscordLive(store)) void sync();
  });

  const stopIntegrations = useIntegrationsStore.subscribe((state, previous) => {
    const sharing = state.discordShareNowPlaying && isDiscordLive(state);
    const wasSharing = previous.discordShareNowPlaying && isDiscordLive(previous);
    if (sharing && !wasSharing) {
      if (usePlayerStore.getState().currentTrack) void sync();
    } else if (previous.discordShareNowPlaying && !state.discordShareNowPlaying) {
      void sync();
    }
  });

  return () => {
    stopPlayer();
    stopIntegrations();
  };
}

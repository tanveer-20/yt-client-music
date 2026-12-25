import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type {
  DiscordStatus,
  SpotifyImportResult,
  SpotifyStatus,
} from '@/data/integrations/api';

interface IntegrationsState {
  /** Connection flags are the only Spotify state persisted across reloads. */
  spotifyConnected: boolean;
  spotifyAnonymous: boolean;
  spotifyTokenExpiresAt: number | null;
  lastImport: SpotifyImportResult | null;

  /** Discord connection flag is persisted so the landing page is useful offline. */
  discordConnected: boolean;
  /** Proves to the server that this browser made the Discord connection. */
  discordOwnerKey: string | null;
  discordStatus: DiscordStatus | null;
  discordShareNowPlaying: boolean;

  setSpotifyStatus: (status: SpotifyStatus) => void;
  clearSpotify: () => void;
  setLastImport: (result: SpotifyImportResult | null) => void;
  setDiscordConnection: (status: DiscordStatus, ownerKey: string) => void;
  /** Apply the reply to a request sent with `key`. Ignored if the key has changed since. */
  setDiscordStatus: (status: DiscordStatus, key: string | null) => void;
  clearDiscord: () => void;
  setDiscordShareNowPlaying: (enabled: boolean) => void;
}

export const useIntegrationsStore = create<IntegrationsState>()(
  persist(
    (set) => ({
      spotifyConnected: false,
      spotifyAnonymous: false,
      spotifyTokenExpiresAt: null,
      lastImport: null,

      discordConnected: false,
      discordOwnerKey: null,
      discordStatus: null,
      discordShareNowPlaying: true,

      setSpotifyStatus: (status) =>
        set({
          spotifyConnected: status.connected,
          spotifyAnonymous: status.anonymous,
          spotifyTokenExpiresAt: status.tokenExpiresAt,
        }),

      clearSpotify: () =>
        set({
          spotifyConnected: false,
          spotifyAnonymous: false,
          spotifyTokenExpiresAt: null,
        }),

      setLastImport: (lastImport) => set({ lastImport }),

      setDiscordConnection: (discordStatus, discordOwnerKey) =>
        set({ discordStatus, discordOwnerKey, discordConnected: discordStatus.connected }),

      setDiscordStatus: (discordStatus, key) =>
        set((state) => {
          if (state.discordOwnerKey !== key) return state;
          return discordStatus.owned
            ? { discordStatus, discordConnected: discordStatus.connected }
            : { discordStatus: null, discordConnected: false, discordOwnerKey: null };
        }),

      clearDiscord: () =>
        set({
          discordConnected: false,
          discordOwnerKey: null,
          discordStatus: null,
        }),

      setDiscordShareNowPlaying: (discordShareNowPlaying) =>
        set({ discordShareNowPlaying }),
    }),
    {
      name: 'rem-integrations',
      // Credentials (sp_dc / Discord token) are never stored here. Only
      // connection flags, the Discord owner key and non-sensitive import
      // results survive a reload.
      partialize: (state) => ({
        spotifyConnected: state.spotifyConnected,
        spotifyAnonymous: state.spotifyAnonymous,
        lastImport: state.lastImport,
        discordConnected: state.discordConnected,
        discordOwnerKey: state.discordOwnerKey,
        discordShareNowPlaying: state.discordShareNowPlaying,
      }),
    }
  )
);

/** Whether the server holds, or is re-establishing, this browser's Discord connection. */
export function isDiscordLive(
  state: Pick<IntegrationsState, 'discordOwnerKey' | 'discordConnected' | 'discordStatus'>
): boolean {
  return (
    state.discordOwnerKey !== null &&
    (state.discordConnected || Boolean(state.discordStatus?.connecting))
  );
}

// A tab with older state would write it back and lose the key made in another tab.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key === 'rem-integrations') void useIntegrationsStore.persist.rehydrate();
  });
}

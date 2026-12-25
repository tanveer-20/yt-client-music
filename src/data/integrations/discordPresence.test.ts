import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Track } from '@/types';
import { useIntegrationsStore } from '@/state/integrations';
import { usePlayerStore } from '@/state/player';
import { useUIStore } from '@/state/ui';
import type { DiscordStatus } from './api';
import * as api from './api';
import { startDiscordPresence } from './discordPresence';

vi.mock('./api');

const status = (over: Partial<DiscordStatus> = {}): DiscordStatus => ({
  owned: true,
  connected: true,
  connecting: false,
  username: 'qa',
  userId: '1',
  applicationId: null,
  activity: null,
  error: null,
  since: null,
  reconnectAttempt: 0,
  ...over,
});
const gone = status({ owned: false, connected: false, username: null, userId: null });
const track = (id: string) => ({ id, title: `Song ${id}`, artist: 'QA', duration: 100 }) as Track;
const play = (id: string) => usePlayerStore.setState({ currentTrack: track(id), state: 'playing', progress: 0 });
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const sentTitles = () => vi.mocked(api.setDiscordActivity).mock.calls.map(([, activity]) => activity.title);

let stop = () => {};

function start({ connected = true, sharing = true } = {}) {
  useIntegrationsStore.setState({
    discordConnected: connected,
    discordOwnerKey: connected ? 'key' : null,
    discordStatus: null,
    discordShareNowPlaying: sharing,
  });
  stop = startDiscordPresence();
}

beforeEach(() => {
  usePlayerStore.setState({ currentTrack: null, state: 'idle', progress: 0 });
  useUIStore.setState({ notice: null });
  vi.mocked(api.getDiscordStatus).mockResolvedValue(status());
  vi.mocked(api.setDiscordActivity).mockResolvedValue(status());
  vi.mocked(api.clearDiscordActivity).mockResolvedValue(status());
});

afterEach(() => {
  stop();
  vi.resetAllMocks();
});

describe('startDiscordPresence', () => {
  it('sends nothing at all when this browser never connected Discord', async () => {
    start({ connected: false });
    play('a');
    await settle();

    expect(api.getDiscordStatus).not.toHaveBeenCalled();
    expect(api.setDiscordActivity).not.toHaveBeenCalled();
  });

  it('sends the song when connected and sharing', async () => {
    start();
    play('a');
    await settle();

    expect(api.setDiscordActivity).toHaveBeenCalledWith('key', expect.objectContaining({ title: 'Song a', paused: false }));
  });

  it('stops and clears when sharing is turned off, and publishes again when turned on', async () => {
    start();
    play('a');
    await settle();
    useIntegrationsStore.getState().setDiscordShareNowPlaying(false);
    await settle();
    expect(api.clearDiscordActivity).toHaveBeenCalledTimes(1);

    play('b');
    await settle();
    expect(sentTitles()).toEqual(['Song a']);

    useIntegrationsStore.getState().setDiscordShareNowPlaying(true);
    await settle();
    expect(sentTitles()).toEqual(['Song a', 'Song b']);
  });

  it('clears only after a song update that is still on its way', async () => {
    let finish = (_: DiscordStatus) => {};
    vi.mocked(api.setDiscordActivity).mockReturnValue(new Promise((resolve) => (finish = resolve)));
    start();
    play('a');
    useIntegrationsStore.getState().setDiscordShareNowPlaying(false);
    await settle();
    expect(api.clearDiscordActivity).not.toHaveBeenCalled();

    finish(status());
    await settle();
    expect(api.clearDiscordActivity).toHaveBeenCalledTimes(1);
  });

  it('publishes the playing song on connecting, but not with sharing off', async () => {
    start({ connected: false });
    play('a');
    useIntegrationsStore.getState().setDiscordConnection(status(), 'new');
    await settle();
    expect(api.setDiscordActivity).toHaveBeenCalledWith('new', expect.objectContaining({ title: 'Song a' }));

    vi.mocked(api.setDiscordActivity).mockClear();
    useIntegrationsStore.getState().clearDiscord();
    useIntegrationsStore.getState().setDiscordShareNowPlaying(false);
    useIntegrationsStore.getState().setDiscordConnection(status(), 'newer');
    await settle();
    expect(api.setDiscordActivity).not.toHaveBeenCalled();
  });

  it('stops sending once the server no longer knows the connection', async () => {
    start();
    await settle();
    vi.mocked(api.setDiscordActivity).mockRejectedValue(new Error('403'));
    vi.mocked(api.getDiscordStatus).mockResolvedValue(gone);
    play('a');
    await settle();
    play('b');
    await settle();

    expect(sentTitles()).toEqual(['Song a']);
    expect(useIntegrationsStore.getState()).toMatchObject({ discordConnected: false, discordOwnerKey: null });
  });

  it('says so when the song could not be cleared', async () => {
    start();
    play('a');
    await settle();
    vi.mocked(api.clearDiscordActivity).mockRejectedValue(new Error('offline'));
    vi.mocked(api.getDiscordStatus).mockRejectedValue(new Error('offline'));
    useIntegrationsStore.getState().setDiscordShareNowPlaying(false);
    await settle();

    expect(useUIStore.getState().notice?.text).toMatch(/may still show on Discord/);
  });
});

describe('setDiscordStatus', () => {
  it('ignores a reply to a request sent before the key changed', () => {
    start({ connected: false });
    useIntegrationsStore.getState().setDiscordConnection(status(), 'new');
    useIntegrationsStore.getState().setDiscordStatus(gone, null);
    expect(useIntegrationsStore.getState().discordOwnerKey).toBe('new');

    useIntegrationsStore.getState().clearDiscord();
    useIntegrationsStore.getState().setDiscordStatus(status(), 'new');
    expect(useIntegrationsStore.getState().discordConnected).toBe(false);
  });
});

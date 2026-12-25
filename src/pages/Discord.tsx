import { useEffect, useState } from 'react';
import { Loader2, MessageCircle, Play, XCircle } from 'lucide-react';
import { connectDiscord, disconnectDiscord, setDiscordActivity } from '@/data/integrations/api';
import { currentDiscordActivity, refreshDiscordStatus } from '@/data/integrations/discordPresence';
import { useIntegrationsStore } from '@/state/integrations';
import { Switch } from '@/components/common/Switch';
import { InlineError, PrivacyNote, ServiceState } from '@/components/common/ServicePage';

export default function DiscordPage() {
  const store = useIntegrationsStore();
  const [token, setToken] = useState('');
  const [showToken, setShowToken] = useState(false);
  const [busy, setBusy] = useState<'connect' | 'disconnect' | 'share' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const ownerKey = () => useIntegrationsStore.getState().discordOwnerKey;

  const refresh = async () => {
    try {
      await refreshDiscordStatus();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not check Discord status.');
    }
  };

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), 5000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const connect = async () => {
    setBusy('connect');
    setError(null);
    try {
      const { ownerKey: newKey, ...status } = await connectDiscord(ownerKey(), { token: token.trim() });
      store.setDiscordConnection(status, newKey);
      setToken('');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Discord connection failed.');
    } finally {
      setBusy(null);
    }
  };

  const disconnect = async () => {
    setBusy('disconnect');
    setError(null);
    try {
      await disconnectDiscord(ownerKey());
      store.clearDiscord();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not disconnect Discord.');
    } finally {
      setBusy(null);
    }
  };

  const shareNowPlaying = async () => {
    setBusy('share');
    setError(null);
    const activity = currentDiscordActivity();
    if (!activity) {
      setError('Play a song first.');
      setBusy(null);
      return;
    }
    try {
      const key = ownerKey();
      store.setDiscordStatus(await setDiscordActivity(key, activity), key);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not update Discord presence.');
    } finally {
      setBusy(null);
    }
  };

  const status = store.discordStatus;
  const connected = Boolean(status?.connected);

  return (
    <div className="page narrow-page connections-page">
      <header>
        <h1 className="page-title">Discord</h1>
        <p className="page-lede">
          Show what you are listening to on your Discord profile. This is experimental and uses the
          token from your Discord app.
        </p>
      </header>

      {error && <InlineError message={error} onRetry={() => void refresh()} />}

      <ServiceState
        title="Discord connection"
        icon={<MessageCircle size={20} />}
        tone={connected ? 'on' : status?.connecting ? 'busy' : 'off'}
        label={
          connected
            ? status?.username
              ? `Connected as ${status.username}`
              : 'Connected'
            : status?.connecting
              ? 'Connecting…'
              : 'Not connected'
        }
        detail={
          connected
            ? status?.reconnectAttempt
              ? `Reconnecting, try ${status.reconnectAttempt}.`
              : undefined
            : 'Paste your Discord user token below, then press Connect.'
        }
        action={
          connected ? (
            <button
              type="button"
              className="secondary-btn danger-btn"
              onClick={() => void disconnect()}
              disabled={busy === 'disconnect'}
            >
              Disconnect
            </button>
          ) : undefined
        }
      >
        {!connected && (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void connect();
            }}
            className="setting-row stacked"
          >
            <div className="reveal-field">
              <input
                type={showToken ? 'text' : 'password'}
                value={token}
                onChange={(event) => setToken(event.target.value)}
                placeholder="Discord user token"
                autoComplete="off"
                spellCheck={false}
                className="field"
                aria-label="Discord user token"
              />
              <button type="button" className="reveal-btn" onClick={() => setShowToken(!showToken)}>
                {showToken ? 'Hide' : 'Show'}
              </button>
            </div>
            <div>
              <button type="submit" className="primary-btn" disabled={!token.trim() || busy === 'connect'}>
                {busy === 'connect' && <Loader2 size={16} className="motion-safe:animate-spin" />} Connect
              </button>
            </div>
          </form>
        )}

        {status?.error && (
          <div className="setting-row">
            <span className="status-line" data-tone="fail">
              <XCircle size={16} /> {status.error}
            </span>
          </div>
        )}
      </ServiceState>

      {connected && (
        <section className="group">
          <h2 className="group-title">Now playing</h2>
          <div className="surface group-list">
            <div className="setting-row wraps">
              <div className="setting-text">
                <span className="setting-label">Share the song playing now</span>
                <span className="setting-help">
                  {status?.activity ? `Last shared: ${status.activity.title}` : 'Nothing shared yet.'}
                </span>
              </div>
              <button
                type="button"
                className="primary-btn"
                onClick={() => void shareNowPlaying()}
                disabled={busy === 'share'}
              >
                {busy === 'share' ? (
                  <Loader2 size={16} className="motion-safe:animate-spin" />
                ) : (
                  <Play size={16} fill="currentColor" strokeWidth={0} />
                )}{' '}
                Share current track
              </button>
            </div>
            <label className="setting-row">
              <span className="setting-text">
                <span className="setting-label">Share playback automatically</span>
                <span className="setting-help">Update Discord each time you play or pause.</span>
              </span>
              <Switch
                label="Share playback automatically"
                checked={store.discordShareNowPlaying}
                onChange={store.setDiscordShareNowPlaying}
              />
            </label>
          </div>
        </section>
      )}

      <PrivacyNote>
        <p>The token stays on the Rem server and is never logged.</p>
        <p>
          Presence with a user token is unofficial. Disconnect when you are done: Discord may cancel
          the token or change how its gateway works at any time.
        </p>
      </PrivacyNote>
    </div>
  );
}

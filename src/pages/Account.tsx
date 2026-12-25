import { useEffect, useState } from 'react';
import { AlertCircle, ListMusic, Plus, ShieldCheck } from 'lucide-react';
import { extensionRequest } from '@/bridge';
import { connectAccount, disconnectAccount, fetchAccountStatus } from '@/data/library/api';
import { useAccountStore } from '@/state/account';
import { useLocalPlaylists } from '@/library/store';
import { useLibraryStore } from '@/state/library';
import { EmptyState } from '@/components/common/States';
import { LocalPlaylistList } from '@/components/music/LocalPlaylistList';

function parseCookieString(input: string): Record<string, string> {
  return input
    .split(/\r?\n|;/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => line.split('='))
    .filter((parts) => parts.length >= 2)
    .reduce<Record<string, string>>((result, parts) => {
      result[parts[0].trim()] = parts.slice(1).join('=');
      return result;
    }, {});
}

export default function AccountPage() {
  const account = useAccountStore();
  const playlists = useLocalPlaylists((s) => s.playlists);
  const create = useLocalPlaylists((s) => s.create);
  const liked = useLibraryStore((s) => s.liked);
  const recent = useLibraryStore((s) => s.recent);
  const [status, setStatus] = useState(account);
  const [cookie, setCookie] = useState('');
  const [showCookie, setShowCookie] = useState(false);
  const [busy, setBusy] = useState<'connect' | 'disconnect' | 'extension' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [newTitle, setNewTitle] = useState('');

  const load = async () => {
    try {
      const serverStatus = await fetchAccountStatus();
      setStatus((prev) => ({
        ...prev,
        connected: serverStatus.connected,
        mode: serverStatus.connected ? (serverStatus.source === 'extension' ? 'extension' : 'manual') : prev.mode,
        channelName: serverStatus.channelName,
        avatarUrl: serverStatus.avatarUrl,
      }));
    } catch {
      setError('The Rem server is offline. Local library still works.');
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const connectExtension = async () => {
    setBusy('extension');
    setError(null);
    try {
      const auth = await extensionRequest('authState', { interactive: false }, 5000);
      if (!auth.signedIn && !auth.hasCookies) throw new Error('The extension found no signed-in YouTube cookies.');
      // Signed-in browsing is still disabled; the connection is reflected locally.
      account.setAccount({ mode: 'extension', connected: true, channelName: auth.channelName, avatarUrl: auth.avatarUrl });
      setStatus(account);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not connect through the extension.');
    } finally {
      setBusy(null);
    }
  };

  const connectManual = async () => {
    setBusy('connect');
    setError(null);
    try {
      const parsed = parseCookieString(cookie);
      const serverStatus = await connectAccount(parsed, 'manual');
      account.setAccount({ mode: 'manual', connected: serverStatus.connected });
      setStatus(account);
      setCookie('');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not connect that account.');
    } finally {
      setBusy(null);
    }
  };

  const signOut = async () => {
    setBusy('disconnect');
    try {
      await disconnectAccount();
      account.signOut();
      setStatus(account);
    } finally {
      setBusy(null);
    }
  };

  const addPlaylist = () => {
    const playlist = create(newTitle);
    if (playlist) setNewTitle('');
  };

  const facts: Array<[string, number]> = [
    ['Favourites', liked.length],
    ['Recently played', recent.length],
    ['Local playlists', playlists.length],
  ];

  return (
    <div className="page narrow-page">
      <header>
        <h1 className="page-title">Account</h1>
        <p className="page-lede">
          Your library works without signing in. Connecting YouTube is for signed-in browsing later.
        </p>
      </header>

      {error && (
        <p className="surface inline-alert" role="alert">
          <AlertCircle size={18} /> {error}
        </p>
      )}

      <section className="group">
        <h2 className="group-title">YouTube account</h2>
        <div className="surface group-list">
          <div className="setting-row wraps">
            <div className="setting-text">
              <span className="setting-label">
                {account.connected
                  ? `Connected${account.channelName ? ` as ${account.channelName}` : ''}`
                  : 'Not connected'}
              </span>
              <span className="setting-help">
                {account.connected
                  ? 'Signed-in library browsing is still being finished.'
                  : 'Connect with the companion extension, or add cookies by hand below.'}
              </span>
            </div>
            <div className="row gap-2 flex-wrap">
              <button
                type="button"
                className={account.connected ? 'secondary-btn' : 'primary-btn'}
                onClick={() => void connectExtension()}
                disabled={busy === 'extension'}
              >
                <ShieldCheck size={16} /> Connect extension
              </button>
              {account.connected && (
                <button
                  type="button"
                  className="secondary-btn danger-btn"
                  onClick={() => void signOut()}
                  disabled={busy === 'disconnect'}
                >
                  Disconnect
                </button>
              )}
            </div>
          </div>

          <div className="setting-row stacked">
          <details className="disclosure">
            <summary>Add cookies by hand</summary>
            <div className="disclosure-body">
            <div className="reveal-field">
              <input
                type={showCookie ? 'text' : 'password'}
                value={cookie}
                onChange={(event) => setCookie(event.target.value)}
                placeholder="SAPISID=…; __Secure-3PAPISID=…"
                spellCheck={false}
                autoComplete="off"
                className="field"
                aria-label="YouTube cookies"
              />
              <button type="button" className="reveal-btn" onClick={() => setShowCookie(!showCookie)}>
                {showCookie ? 'Hide' : 'Show'}
              </button>
            </div>
            <div>
              <button
                type="button"
                className="secondary-btn"
                onClick={() => void connectManual()}
                disabled={!cookie.trim() || busy === 'connect'}
              >
                {busy === 'connect' ? 'Connecting…' : 'Connect locally'}
              </button>
            </div>
            <span className="setting-help">
              Cookies stay in the Rem server's memory. They are never logged, sent back or saved to disk.
            </span>
            </div>
          </details>
          </div>
        </div>
      </section>

      <section className="group">
        <h2 className="group-title">Your library on this device</h2>
        <div className="surface group-list">
          <div className="fact-row">
            {facts.map(([label, value]) => (
              <div key={label}>
                <span className="fact-value">{value.toLocaleString()}</span>
                <span className="fact-label">{label}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="group">
        <h2 className="group-title">Local playlists</h2>
        <div className="surface group-list">
          <form
            className="setting-row"
            onSubmit={(event) => {
              event.preventDefault();
              addPlaylist();
            }}
          >
            <span className="setting-field grow">
              <input
                value={newTitle}
                onChange={(event) => setNewTitle(event.target.value)}
                placeholder="Playlist name"
                className="field"
                aria-label="New playlist name"
              />
              <button type="submit" className="secondary-btn" disabled={!newTitle.trim()}>
                <Plus size={16} /> Create
              </button>
            </span>
          </form>
        </div>

        {playlists.length ? (
          <div className="mt-4">
            <LocalPlaylistList playlists={playlists} />
          </div>
        ) : (
          <EmptyState
            icon={<ListMusic size={30} />}
            title="No local playlists yet"
            description="Name one above to keep a set of songs on this device."
          />
        )}
      </section>
    </div>
  );
}

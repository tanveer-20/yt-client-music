import { useEffect, useState } from 'react';
import { Cloud, ListPlus, Loader2, Play } from 'lucide-react';
import { connectSpotify, disconnectSpotify, getSpotifyStatus, importSpotifyPlaylist } from '@/data/integrations/api';
import { useIntegrationsStore } from '@/state/integrations';
import { usePlayerStore } from '@/state/player';
import { TrackList } from '@/components/music/TrackList';
import { EmptyState } from '@/components/common/States';
import { InlineError, PrivacyNote, ServiceState } from '@/components/common/ServicePage';

export default function SpotifyPage() {
  const store = useIntegrationsStore();
  const [cookie, setCookie] = useState('');
  const [showCookie, setShowCookie] = useState(false);
  const [playlistUrl, setPlaylistUrl] = useState('');
  const [limit, setLimit] = useState(50);
  const [busy, setBusy] = useState<'connect' | 'disconnect' | 'import' | 'status' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const playQueue = usePlayerStore((s) => s.playQueue);

  const refresh = async () => {
    setBusy('status');
    try {
      store.setSpotifyStatus(await getSpotifyStatus());
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not check Spotify status.');
    } finally {
      setBusy(null);
    }
  };

  useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const connect = async () => {
    setBusy('connect');
    setError(null);
    try {
      store.setSpotifyStatus(await connectSpotify(cookie.trim()));
      setCookie('');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Spotify connection failed.');
    } finally {
      setBusy(null);
    }
  };

  const disconnect = async () => {
    setBusy('disconnect');
    try {
      store.setSpotifyStatus(await disconnectSpotify());
      store.clearSpotify();
    } finally {
      setBusy(null);
    }
  };

  const runImport = async () => {
    setBusy('import');
    setError(null);
    try {
      const result = await importSpotifyPlaylist({ playlistUrl: playlistUrl.trim(), limit });
      store.setLastImport(result);
      setPlaylistUrl('');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Spotify import failed.');
    } finally {
      setBusy(null);
    }
  };

  const result = store.lastImport;
  const matched = result?.matches.filter((match) => match.matched) ?? [];
  const matchedTracks = matched.map((match) => match.matched!);
  const checking = busy === 'status';
  const expires = store.spotifyTokenExpiresAt
    ? `Access lasts until ${new Date(store.spotifyTokenExpiresAt).toLocaleTimeString()}.`
    : undefined;

  return (
    <div className="page narrow-page connections-page">
      <header>
        <h1 className="page-title">Spotify import</h1>
        <p className="page-lede">
          Bring your Spotify playlists into Rem. Connect with your browser’s <code>sp_dc</code>{' '}
          cookie, then paste a playlist link; every song is matched to YouTube Music.
        </p>
      </header>

      {error && <InlineError message={error} onRetry={() => void refresh()} />}

      <ServiceState
        title="Spotify connection"
        icon={<Cloud size={20} />}
        tone={checking ? 'busy' : store.spotifyConnected ? 'on' : 'off'}
        label={
          checking
            ? 'Checking Spotify'
            : store.spotifyConnected
              ? store.spotifyAnonymous
                ? 'Connected without an account'
                : 'Connected'
              : 'Not connected'
        }
        detail={
          checking
            ? undefined
            : store.spotifyConnected
              ? expires
              : 'Paste your sp_dc cookie below, then press Connect.'
        }
        action={
          !checking && store.spotifyConnected ? (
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
        {!checking && !store.spotifyConnected && (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void connect();
            }}
            className="setting-row stacked"
          >
            <div className="reveal-field">
              <input
                type={showCookie ? 'text' : 'password'}
                value={cookie}
                onChange={(event) => setCookie(event.target.value)}
                placeholder="sp_dc cookie value"
                autoComplete="off"
                spellCheck={false}
                className="field"
                aria-label="Spotify sp_dc cookie"
              />
              <button type="button" className="reveal-btn" onClick={() => setShowCookie(!showCookie)}>
                {showCookie ? 'Hide' : 'Show'}
              </button>
            </div>
            <div>
              <button type="submit" className="primary-btn" disabled={!cookie.trim() || busy === 'connect'}>
                {busy === 'connect' && <Loader2 size={16} className="motion-safe:animate-spin" />} Connect
              </button>
            </div>
          </form>
        )}
      </ServiceState>

      {store.spotifyConnected && (
        <section className="group">
          <h2 className="group-title">Import a playlist</h2>
          <div className="surface group-list">
            <div className="setting-row stacked">
              <div className="setting-field import-field">
                <input
                  value={playlistUrl}
                  onChange={(event) => setPlaylistUrl(event.target.value)}
                  placeholder="https://open.spotify.com/playlist/…"
                  className="field"
                  aria-label="Spotify playlist link"
                />
                <select
                  value={limit}
                  onChange={(event) => setLimit(Number(event.target.value))}
                  className="field import-limit"
                  aria-label="Import limit"
                >
                  {[25, 50, 100, 200].map((value) => (
                    <option key={value} value={value}>{value} tracks</option>
                  ))}
                </select>
                <button
                  type="button"
                  className="primary-btn"
                  onClick={() => void runImport()}
                  disabled={!playlistUrl.trim() || busy === 'import'}
                >
                  {busy === 'import' ? (
                    <Loader2 size={16} className="motion-safe:animate-spin" />
                  ) : (
                    <ListPlus size={16} />
                  )}{' '}
                  Import
                </button>
              </div>
              <span className="setting-help">
                Large playlists take longer because every song is matched to YouTube Music.
              </span>
            </div>
          </div>
        </section>
      )}

      {result && (
        <section className="group">
          <div className="group-head">
            <h2 className="group-title">{result.playlist.name}</h2>
            {matchedTracks.length > 0 && (
              <button
                type="button"
                className="secondary-btn"
                onClick={() => playQueue(matchedTracks, 0, result.playlist.name)}
              >
                <Play size={16} fill="currentColor" strokeWidth={0} /> Play matched
              </button>
            )}
          </div>
          <p className="group-lede">
            {result.matchedCount} of {result.totalCount} songs matched ({Math.round(result.matchRate * 100)}%)
          </p>
          {matched.length ? (
            <TrackList tracks={matchedTracks} label={result.playlist.name} />
          ) : (
            <EmptyState title="No matches" description="Try a smaller limit or check the playlist link." />
          )}
        </section>
      )}

      {!result && !store.spotifyConnected && (
        <EmptyState
          icon={<Cloud size={28} />}
          title="No playlist imported yet"
          description="Connect Spotify, then paste a playlist link to import it."
        />
      )}

      <PrivacyNote>
        <p>
          Your <code>sp_dc</code> cookie is sent only to your local Rem server. It is never logged, sent back
          or stored.
        </p>
      </PrivacyNote>
    </div>
  );
}

import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Package, Play, Plus, RefreshCw, Search, Trash2, XCircle } from 'lucide-react';
import { useAddonsStore } from '@/state/addons';
import { usePlayerStore } from '@/state/player';
import { TrackList } from '@/components/music/TrackList';
import { EmptyState, LoadingState } from '@/components/common/States';
import { Switch } from '@/components/common/Switch';
import { InlineError, PrivacyNote, ServiceState } from '@/components/common/ServicePage';
import type { Addon, AddonTrack } from '@/data/addons/api';
import type { Track } from '@/types';

function addonToTrack(item: AddonTrack): Track {
  return {
    id: `${item.addonId}:${item.id}`,
    title: item.title,
    artist: item.artist,
    album: item.album,
    thumbnail: item.thumbnail || '',
    duration: item.duration,
    source: 'addon',
    addonId: item.addonId,
    streamUrl: `/api/addons/stream/${encodeURIComponent(item.addonId)}/${encodeURIComponent(item.id)}`,
  };
}

const STATUS_WORDS: Record<Addon['status'], string> = {
  ready: 'Ready',
  unreachable: 'Unreachable',
  error: 'Error',
};

function StatusBadge({ addon }: { addon: Addon }) {
  return (
    <span className="addon-status" data-status={addon.status}>
      {STATUS_WORDS[addon.status] ?? 'Error'}
    </span>
  );
}

export default function AddonsPage() {
  const {
    addons,
    loaded,
    loading,
    error,
    query,
    searchLoading,
    searchError,
    results,
    load,
    add,
    remove,
    toggle,
    move,
    refresh,
    search,
    clearSearch,
  } = useAddonsStore();
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const playQueue = usePlayerStore((s) => s.playQueue);

  useEffect(() => {
    void load();
  }, [load]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError(null);
    if (!url.trim()) return;
    setBusy('add');
    try {
      await add(url.trim());
      setUrl('');
    } catch (caught) {
      setFormError(caught instanceof Error ? caught.message : 'Could not add that addon.');
    } finally {
      setBusy(null);
    }
  };

  const runAction = async (id: string, action: () => Promise<void>) => {
    setBusy(id);
    try {
      await action();
    } catch (caught) {
      setFormError(caught instanceof Error ? caught.message : 'Add-on action failed.');
    } finally {
      setBusy(null);
    }
  };

  const tracks = results.map(addonToTrack);
  const firstLoad = loading && !loaded;
  const enabledCount = addons.filter((addon) => addon.enabled).length;

  return (
    <div className="page narrow-page connections-page">
      <header>
        <h1 className="page-title">Add-ons</h1>
        <p className="page-lede">
          Add music sources that work over the web. Rem searches the add-ons you turn on and plays
          their audio through its server, so seeking keeps working.
        </p>
      </header>

      {error && <InlineError message={error} onRetry={() => void load(true)} />}

      <ServiceState
        title="Add-ons"
        icon={<Package size={20} />}
        tone={firstLoad ? 'busy' : enabledCount > 0 ? 'on' : 'off'}
        label={
          firstLoad
            ? 'Loading add-ons'
            : addons.length === 0
              ? 'No add-ons yet'
              : `${addons.length} installed`
        }
        detail={
          firstLoad
            ? undefined
            : addons.length === 0
              ? 'Add one with its web address below.'
              : `${enabledCount} turned on.`
        }
      >
        <form onSubmit={(event) => void submit(event)} className="setting-row stacked">
          <span className="setting-label">Add an add-on</span>
          <div className="setting-field">
            <input
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              placeholder="https://example.com/addon"
              spellCheck={false}
              inputMode="url"
              className="field"
              aria-label="Addon base URL"
            />
            <button type="submit" className="primary-btn" disabled={busy === 'add'}>
              <Plus size={16} /> {busy === 'add' ? 'Adding…' : 'Add'}
            </button>
          </div>
          {formError && (
            <span className="status-line" data-tone="fail" role="alert">
              <XCircle size={16} /> {formError}
            </span>
          )}
          <span className="setting-help">
            Rem reads <code>{'{base}/manifest.json'}</code>, searches <code>{'{base}/search?q='}</code>{' '}
            and streams <code>{'{base}/stream/{id}'}</code>.
          </span>
        </form>
      </ServiceState>

      <section className="group">
        <h2 className="group-title">Installed add-ons</h2>
        {firstLoad ? null : addons.length === 0 ? (
          <EmptyState
            icon={<Package size={28} />}
            title="No add-ons yet"
            description="Add a web address above to start using music sources from other people."
          />
        ) : (
          <div className="surface group-list">
            {addons.map((addon, index) => (
              <article
                key={addon.id}
                className="setting-row stacked addon-row"
                aria-disabled={!addon.enabled}
              >
                <div className="addon-head">
                  <div className="setting-text">
                    <span className="addon-title">
                      <h3 className="setting-label addon-name">{addon.manifest?.name || addon.base}</h3>
                      <StatusBadge addon={addon} />
                    </span>
                    <span className="setting-help">
                      {addon.manifest?.description || 'No description provided.'}
                    </span>
                    <span className="addon-meta">
                      {addon.manifest?.version && <span>Version {addon.manifest.version}</span>}
                      {addon.manifest?.author && <span>{addon.manifest.author}</span>}
                      <span className="addon-base">{addon.base}</span>
                    </span>
                    {addon.error && (
                      <span className="status-line" data-tone="fail">
                        <XCircle size={16} /> {addon.error}
                      </span>
                    )}
                  </div>
                  <Switch
                    label={addon.enabled ? `Disable ${addon.id}` : `Enable ${addon.id}`}
                    checked={addon.enabled}
                    onChange={(next) => void runAction(addon.id, () => toggle(addon.id, next))}
                  />
                </div>

                <div className="addon-tools">
                  <button
                    type="button"
                    className="icon-btn lg"
                    disabled={index === 0 || busy === addon.id}
                    aria-label={`Move ${addon.id} up`}
                    onClick={() => void runAction(addon.id, () => move(addon.id, -1))}
                  >
                    <ArrowUp size={18} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn lg"
                    disabled={index === addons.length - 1 || busy === addon.id}
                    aria-label={`Move ${addon.id} down`}
                    onClick={() => void runAction(addon.id, () => move(addon.id, 1))}
                  >
                    <ArrowDown size={18} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn lg"
                    disabled={busy === addon.id}
                    aria-label={`Refresh ${addon.id}`}
                    onClick={() => void runAction(addon.id, () => refresh(addon.id))}
                  >
                    <RefreshCw size={18} />
                  </button>
                  <button
                    type="button"
                    className="secondary-btn danger-btn addon-remove"
                    disabled={busy === addon.id}
                    aria-label={`Remove ${addon.id}`}
                    onClick={() => void runAction(addon.id, () => remove(addon.id))}
                  >
                    <Trash2 size={16} /> Remove
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="group">
        <div className="group-head">
          <h2 className="group-title">Search add-ons</h2>
          <div className="group-head-actions">
            {tracks.length > 0 && (
              <button
                type="button"
                className="secondary-btn"
                onClick={() => playQueue(tracks, 0, `Addon search: ${query}`)}
              >
                <Play size={16} fill="currentColor" strokeWidth={0} /> Play all
              </button>
            )}
            {query && (
              <button type="button" className="secondary-btn" onClick={clearSearch}>
                Clear
              </button>
            )}
          </div>
        </div>
        <form
          className="surface group-list"
          onSubmit={(event) => {
            event.preventDefault();
            const value = (event.currentTarget.elements.namedItem('addonQuery') as HTMLInputElement)
              .value;
            if (value.trim()) void search(value.trim());
          }}
        >
          <div className="setting-row">
            <div className="setting-field grow">
              <input
                name="addonQuery"
                defaultValue={query}
                placeholder="Search add-on music"
                className="field"
                aria-label="Search add-ons"
              />
              <button type="submit" className="secondary-btn" disabled={searchLoading}>
                <Search size={16} /> {searchLoading ? 'Searching…' : 'Search'}
              </button>
            </div>
          </div>
        </form>

        {searchError && <InlineError message={searchError} onRetry={() => void search(query)} />}
        {!searchError && searchLoading && <LoadingState label="Searching add-ons" />}
        {!searchError && !searchLoading && query && results.length === 0 && (
          <EmptyState
            title="No add-on results"
            description="No add-on that is turned on found a match. Try other words, or turn on more add-ons."
          />
        )}
        {tracks.length > 0 && (
          <div className="addon-results">
            <TrackList tracks={tracks} label={`Addon search: ${query}`} showAlbum />
          </div>
        )}
      </section>

      <PrivacyNote>
        <p>
          An add-on sees what you search for and which songs you play from it. Add only add-ons you
          trust.
        </p>
      </PrivacyNote>
    </div>
  );
}

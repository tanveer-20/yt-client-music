import { useState } from 'react';
import { usePlayerStore } from '@/state/player';
import { useSettingsStore } from '@/state/settings';
import { getApiBase } from '@/config';
import { formatTime } from '@/lib/format';

interface DeckInfo {
  ready: string;
  network: string;
  buffered: string;
  source: string;
}

function Fact({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="setting-row">
      <span className="setting-help">{label}</span>
      <span className="setting-value">{value}</span>
    </div>
  );
}

/** Technical playback details, shown in Settings when asked for. */
export function NerdStats() {
  const current = usePlayerStore((s) => s.currentTrack);
  const state = usePlayerStore((s) => s.state);
  const progress = usePlayerStore((s) => s.progress);
  const duration = usePlayerStore((s) => s.duration);
  const settings = useSettingsStore();
  const [deck, setDeck] = useState<DeckInfo | 'none' | null>(null);

  const inspect = () => {
    const el = document.getElementById('rem-deck-a') as HTMLAudioElement | null;
    const idle = document.getElementById('rem-deck-b') as HTMLAudioElement | null;
    if (!el) {
      setDeck('none');
      return;
    }
    const buffered = el.buffered.length
      ? `${formatTime(el.buffered.start(0))} to ${formatTime(el.buffered.end(el.buffered.length - 1))}`
      : 'None';
    const target = !el.paused || el.readyState > 0 ? el : idle;
    const source = target?.currentSrc || el.currentSrc || '';
    setDeck({
      ready: `${el.readyState} of 4`,
      network: `${el.networkState} of 3`,
      buffered,
      source: source ? source.split('/').slice(-1)[0] : 'None',
    });
  };

  return (
    <section className="group">
      <h2 className="group-title">Nerd stats</h2>
      <div className="surface group-list">
        <Fact label="Engine" value="Proxy deck (dual audio)" />
        <Fact label="Server" value={getApiBase()} />
        <Fact label="State" value={state} />
        <Fact label="Song" value={current?.title || 'None'} />
        <Fact label="Position" value={`${formatTime(progress)} of ${formatTime(duration)}`} />
        <Fact label="Crossfade" value={`${settings.crossfadeSec} s`} />
        <Fact label="Quality" value={settings.quality} />
        {deck === 'none' && <Fact label="Audio deck" value="No deck yet. Play a song first." />}
        {deck && deck !== 'none' && (
          <>
            <Fact label="Ready state" value={deck.ready} />
            <Fact label="Network state" value={deck.network} />
            <Fact label="Buffered" value={deck.buffered} />
            <Fact label="Source" value={<code className="break-all">{deck.source}</code>} />
          </>
        )}
        <div className="setting-row">
          <span className="setting-help">Read the audio deck's state at this moment.</span>
          <button type="button" className="secondary-btn" onClick={inspect}>
            Inspect audio deck
          </button>
        </div>
      </div>
    </section>
  );
}

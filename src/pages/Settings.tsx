import { useEffect, useState } from 'react';
import { CheckCircle2, XCircle } from 'lucide-react';
import { useSettingsStore, type Quality, type Theme } from '@/state/settings';
import { useAutomixStore } from '@/playback/automix';
import { checkHealth } from '@/data/music/api';
import { NerdStats } from '@/shell/NerdStats';
import { usePlayerStore } from '@/state/player';
import { SegmentedControl } from '@/components/common/SegmentedControl';
import { Switch } from '@/components/common/Switch';
import { isNative } from '@/lib/platform';
import { lastStreamFailure } from '@/playback/diagnostics';

function Group({ title, children, note }: { title: string; children: React.ReactNode; note?: string }) {
  return (
    <section className="group">
      <h2 className="group-title">{title}</h2>
      <div className="surface group-list">{children}</div>
      {note && <p className="group-note">{note}</p>}
    </section>
  );
}

/** Label and help on the left, the control on the right. */
function Row({
  label,
  help,
  children,
  wraps,
}: {
  label: string;
  help?: string;
  children: React.ReactNode;
  /** Let a wide control move under the label on phones. */
  wraps?: boolean;
}) {
  return (
    <div className={`setting-row${wraps ? ' wraps' : ''}`}>
      <div className="setting-text">
        <span className="setting-label">{label}</span>
        {help && <span className="setting-help">{help}</span>}
      </div>
      {children}
    </div>
  );
}

function Toggle({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <label className="setting-row">
      <span className="setting-text">
        <span className="setting-label">{label}</span>
        {description && <span className="setting-help">{description}</span>}
      </span>
      <Switch label={label} checked={checked} onChange={onChange} />
    </label>
  );
}

function SliderRow({
  label,
  value,
  help,
  ...input
}: {
  label: string;
  value: string;
  help: string;
  min: number;
  max: number;
  current: number;
  ariaLabel: string;
  onChange: (next: number) => void;
}) {
  const { min, max, current, ariaLabel, onChange } = input;
  return (
    <div className="setting-row stacked">
      <div className="setting-head">
        <span className="setting-label">{label}</span>
        <span className="setting-value">{value}</span>
      </div>
      <input
        type="range"
        className="slider"
        min={min}
        max={max}
        step={1}
        value={current}
        aria-label={ariaLabel}
        style={{ ['--fill' as string]: `${((current - min) / (max - min)) * 100}%` }}
        onChange={(event) => onChange(Number(event.target.value))}
      />
      <span className="setting-help">{help}</span>
    </div>
  );
}

/** Each entry: what the shortcut does, then the keys; more than one means "or". */
const SHORTCUTS: Array<[string, string[]]> = [
  ['Search', ['/', 'Ctrl K']],
  ['Play or pause', ['Space', 'K']],
  ['Seek 5 seconds', ['← →']],
  ['Previous or next song', ['Shift ← →']],
  ['Volume', ['↑ ↓']],
  ['Mute', ['M']],
  ['Shuffle', ['S']],
  ['Repeat mode', ['R']],
  ['Up next panel', ['Q']],
  ['Lyrics panel', ['L']],
  ['Full-screen player', ['F']],
  ['Close panel', ['Esc']],
];

const RATES = [0.75, 1, 1.25, 1.5];

export default function SettingsPage() {
  const [streamFailure] = useState(lastStreamFailure);
  const settings = useSettingsStore();
  const automix = useAutomixStore();
  const playbackRate = usePlayerStore((s) => s.playbackRate);
  const setPlaybackRate = usePlayerStore((s) => s.setPlaybackRate);
  const [serverUrl, setServerUrl] = useState(settings.serverUrl);
  const [health, setHealth] = useState<'idle' | 'checking' | 'ok' | 'fail'>('idle');

  useEffect(() => {
    setServerUrl(settings.serverUrl);
  }, [settings.serverUrl]);

  const testServer = async () => {
    setHealth('checking');
    const ok = await checkHealth();
    setHealth(ok ? 'ok' : 'fail');
  };

  const qualities: Array<{ id: Quality; label: string }> = [
    { id: 'high', label: 'High' },
    { id: 'medium', label: 'Medium' },
  ];

  const themes: Array<{ id: Theme; label: string }> = [
    { id: 'system', label: 'System' },
    { id: 'light', label: 'Light' },
    { id: 'dark', label: 'Dark' },
    { id: 'black', label: 'Black' },
  ];

  return (
    <div className="page narrow-page">
      <header>
        <h1 className="page-title">Settings</h1>
        <p className="page-lede">Changes save and apply at once.</p>
      </header>

      <Group title="Playback">
        <SliderRow
          label="Crossfade"
          value={settings.crossfadeSec === 0 ? 'Off' : `${settings.crossfadeSec} s`}
          help="Blend the end of one song into the start of the next. Set it to 0 to turn it off."
          min={0}
          max={12}
          current={settings.crossfadeSec}
          ariaLabel="Crossfade duration"
          onChange={settings.setCrossfadeSec}
        />

        <Toggle
          label="Automix"
          description="Listen to each song and shape the blend: calm songs blend longer, energetic ones cut sooner."
          checked={automix.enabled}
          onChange={automix.setEnabled}
        />

        {automix.enabled && (
          <SliderRow
            label="Automix length"
            value={`${automix.transitionSec} s`}
            help="The starting blend while Rem listens to the song; each song then adjusts it."
            min={1}
            max={12}
            current={automix.transitionSec}
            ariaLabel="Automix transition length"
            onChange={automix.setTransitionSec}
          />
        )}

        <Toggle
          label="Autoplay similar songs"
          description="Keep the music going with related songs when the queue ends."
          checked={settings.autoplaySimilar}
          onChange={settings.setAutoplaySimilar}
        />

        <Toggle
          label="Skip silence"
          description="Trim silent intros and endings while playing."
          checked={settings.skipSilence}
          onChange={settings.setSkipSilence}
        />

        <Row label="Playback speed" help="Changes the song that is playing now." wraps>
          <SegmentedControl
            label="Playback speed"
            options={RATES.map((rate) => ({ id: String(rate), label: `${rate}×` }))}
            value={String(playbackRate)}
            onChange={(rate) => setPlaybackRate(Number(rate))}
          />
        </Row>

        <Row label="Stream quality" help="The audio quality Rem asks for when it has a choice." wraps>
          <SegmentedControl label="Stream quality" options={qualities} value={settings.quality} onChange={settings.setQuality} />
        </Row>
      </Group>

      <Group title="Appearance">
        <Row label="Theme" help="Follow your device, or keep Rem light or dark. Black puts the dark theme on a pure black page, which saves power on OLED screens." wraps>
          <SegmentedControl label="Theme" options={themes} value={settings.theme} onChange={settings.setTheme} />
        </Row>
      </Group>

      <Group title="Interface">
        <Toggle
          label="Show nerd stats"
          description="Show technical playback details on this page."
          checked={settings.showNerdStats}
          onChange={settings.setShowNerdStats}
        />
      </Group>

      {settings.showNerdStats && <NerdStats />}

      <Group title="Keyboard shortcuts">
        {SHORTCUTS.map(([action, keys]) => (
          <div key={action} className="setting-row">
            <span className="setting-label">{action}</span>
            <span className="keys">
              {keys.map((key, index) => (
                <span key={key} className="row gap-1">
                  {index > 0 && <span className="or">or</span>}
                  <kbd className="key">{key}</kbd>
                </span>
              ))}
            </span>
          </div>
        ))}
      </Group>

      <Group
        title="Advanced"
        note="Rem is a YouTube Music client. With the companion extension it streams straight from YouTube; without it, it uses YouTube's own player. Version 2.0.0."
      >
        {isNative() && streamFailure && (
          <Row
            label="Last song that needed YouTube's player"
            help={`${streamFailure.title}, ${new Date(streamFailure.at).toLocaleString()}. ${streamFailure.reason}`}
          >
            {null}
          </Row>
        )}
        <label className="setting-row stacked">
          <span className="setting-text">
            <span className="setting-label">Your own server</span>
            <span className="setting-help">
              Leave this empty to use the built-in service. Fill it in only if you run your own Rem
              server, for example http://192.168.1.20:3001.
            </span>
          </span>
          <span className="setting-field">
            <input
              value={serverUrl}
              onChange={(event) => setServerUrl(event.target.value)}
              placeholder="http://192.168.1.20:3001"
              className="field"
              spellCheck={false}
            />
            <button
              type="button"
              className="secondary-btn"
              onClick={() => {
                settings.setServerUrl(serverUrl.trim());
                void testServer();
              }}
            >
              Save
            </button>
          </span>
        </label>

        <div className="setting-row">
          <span className="status-line" role="status" data-tone={health}>
            {health === 'ok' ? (
              <>
                <CheckCircle2 size={16} /> The server answered.
              </>
            ) : health === 'fail' ? (
              <>
                <XCircle size={16} /> The server did not answer. Check the address and try again.
              </>
            ) : health === 'checking' ? (
              <>Checking…</>
            ) : (
              <span className="t-secondary">Not checked yet</span>
            )}
          </span>
          <button type="button" className="secondary-btn" onClick={() => void testServer()}>
            Test connection
          </button>
        </div>
      </Group>
    </div>
  );
}

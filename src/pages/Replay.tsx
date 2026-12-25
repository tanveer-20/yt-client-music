import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, Play, Share2, Trash2, Upload } from 'lucide-react';
import { useReplaySummary } from '@/replay/useReplaySummary';
import { downloadReplayPoster } from '@/replay/poster';
import { usePlayerStore } from '@/state/player';
import { Artwork } from '@/components/common/Artwork';
import { SegmentedControl } from '@/components/common/SegmentedControl';
import { ErrorState, LoadingState } from '@/components/common/States';
import { Lockup } from '@/components/music/Lockups';
import { formatLongTime } from '@/lib/format';
import type { Track } from '@/types';
import type { ReplayActivityPoint, ReplayRange, ReplayTopItem } from '@/replay/types';

const RANGES: Array<{ id: ReplayRange; label: string }> = [
  { id: 'week', label: '7 days' },
  { id: 'month', label: '30 days' },
  { id: 'year', label: '1 year' },
  { id: 'all', label: 'All time' },
];

/** How each period reads at the end of a sentence. */
const PERIOD: Record<ReplayRange, string> = {
  week: 'in the last 7 days',
  month: 'in the last 30 days',
  year: 'in the last year',
  all: 'since you started',
};

function plural(count: number, word: string): string {
  return `${count.toLocaleString()} ${word}${count === 1 ? '' : 's'}`;
}

function itemTrack(item: ReplayTopItem): Track {
  return {
    id: item.id,
    title: item.name,
    artist: item.artist || 'Unknown artist',
    thumbnail: item.artwork || '',
    duration: item.duration || 0,
  };
}

function dayLabel(date: string, weekday: boolean): string {
  const [y, m, d] = date.split('-').map(Number);
  const value = new Date(y, (m || 1) - 1, d || 1);
  return value.toLocaleDateString(undefined, weekday ? { weekday: 'short' } : { month: 'short', day: 'numeric' });
}

/** Listening per day: one colour, labelled axes, and the busiest day in words. */
function ActivityChart({ points, weekday }: { points: ReplayActivityPoint[]; weekday: boolean }) {
  const max = Math.max(...points.map((point) => point.seconds), 1);
  const peak = points.reduce((best, point) => (point.seconds > best.seconds ? point : best), points[0]);
  const total = points.reduce((sum, point) => sum + point.seconds, 0);
  const ticks = [points[0], points[Math.floor((points.length - 1) / 2)], points[points.length - 1]];

  return (
    <figure className="replay-chart surface">
      <div
        className="chart-plot"
        role="img"
        aria-label={`Listening per day, ${points.length} days. Most on ${dayLabel(peak.date, false)}: ${formatLongTime(peak.seconds)}.`}
      >
        <span className="chart-max">{formatLongTime(max)}</span>
        <div className="chart-bars" data-count={points.length}>
          {points.map((point) => (
            <span
              key={point.date}
              className="chart-bar"
              title={`${dayLabel(point.date, false)}: ${formatLongTime(point.seconds)}`}
              style={{ height: `${point.seconds > 0 ? Math.max(3, (point.seconds / max) * 100) : 0}%` }}
            />
          ))}
        </div>
      </div>
      <div className="chart-x" aria-hidden="true">
        {ticks.map((point, index) => (
          <span key={`${point.date}:${index}`}>{dayLabel(point.date, weekday)}</span>
        ))}
      </div>
      <figcaption className="chart-caption">
        {total > 0
          ? `Your busiest day was ${dayLabel(peak.date, false)}, with ${formatLongTime(peak.seconds)}.`
          : 'Nothing played on these days yet.'}
      </figcaption>
    </figure>
  );
}

function RankRow({ item, rank }: { item: ReplayTopItem; rank: number }) {
  const playQueue = usePlayerStore((s) => s.playQueue);
  const play = () => playQueue([itemTrack(item)], 0, `Replay: ${item.name}`);

  return (
    <div
      className="track-row"
      role="button"
      tabIndex={0}
      onClick={play}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          play();
        }
      }}
    >
      <span className="track-index">{rank}</span>
      <span className="track-art">
        <Artwork src={item.artwork} alt="" size={96} />
      </span>
      <span className="track-main">
        <span className="track-title">{item.name}</span>
        <span className="track-artist">{item.artist || 'Unknown artist'}</span>
      </span>
      <span className="replay-count">
        <span>{plural(item.plays, 'play')}</span>
        <span>{formatLongTime(item.seconds)}</span>
      </span>
    </div>
  );
}

/** Covers sized by rank: the first is twice as large as the rest. */
function RankCovers({ items, kind }: { items: ReplayTopItem[]; kind: 'artist' | 'album' }) {
  return (
    <ol className="rank-grid">
      {items.map((item, index) => (
        <li key={item.id} data-rank={index + 1}>
          <Lockup
            item={{
              id: item.id,
              kind,
              title: item.name,
              subtitle: kind === 'album' && item.artist ? item.artist : plural(item.plays, 'play'),
              artwork: item.artwork,
              round: kind === 'artist',
            }}
            to={`/search?q=${encodeURIComponent(kind === 'album' ? `${item.name} ${item.artist || ''}`.trim() : item.name)}`}
          />
        </li>
      ))}
    </ol>
  );
}

function Section({ title, empty, children }: { title: string; empty: boolean; children: React.ReactNode }) {
  return (
    <section>
      <div className="shelf-head">
        <h2 className="shelf-title">{title}</h2>
      </div>
      {empty ? <p className="replay-empty">Nothing here yet. Play a few songs and it fills in.</p> : children}
    </section>
  );
}

export default function ReplayPage() {
  const { range, setRange, summary, recent, loading, error, reload, downloadBackup, readBackup, reset } = useReplaySummary();
  const fileRef = useRef<HTMLInputElement>(null);
  const [backupBusy, setBackupBusy] = useState<'poster' | null>(null);
  const [backupMessage, setBackupMessage] = useState<string | null>(null);
  const playQueue = usePlayerStore((s) => s.playQueue);

  const sharePoster = () => {
    if (!summary) return;
    setBackupBusy('poster');
    try {
      downloadReplayPoster(summary, RANGES.find((entry) => entry.id === range)?.label ?? '');
      setBackupMessage('Poster downloaded.');
    } catch {
      setBackupMessage('Could not draw the poster. Try again.');
    } finally {
      setBackupBusy(null);
    }
  };

  if (loading && !summary) return <LoadingState label="Loading Replay" />;
  if (error) return <ErrorState message={error} onRetry={() => void reload()} />;

  const minutes = Math.round((summary?.seconds || 0) / 60);
  const plays = summary?.plays || 0;
  const topTracks = summary?.topTracks ?? [];

  return (
    <div className="page">
      <header className="replay-head">
        <h1 className="page-title">Replay</h1>
        <SegmentedControl label="Period" options={RANGES} value={range} onChange={setRange} />
      </header>

      <section className="replay-hero" aria-label="Total listening">
        <p className="replay-total">
          <span className="replay-number">{minutes.toLocaleString()}</span>
          <span className="replay-unit">minutes listened</span>
        </p>
        <p className="replay-sentence">
          {plays > 0
            ? `That's ${plural(plays, 'play')} of ${plural(summary?.uniqueTracks || 0, 'song')} by ${plural(
                summary?.uniqueArtists || 0,
                'artist'
              )} ${PERIOD[range]}. Replay stays on this device.`
            : range === 'all'
              ? 'Play a few songs and your listening shows up here. Replay stays on this device.'
              : `Nothing played ${PERIOD[range]} yet.`}
        </p>

        <div className="replay-actions">
          {topTracks.length > 0 ? (
            <button
              type="button"
              className="primary-btn"
              onClick={() => playQueue(topTracks.map(itemTrack), 0, 'Replay top songs')}
            >
              <Play size={16} fill="currentColor" strokeWidth={0} /> Play top songs
            </button>
          ) : (
            range === 'all' && (
              <Link to="/" className="primary-btn">
                Browse music
              </Link>
            )
          )}
          <button type="button" className="secondary-btn" onClick={sharePoster} disabled={!summary || backupBusy === 'poster'}>
            <Share2 size={16} /> {backupBusy === 'poster' ? 'Drawing…' : 'Share poster'}
          </button>
          <button type="button" className="secondary-btn" onClick={() => void downloadBackup()}>
            <Download size={16} /> Export backup
          </button>
          <button type="button" className="secondary-btn" onClick={() => fileRef.current?.click()}>
            <Upload size={16} /> Import backup
          </button>
          <button
            type="button"
            className="secondary-btn danger-btn"
            onClick={() => {
              if (window.confirm('Delete all Replay data on this device?')) void reset();
            }}
          >
            <Trash2 size={16} /> Clear
          </button>
        </div>
        {backupMessage && (
          <p role="status" className="replay-status">
            {backupMessage}
          </p>
        )}
        <input
          ref={fileRef}
          type="file"
          accept="application/json"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (!file) return;
            void readBackup(file)
              .then(() => setBackupMessage('Backup imported.'))
              .catch((caught: unknown) =>
                setBackupMessage(caught instanceof Error ? caught.message : 'Import failed. Check that the file is a Replay backup.')
              );
            event.target.value = '';
          }}
        />
      </section>

      <section className="replay-section">
        <div className="shelf-head">
          <h2 className="shelf-title">Activity</h2>
        </div>
        {summary?.activity.length ? (
          <ActivityChart points={summary.activity} weekday={range === 'week'} />
        ) : (
          <p className="replay-empty">Play a few songs and this chart fills in.</p>
        )}
      </section>

      <div className="replay-columns replay-section">
        <Section title="Top songs" empty={!topTracks.length}>
          <div className="tracklist">
            {topTracks.map((item, index) => (
              <RankRow key={item.id} item={item} rank={index + 1} />
            ))}
          </div>
        </Section>

        <Section title="Recent plays" empty={!recent.length}>
          <div className="tracklist">
            {recent.map((play, index) => (
              <div key={`${play.trackId}:${play.startedAt}:${index}`} className="track-row">
                <span className="track-art">
                  <Artwork src={play.artwork} alt="" size={96} />
                </span>
                <span className="track-main">
                  <span className="track-title">{play.title}</span>
                  <span className="track-artist">{play.artist}</span>
                </span>
                <span className="replay-count">
                  <span>{formatLongTime(play.playedSeconds)}</span>
                </span>
              </div>
            ))}
          </div>
        </Section>
      </div>

      <div className="replay-section">
        <Section title="Top artists" empty={!summary?.topArtists.length}>
          <RankCovers items={summary?.topArtists ?? []} kind="artist" />
        </Section>
      </div>

      <div className="replay-section">
        <Section title="Top albums" empty={!summary?.topAlbums.length}>
          <RankCovers items={summary?.topAlbums ?? []} kind="album" />
        </Section>
      </div>
    </div>
  );
}

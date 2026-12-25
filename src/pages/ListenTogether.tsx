import { useEffect, useState, type CSSProperties } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertCircle, Copy, ListMusic, LogIn, LogOut, Pause, Play, Radio, SkipBack, SkipForward, Users } from 'lucide-react';
import { useParty } from '@/party/useParty';
import { usePlayerStore } from '@/state/player';
import { Artwork } from '@/components/common/Artwork';
import { EmptyState } from '@/components/common/States';
import { StageLight } from '@/components/music/Stage';
import { formatTime } from '@/lib/format';

/** One or two letters for a listener's avatar. */
function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '?';
  const letters = words.length > 1 ? words[0][0] + words[words.length - 1][0] : words[0].slice(0, 2);
  return letters.toUpperCase();
}

export default function ListenTogetherPage() {
  const [params] = useSearchParams();
  const party = useParty(params.get('room'));
  const [name, setName] = useState('');
  const [code, setCode] = useState(params.get('room') || '');
  const [busy, setBusy] = useState<'host' | 'join' | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const progress = usePlayerStore((s) => s.progress);
  const duration = usePlayerStore((s) => s.duration);

  useEffect(() => {
    const invite = params.get('room');
    if (invite && party.status === 'idle' && name.trim()) {
      void join(invite.toUpperCase(), name);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  const host = async () => {
    setBusy('host');
    setFormError(null);
    try {
      await party.createRoom(`${name.trim() || 'Rem'}'s room`, name.trim() || 'Host');
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Could not host a room.');
    } finally {
      setBusy(null);
    }
  };

  const join = async (room: string, memberName: string) => {
    setBusy('join');
    setFormError(null);
    try {
      party.connect({ room, name: memberName || 'Guest' });
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Could not join that room.');
    } finally {
      setBusy(null);
    }
  };

  const copyInvite = async () => {
    const url = `${window.location.origin}/listen-together?room=${party.welcome?.room.code || code}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setFormError('Clipboard access was blocked.');
    }
  };

  const playback = party.playback;
  const isHost = party.role === 'host';
  const hostName = party.members.find((member) => member.role === 'host')?.name || party.welcome?.room.hostName;
  const player = usePlayerStore.getState();
  const canJoin = Boolean(code.trim()) && busy !== 'join';
  const upNext = party.queue.slice(Math.max(0, party.queueIndex + 1), party.queueIndex + 6);

  return (
    <div className="page narrow-page">
      <header>
        <h1 className="page-title">Listen together</h1>
        <p className="page-lede">
          Host a room, share the invite, and everyone hears the same music in sync.
        </p>
      </header>

      {party.status === 'idle' || party.status === 'closed' ? (
        <>
          {party.closedReason && (
            <p className="surface inline-alert" role="alert">
              <AlertCircle size={18} /> {party.closedReason}
            </p>
          )}
          {formError && (
            <p className="surface inline-alert" role="alert">
              <AlertCircle size={18} /> {formError}
            </p>
          )}

          <label className="party-name">
            <span className="setting-label">Your name</span>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Alex"
              className="field"
              autoComplete="nickname"
              aria-label="Your name"
            />
            <span className="setting-help">Everyone in the party sees this name.</span>
          </label>

          <div className="party-choices">
            <section className="surface party-choice" aria-labelledby="party-start-title">
              <span className="party-choice-icon" aria-hidden="true">
                <Radio size={22} />
              </span>
              <h2 id="party-start-title" className="party-choice-title">
                Start a party
              </h2>
              <p className="party-choice-text">
                Host a room on this device, then open the invite on another phone or computer.
              </p>
              <button
                type="button"
                className="primary-btn party-choice-action"
                onClick={() => void host()}
                disabled={busy === 'host'}
              >
                <Radio size={16} /> {busy === 'host' ? 'Creating…' : 'Host a room'}
              </button>
            </section>

            <form
              className="surface party-choice"
              aria-labelledby="party-join-title"
              onSubmit={(event) => {
                event.preventDefault();
                if (canJoin) void join(code.trim(), name.trim());
              }}
            >
              <span className="party-choice-icon" aria-hidden="true">
                <LogIn size={22} />
              </span>
              <h2 id="party-join-title" className="party-choice-title">
                Join with a code
              </h2>
              <p className="party-choice-text">Type the code from the host’s invite, then press Enter.</p>
              <input
                value={code}
                onChange={(event) => setCode(event.target.value.toUpperCase())}
                placeholder="ABCDE6"
                className="field party-code-field"
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                enterKeyHint="go"
                aria-label="Room code"
              />
              <button type="submit" className="secondary-btn party-choice-action" disabled={!canJoin}>
                {busy === 'join' ? 'Joining…' : 'Join'}
              </button>
            </form>
          </div>
        </>
      ) : (
        <>
          <section className="surface party-head" aria-label="Party">
            <div className="party-head-main">
              <span className="party-room-name">{party.welcome?.room.name || 'Rem room'}</span>
              <span className="party-code">{party.welcome?.room.code || code}</span>
              <span className="party-facts">
                <span>Hosted by {hostName || 'Host'}</span>
                <span>{party.members.length} listening</span>
              </span>
            </div>
            <div className="party-head-actions">
              <button type="button" className="secondary-btn" onClick={() => void copyInvite()}>
                <Copy size={16} /> {copied ? 'Copied' : 'Copy invite'}
              </button>
              <button type="button" className="secondary-btn" onClick={party.leave}>
                <LogOut size={16} /> Leave
              </button>
            </div>
            <p className="party-status" data-tone={party.status === 'connected' ? 'ok' : 'wait'}>
              <span className="party-status-dot" aria-hidden="true" />
              <span>
                {party.status === 'connected'
                  ? 'Connected'
                  : party.status === 'connecting'
                    ? 'Connecting…'
                    : 'Reconnecting…'}
              </span>
              {party.status === 'connected' && party.latency ? (
                <span className="tabular">{party.latency} ms</span>
              ) : null}
              {party.role ? <span>{party.role === 'host' ? 'You are the host' : 'You are a guest'}</span> : null}
            </p>
            {party.activity && (
              <p className="party-activity" role="status">
                {party.activity}
              </p>
            )}
          </section>

          {!isHost && playback?.playing && !party.listening && (
            <button type="button" className="primary-btn party-listen" onClick={party.startListening}>
              Tap to join audio
            </button>
          )}

          <section className="party-section" aria-labelledby="party-members-title">
            <div className="shelf-head">
              <h2 id="party-members-title" className="shelf-title">
                Members
              </h2>
            </div>
            {party.members.length ? (
              <ul className="party-members">
                {party.members.map((member) => (
                  <li
                    key={member.id}
                    className="party-member"
                    style={{ '--member-colour': member.colour } as CSSProperties}
                  >
                    <span className="party-avatar" aria-hidden="true">
                      {initials(member.name)}
                    </span>
                    <span className="party-member-name">{member.name}</span>
                    <span className="party-member-role">{member.role === 'host' ? 'Host' : 'Guest'}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState
                icon={<Users size={28} />}
                title="No members"
                description="Share the invite link to add listeners."
              />
            )}
          </section>

          {playback && (
            <section className="party-stage" aria-labelledby="party-song-title">
              <StageLight src={playback.artwork} />
              <div className="party-stage-inner">
                <div className="party-stage-art">
                  <Artwork src={playback.artwork} videoId={playback.trackId} alt={playback.title} size={320} />
                </div>
                <div className="party-stage-meta">
                  <span className="party-stage-label">
                    {playback.playing ? 'Playing for everyone' : 'Paused for everyone'}
                  </span>
                  <h2 id="party-song-title" className="party-stage-title">
                    {playback.title}
                  </h2>
                  <span className="party-stage-artist">{playback.artist}</span>
                  <span className="party-stage-time">
                    <span>{formatTime(progress || playback.position)}</span>
                    <span>of</span>
                    <span>{formatTime(duration || playback.duration)}</span>
                  </span>
                </div>
              </div>

              {isHost && party.request && (
                <p className="party-stage-note" role="status">
                  {party.request} asked you to resume the music.
                </p>
              )}
              {isHost && (
                <div className="party-controls">
                  <button type="button" className="player-btn" onClick={() => player.previous()} aria-label="Previous">
                    <SkipBack size={20} fill="currentColor" strokeWidth={0} />
                  </button>
                  <button
                    type="button"
                    className={playback.playing ? 'player-btn' : 'player-btn play'}
                    onClick={() => player.play()}
                    aria-label="Play"
                  >
                    <Play size={20} fill="currentColor" strokeWidth={0} />
                  </button>
                  <button
                    type="button"
                    className={playback.playing ? 'player-btn play' : 'player-btn'}
                    onClick={() => player.pause()}
                    aria-label="Pause"
                  >
                    <Pause size={20} fill="currentColor" strokeWidth={0} />
                  </button>
                  <button type="button" className="player-btn" onClick={() => player.next()} aria-label="Next">
                    <SkipForward size={20} fill="currentColor" strokeWidth={0} />
                  </button>
                </div>
              )}
              {!isHost && (
                <div className="party-guest-line">
                  <p className="party-stage-note">
                    {playback.playing ? 'Playback is controlled by the host.' : 'The host paused the music.'}
                  </p>
                  {!playback.playing && (
                    <button
                      type="button"
                      className="secondary-btn"
                      onClick={party.askToPlay}
                      disabled={party.status !== 'connected'}
                    >
                      <Play size={16} /> Ask to resume
                    </button>
                  )}
                </div>
              )}
            </section>
          )}

          <section className="party-section" aria-labelledby="party-queue-title">
            <div className="shelf-head">
              <h2 id="party-queue-title" className="shelf-title">
                Up next
              </h2>
            </div>
            {party.queue.length ? (
              upNext.length ? (
                <ol className="tracklist party-queue">
                  {upNext.map((track, offset) => (
                    <li key={track.id} className="track-row">
                      <span className="track-index">{offset + 1}</span>
                      <span className="track-art">
                        <Artwork src={track.thumbnail} videoId={track.id} alt="" size={96} />
                      </span>
                      <span className="track-main">
                        <span className="track-title">{track.title}</span>
                        <span className="track-artist">{track.artist}</span>
                      </span>
                      <span className="track-duration">{formatTime(track.duration)}</span>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="party-queue-end">This is the last song in the party queue.</p>
              )
            ) : (
              <EmptyState
                icon={<ListMusic size={28} />}
                title="The party queue is empty"
                description={
                  isHost
                    ? 'As host, play an album or playlist and the queue appears here.'
                    : 'When the host plays an album or playlist, it appears here.'
                }
                action={
                  isHost ? (
                    <Link to="/" className="secondary-btn">
                      Find music
                    </Link>
                  ) : undefined
                }
              />
            )}
          </section>
        </>
      )}
    </div>
  );
}

import type { Track } from '@/types';
import { usePlayerStore } from '@/state/player';
import { useSettingsStore } from '@/state/settings';
import { fetchSuggestions } from '@/data/music/api';
import { createMediaMetadata } from './mediaSession';
import { isNative, setReferrerPolicy } from '@/lib/platform';
import { recordStreamFailure } from './diagnostics';
import {
  cachedDirectUrl,
  directMode,
  directUsesCors,
  invalidateDirectUrl,
  prefetchDirectUrl,
  probeDirectPlayback,
  playableSrc,
  resolvePlaybackUrl,
} from './source';
import { YouTubeEmbed } from './embed';
import { useUIStore } from '@/state/ui';
import { useAutomixStore, analyzeAudioUrl, planAutomixTransition, type AudioAnalysis } from './automix';

type DeckId = 'a' | 'b';

interface CrossfadeState {
  from: DeckId;
  to: DeckId;
  startedAt: number;
  durationMs: number;
  nextIndex: number;
  nextTrack: Track;
}

const CROSSFADE_MIN_MS = 800;

/**
 * Rem PlaybackEngine — proxy deck.
 *
 * Two audio elements allow a true equal-power crossfade between tracks.
 * With the companion extension the decks run through a Web Audio graph; native
 * WebViews and the no-extension server path stay on the element volume path
 * because googlevideo does not expose CORS headers without the extension.
 */
export class PlaybackEngine {
  private deckA: HTMLAudioElement | null = null;
  private deckB: HTMLAudioElement | null = null;
  private ctx: AudioContext | null = null;
  private gains: Record<DeckId, GainNode | null> = { a: null, b: null };
  private active: DeckId = 'a';
  private crossfade: CrossfadeState | null = null;
  private raf = 0;
  private loadToken = 0;
  private lastPositionReport = 0;
  private retries = new Map<string, number>();
  /** Songs in a row that failed to load; stops an endless skip loop. */
  private failedInARow = 0;
  /** The similar-songs lookup in progress; cleared as soon as the listener acts. */
  private autoplayRequest: symbol | null = null;
  private cleanups: Array<() => void> = [];
  private initialized = false;
  private analyses = new Map<string, AudioAnalysis>();
  private analysisInFlight = new Map<string, Promise<void>>();
  private embed: YouTubeEmbed | null = null;
  private embedActive = false;
  /** The embed errored or never started; it ignores playVideo until a new load. */
  private embedFailed = false;
  private embedStartedAt = 0;
  private lastEmbedReport = 0;
  private embedFailures = 0;
  /** When the page last came back into view. */
  private shownAt = 0;

  init(): void {
    if (this.initialized) return;
    this.initialized = true;

    // Playback prefers the user's own IP (via the companion extension) over
    // the proxy; probe once so the first tap can go direct.
    void probeDirectPlayback();

    // The no-extension web path uses YouTube's IFrame player. Create it during
    // startup so the first tap can start playback inside the browser's user
    // activation window instead of waiting on a resolver round-trip.
    if (directMode() === 'server') this.ensureEmbed();

    this.deckA = (document.getElementById('rem-deck-a') as HTMLAudioElement) || this.createDeck('rem-deck-a');
    this.deckB = (document.getElementById('rem-deck-b') as HTMLAudioElement) || this.createDeck('rem-deck-b');

    for (const id of ['a', 'b'] as DeckId[]) {
      const el = this.deck(id);
      el.preload = 'auto';
      el.addEventListener('playing', () => {
        if (id !== this.active) return;
        this.failedInARow = 0;
        if (isNative()) this.embedFailures = 0;
        usePlayerStore.getState().setState('playing');
      });
      el.addEventListener('waiting', () => {
        if (id !== this.active) return;
        if (usePlayerStore.getState().state === 'playing') usePlayerStore.getState().setState('loading');
      });
      el.addEventListener('loadedmetadata', () => {
        if (id !== this.active) return;
        if (Number.isFinite(el.duration)) usePlayerStore.getState().setDuration(el.duration);
      });
      el.addEventListener('ended', () => this.onEnded(id));
      el.addEventListener('error', () => this.onError(id));
      el.addEventListener('timeupdate', () => {
        if (id !== this.active || this.crossfade) return;
        usePlayerStore.getState().setProgress(el.currentTime);
        if (Number.isFinite(el.duration)) usePlayerStore.getState().setDuration(el.duration);
      });
    }

    this.bindStore();
    this.bindMediaSession();
    if (isNative()) this.bindBackground();
    this.tick();
  }

  destroy(): void {
    cancelAnimationFrame(this.raf);
    this.cleanups.forEach((fn) => fn());
    this.cleanups = [];
    this.deckA?.pause();
    this.deckB?.pause();
    this.embed?.destroy();
    this.embed = null;
    this.embedActive = false;
    this.ctx?.close().catch(() => {});
    this.initialized = false;
  }

  // ── Store wiring ─────────────────────────────────────────

  private bindStore(): void {
    const unsubscribe = usePlayerStore.subscribe((state, prev) => {
      const awaitingSimilar = this.autoplayRequest !== null;
      if (
        state.state !== prev.state ||
        state.currentTrack !== prev.currentTrack ||
        state.playRequestId !== prev.playRequestId ||
        state.seekNonce !== prev.seekNonce
      ) {
        this.autoplayRequest = null;
      } else if (awaitingSimilar && state.queue !== prev.queue && state.queueIndex + 1 < state.queue.length) {
        // The listener queued something themselves; no need to wait.
        this.autoplayRequest = null;
        this.handleEnded();
        return;
      }

      if (state.playRequestId !== prev.playRequestId && state.currentTrack) {
        void this.load(state.currentTrack);
      }

      if (state.state !== prev.state) {
        if (state.state === 'playing') this.resume();
        else if (state.state === 'paused' || state.state === 'idle') this.pause();
      }

      if (state.volume !== prev.volume || state.muted !== prev.muted) {
        this.applyVolume();
      }

      if (state.seekNonce !== prev.seekNonce) {
        this.applySeek(state.seekTarget);
        // The song had ended, so the deck is paused although the state is not.
        if (awaitingSimilar && state.state === 'playing') this.resume();
      }

      if (state.playbackRate !== prev.playbackRate) {
        if (this.embedActive) this.embed?.setPlaybackRate(state.playbackRate);
        else this.deck(this.active).playbackRate = state.playbackRate;
      }

      if (state.currentTrack?.id !== prev.currentTrack?.id) {
        this.updateMediaSession();
      }
    });
    this.cleanups.push(unsubscribe);
  }

  private bindMediaSession(): void {
    if (!('mediaSession' in navigator)) return;

    const handlers: Array<[MediaSessionAction, MediaSessionActionHandler | null]> = [
      ['play', () => usePlayerStore.getState().play()],
      ['pause', () => usePlayerStore.getState().pause()],
      ['previoustrack', () => usePlayerStore.getState().previous()],
      ['nexttrack', () => usePlayerStore.getState().next()],
      [
        'seekto',
        (details) => {
          if (typeof details.seekTime === 'number') usePlayerStore.getState().seek(details.seekTime);
        },
      ],
      [
        'seekbackward',
        (details) => {
          const s = usePlayerStore.getState();
          s.seek(Math.max(0, s.progress - (details.seekOffset || 10)));
        },
      ],
      [
        'seekforward',
        (details) => {
          const s = usePlayerStore.getState();
          s.seek(Math.min(s.duration || Infinity, s.progress + (details.seekOffset || 10)));
        },
      ],
    ];

    for (const [action, handler] of handlers) {
      try {
        navigator.mediaSession.setActionHandler(action, handler);
      } catch {
        /* unsupported action */
      }
    }
  }

  /**
   * Android: with the app minimised or the screen off nothing is drawn, so
   * animation frames stop while the music goes on.
   */
  private bindBackground(): void {
    const timer = window.setInterval(this.step, 1000);
    const onVisibility = () => {
      if (document.hidden) return;
      this.shownAt = Date.now();
      // Hiding the page pauses the YouTube player, or keeps it from starting.
      if (wantsSound() && this.embedActive && this.embed?.playerState() !== 0) this.embed?.play();
    };
    document.addEventListener('visibilitychange', onVisibility);
    this.cleanups.push(() => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    });
  }

  private updateMediaSession(): void {
    if (!('mediaSession' in navigator)) return;
    const track = usePlayerStore.getState().currentTrack;
    try {
      navigator.mediaSession.metadata = track ? createMediaMetadata(track) : null;
    } catch {
      /* noop */
    }
  }

  // ── Load / transport ─────────────────────────────────────

  private async load(track: Track, retry = false): Promise<void> {
    // Failures count per visit to a song, not across the whole session.
    if (!retry) this.retries.delete(track.id);
    this.cancelCrossfade();
    this.embedActive = false;
    this.embed?.pause();

    const el = this.deck(this.active);
    const other = this.deck(this.otherDeck(this.active));
    other.pause();
    other.removeAttribute('src');
    other.load();
    this.setLevel(this.otherDeck(this.active), 0);

    this.ensureGraph();
    void this.ctx?.resume().catch(() => {});

    const token = ++this.loadToken;
    const store = usePlayerStore.getState();

    // Automix pre-analyses the current and next track so a transition plan is
    // ready before the crossfade window opens. The next track's stream URL is
    // resolved now too, because the crossfade needs it without waiting.
    this.scheduleAnalysis(track);
    const queuedNext = store.queue[store.queueIndex + 1];
    if (queuedNext) {
      this.scheduleAnalysis(queuedNext);
      prefetchDirectUrl(queuedNext.id);
    }

    el.pause();
    el.removeAttribute('src');
    el.load();
    el.playbackRate = store.playbackRate;
    this.setLevel(this.active, this.effectiveVolume());
    usePlayerStore.getState().setState('loading');

    // The no-extension web path cannot resolve most tracks from the cloud
    // (YouTube bot-checks datacenter IPs), and waiting for that 502 burns the
    // user-activation window the IFrame player needs to start. Start the
    // embed immediately and resolve the direct URL in the background for
    // later plays. A cached URL, the extension, native, and addon tracks all
    // stay on the direct path.
    if (!track.streamUrl && directMode() === 'server' && !cachedDirectUrl(track.id)) {
      prefetchDirectUrl(track.id);
      await this.startEmbed(track, token);
      return;
    }

    // Direct resolution is a network call. When YouTube refuses both the
    // extension and the datacenter resolver, hand playback to the IFrame
    // player, which resolves from the listener's own address.
    let src: string;
    try {
      src = await resolvePlaybackUrl(track);
    } catch (error) {
      if (token !== this.loadToken) return;
      console.warn(
        '[playback] Direct stream unavailable; using the YouTube player:',
        error instanceof Error ? error.message : error
      );
      if (isNative()) {
        recordStreamFailure(track.title, error instanceof Error ? error.message : String(error));
        // Paused by the listener meanwhile: stay paused. Play loads it afresh.
        if (!wantsSound()) return;
      }
      await this.startEmbed(track, token);
      return;
    }
    if (token !== this.loadToken) return;

    // Without the extension, googlevideo sends no CORS headers, so the
    // element must stay in no-CORS mode. The extension path can keep
    // `anonymous` because the extension exposes the response headers.
    if (isNative()) setReferrerPolicy('no-referrer');
    if (!directUsesCors()) el.removeAttribute('crossorigin');
    else el.crossOrigin = 'anonymous';
    el.src = playableSrc(src);
    el.load();

    // A pause during resolution must win over the pending autoplay.
    const current = usePlayerStore.getState();
    if (current.state !== 'playing' && current.state !== 'loading') return;

    el.play()
      .then(() => {
        if (token !== this.loadToken) return;
        usePlayerStore.getState().setState('playing');
        usePlayerStore.getState().setProgress(0);
      })
      .catch((err: unknown) => this.onPlayRejected(el, token, err));
  }

  private onPlayRejected(el: HTMLAudioElement, token: number, err: unknown): void {
    if (token !== this.loadToken) return;
    const name = err instanceof DOMException ? err.name : '';
    // A stream that cannot load also fires `error`, and onError recovers from
    // it. Pausing here as well would stop that recovery.
    if (name === 'NotSupportedError') return;
    if (name === 'AbortError') {
      // A pause interrupted the start. If play was pressed again since, that
      // newer request decides.
      if (el.paused) usePlayerStore.getState().setState('paused');
      return;
    }
    console.warn('Playback was blocked or failed:', err);
    const { currentTrack, setState } = usePlayerStore.getState();
    if (isNative() && currentTrack) {
      const text = err instanceof Error ? err.message : String(err);
      recordStreamFailure(currentTrack.title, `The player refused to start: ${text} (${streamHost(el.currentSrc || el.src)})`);
      nativeNotice(couldNotPlay(currentTrack));
    }
    setState('paused');
  }

  // ── Embed fallback ───────────────────────────────────────

  private async startEmbed(track: Track, token: number): Promise<void> {
    this.cancelCrossfade();
    this.embedActive = true;
    this.embedFailed = false;
    this.lastEmbedReport = 0;

    for (const id of ['a', 'b'] as DeckId[]) {
      const el = this.deck(id);
      el.pause();
      el.removeAttribute('src');
      el.load();
      this.setLevel(id, 0);
    }

    const store = usePlayerStore.getState();
    store.setState('loading');
    store.setProgress(0);
    if (token !== this.loadToken) return;

    if (isNative()) setReferrerPolicy('strict-origin-when-cross-origin');

    try {
      this.embedStartedAt = Date.now();
      const embed = this.ensureEmbed();
      await embed.load(track.id, this.effectiveVolume(), store.playbackRate);
      if (token !== this.loadToken) {
        embed.pause();
        return;
      }

      const current = usePlayerStore.getState();
      if (current.state !== 'playing' && current.state !== 'loading') {
        embed.pause();
        return;
      }

      // Time the stalled-player guard from the actual play request, not from
      // the API script load.
      this.embedStartedAt = Date.now();
      embed.play();
      const duration = embed.duration();
      if (duration > 0) usePlayerStore.getState().setDuration(duration);
    } catch (error) {
      if (token !== this.loadToken) return;
      console.warn('[playback] YouTube player failed:', error);
      this.embedActive = false;
      // The API script may have failed to load; rebuild the player on the
      // next attempt rather than keeping a permanently rejected instance.
      this.embed?.destroy();
      this.embed = null;
      usePlayerStore.getState().setState('paused');
      nativeNotice(couldNotPlay(track));
    }
  }

  private ensureEmbed(): YouTubeEmbed {
    if (!this.embed) {
      this.embed = new YouTubeEmbed({
        onStateChange: (state) => this.onEmbedState(state),
        onError: (code) => this.onEmbedError(code),
      });
    }
    return this.embed;
  }

  private onEmbedState(state: number): void {
    if (!this.embedActive) return;
    const store = usePlayerStore.getState();
    if (state === 1) {
      if (isNative() && !wantsSound()) {
        // It started just as the listener paused; the listener wins.
        this.embed?.pause();
        return;
      }
      this.embedFailed = false;
      this.embedFailures = 0;
      store.setState('playing');
    } else if (state === 2) {
      if (store.state === 'playing' && !(isNative() && this.absorbEmbedPause())) store.setState('paused');
    } else if (state === 3) {
      if (store.state === 'playing') store.setState('loading');
    } else if (state === 0) {
      this.handleEnded();
    }
  }

  /**
   * Android: true for a pause that nobody asked for. Reporting it would tell
   * the native side to let the page be hidden, and stop the music for good.
   */
  private absorbEmbedPause(): boolean {
    const duration = this.embed?.duration() ?? 0;
    const remaining = duration - (this.embed?.currentTime() ?? 0);
    // The player may report a pause right before the end.
    if (duration > 0 && remaining < 2) return true;
    // Hiding the page pauses a video. Losing the sound to a call or another
    // app does too, but then the page is still kept visible.
    if (!document.hidden && Date.now() - this.shownAt > 1000) return false;
    this.embedStartedAt = Date.now();
    usePlayerStore.getState().setState('loading');
    if (!document.hidden) this.embed?.play();
    return true;
  }

  private onEmbedError(code: number): void {
    if (!this.embedActive) return;
    console.warn(`[playback] YouTube player error ${code}`);
    this.embedFailed = true;
    if (isNative()) {
      this.onNativeEmbedError(code);
      return;
    }
    this.embedFailures += 1;
    const store = usePlayerStore.getState();
    const title = store.currentTrack?.title ?? 'This song';
    const extension = { label: 'Get the extension', to: '/extension' };
    if (this.embedFailures >= 2) {
      useUIStore
        .getState()
        .showNotice(`${title} can't play in the browser player either. The Rem extension plays it from your own connection.`, extension);
      store.setState('paused');
      return;
    }
    // 100/101/150 mean the video is missing or not embeddable; move on, and
    // say why, so a skipped song never looks like a silent hang.
    if (code === 101 || code === 150) {
      useUIStore
        .getState()
        .showNotice(`${title} is blocked from embedded players by its label, so Rem skipped it. The Rem extension can play it.`, extension);
      store.next(true);
      return;
    }
    if (code === 100) {
      useUIStore.getState().showNotice(`${title} isn't available on YouTube any more, so Rem skipped it.`);
      store.next(true);
      return;
    }
    store.setState('paused');
  }

  /** Android: the song has no stream either, so this is where it ends. */
  private onNativeEmbedError(code: number): void {
    const store = usePlayerStore.getState();
    const track = store.currentTrack;
    // Paused by the listener: stay paused. The next play loads it afresh.
    if (!track || !wantsSound()) return;
    this.embedFailures += 1;

    const why =
      code === 100
        ? `${track.title} isn't available on YouTube any more`
        : code === 101 || code === 150
          ? `${track.title} can't play in Rem because its label blocks it`
          : null;
    if (why && canSkip() && this.embedFailures < 2) {
      nativeNotice(`${why}, so Rem skipped it.`);
      store.next(true);
      return;
    }
    nativeNotice(why ? `${why}.` : `${track.title} couldn't play. YouTube's player gave error ${code}.`);
    store.setState('paused');
  }

  private resume(): void {
    const track = usePlayerStore.getState().currentTrack;
    if (!track) return;
    if (this.embedActive && !this.embedFailed) {
      this.embed?.play();
      return;
    }
    this.ensureGraph();
    void this.ctx?.resume().catch(() => {});

    const el = this.deck(this.active);
    if (!el.src || el.error) {
      void this.load(track);
      return;
    }
    if (el.paused) {
      const token = this.loadToken;
      el.play().catch((err: unknown) => this.onPlayRejected(el, token, err));
    }
  }

  private pause(): void {
    this.deck(this.active).pause();
    if (this.embedActive) this.embed?.pause();
    if (this.crossfade) {
      this.cancelCrossfade();
    }
  }

  private applySeek(target: number): void {
    this.cancelCrossfade();
    if (!Number.isFinite(target)) return;
    if (this.embedActive) {
      this.embed?.seek(target);
      usePlayerStore.getState().setProgress(target);
      return;
    }
    const el = this.deck(this.active);
    try {
      el.currentTime = target;
    } catch {
      /* metadata not ready */
    }
    usePlayerStore.getState().setProgress(target);
  }

  private applyVolume(): void {
    const level = this.effectiveVolume();
    if (this.embedActive) {
      this.embed?.setVolume(level);
      return;
    }
    if (this.crossfade) return;
    this.setLevel(this.active, level);
  }

  private effectiveVolume(): number {
    const { volume, muted } = usePlayerStore.getState();
    return muted ? 0 : volume;
  }

  // ── Crossfade ────────────────────────────────────────────

  /** Fire-and-forget audio analysis used by Automix to plan transitions. */
  private scheduleAnalysis(track: Track): void {
    if (!useAutomixStore.getState().enabled) return;
    // Analysis fetches the googlevideo URL cross-origin and needs the
    // extension's CORS headers; without them it silently falls back to the
    // default plan, so skip the doomed request.
    if (directMode() === 'server') return;
    if (this.analyses.has(track.id) || this.analysisInFlight.has(track.id)) return;
    const pending = resolvePlaybackUrl(track)
      .then((url) => analyzeAudioUrl(url))
      .then((analysis) => {
        this.analyses.set(track.id, analysis);
      })
      .catch(() => {
        /* analysis is best-effort; planning falls back to defaults */
      })
      .finally(() => {
        this.analysisInFlight.delete(track.id);
      });
    this.analysisInFlight.set(track.id, pending);
  }

  private maybeStartCrossfade(): void {
    if (this.crossfade || this.embedActive) return;
    const settings = useSettingsStore.getState();

    const state = usePlayerStore.getState();
    if (state.state !== 'playing' || !state.queue.length) return;
    if (state.repeat === 'one') return;

    let nextIndex = state.queueIndex + 1;
    if (nextIndex >= state.queue.length) {
      if (state.repeat === 'all' && state.queue.length > 1) nextIndex = 0;
      else return;
    }
    if (nextIndex === state.queueIndex) return;

    const nextTrack = state.queue[nextIndex];

    // Automix plans each transition from the analysed audio; without it the
    // fixed crossfade slider decides the overlap.
    let sec = settings.crossfadeSec;
    if (useAutomixStore.getState().enabled) {
      const plan = planAutomixTransition(
        state.currentTrack ? this.analyses.get(state.currentTrack.id) : undefined,
        this.analyses.get(nextTrack.id),
        useAutomixStore.getState().transitionSec
      );
      if (plan.type === 'cut') return;
      sec = Math.max(1, plan.durationSec);
    }
    if (sec <= 0) return;

    const el = this.deck(this.active);
    if (!Number.isFinite(el.duration) || el.duration <= 0) return;
    const remaining = el.duration - el.currentTime;
    if (remaining > sec) return;

    const from = this.active;
    const to = this.otherDeck(from);
    const idle = this.deck(to);

    this.ensureGraph();
    idle.pause();
    const nextSrc = cachedDirectUrl(nextTrack.id);
    if (!nextSrc) {
      // The direct URL is still resolving; keep playing and try again on the
      // next tick, or let onEnded load the track normally.
      prefetchDirectUrl(nextTrack.id);
      return;
    }
    if (!directUsesCors()) idle.removeAttribute('crossorigin');
    else idle.crossOrigin = 'anonymous';
    idle.src = playableSrc(nextSrc);
    idle.load();
    idle.playbackRate = state.playbackRate;
    this.setLevel(to, 0);

    const durationMs = Math.max(CROSSFADE_MIN_MS, sec * 1000);
    this.crossfade = {
      from,
      to,
      startedAt: performance.now(),
      durationMs,
      nextIndex,
      nextTrack,
    };

    idle.play().catch(() => {
      this.crossfade = null;
      this.setLevel(to, 0);
    });
  }

  private stepCrossfade(now: number): void {
    if (!this.crossfade) return;
    const { from, to, startedAt, durationMs } = this.crossfade;
    const progress = Math.min(1, (now - startedAt) / durationMs);
    const level = this.effectiveVolume();
    const out = Math.cos((progress * Math.PI) / 2);
    const inLevel = Math.sin((progress * Math.PI) / 2);

    this.setLevel(from, level * out);
    this.setLevel(to, level * inLevel);

    if (progress >= 1) this.finishCrossfade();
  }

  private finishCrossfade(): void {
    const cf = this.crossfade;
    if (!cf) return;
    this.crossfade = null;

    const oldDeck = this.deck(cf.from);
    oldDeck.pause();
    oldDeck.removeAttribute('src');
    oldDeck.load();
    this.setLevel(cf.from, 0);

    this.active = cf.to;
    this.setLevel(cf.to, this.effectiveVolume());
    usePlayerStore.getState().advanceFromCrossfade(cf.nextIndex, cf.nextTrack);
  }

  private cancelCrossfade(): void {
    const cf = this.crossfade;
    if (!cf) return;
    this.crossfade = null;
    const to = this.deck(cf.to);
    to.pause();
    to.removeAttribute('src');
    to.load();
    this.setLevel(cf.to, 0);
    this.setLevel(cf.from, this.effectiveVolume());
  }

  // ── Endings and errors ───────────────────────────────────

  private onEnded(id: DeckId): void {
    if (id !== this.active) return;
    if (this.crossfade) {
      this.finishCrossfade();
      return;
    }
    this.handleEnded();
  }

  private handleEnded(): void {
    const state = usePlayerStore.getState();
    if (state.repeat === 'one') {
      if (this.embedActive) {
        this.embed?.seek(0);
        this.embed?.play();
      } else {
        const el = this.deck(this.active);
        el.currentTime = 0;
        el.play().catch(() => {});
      }
      return;
    }

    const nextIndex = state.queueIndex + 1;
    if (nextIndex < state.queue.length || (state.repeat === 'all' && state.queue.length > 1)) {
      state.next(true);
      return;
    }

    if (useSettingsStore.getState().autoplaySimilar) {
      if (!this.autoplayRequest) void this.extendWithSimilar();
      return;
    }

    state.setState('paused');
    state.setProgress(0);
  }

  private async extendWithSimilar(): Promise<void> {
    const track = usePlayerStore.getState().currentTrack;
    if (!track) return;

    const request = Symbol(track.id);
    this.autoplayRequest = request;
    const suggestions = await fetchSuggestions(track.id).catch((): Track[] => []);
    if (this.autoplayRequest !== request) return;
    this.autoplayRequest = null;

    const existing = new Set(usePlayerStore.getState().queue.map((t) => t.id));
    const additions = suggestions.filter((t) => !existing.has(t.id)).slice(0, 10);
    if (!additions.length) {
      usePlayerStore.setState({ state: 'paused' });
      return;
    }
    usePlayerStore.setState((s) => ({
      queue: [...s.queue, ...additions],
      originalQueue: s.originalQueue && [...s.originalQueue, ...additions],
    }));
    this.handleEnded();
  }

  private onError(id: DeckId): void {
    if (id !== this.active) {
      this.cancelCrossfade();
      return;
    }
    const state = usePlayerStore.getState();
    const track = state.currentTrack;
    if (!track) return;
    if (state.state !== 'playing' && state.state !== 'loading') {
      // Paused by the listener: stay paused. The next play loads it afresh.
      invalidateDirectUrl(track.id);
      return;
    }

    const attempts = this.retries.get(track.id) || 0;
    const mediaError = this.deck(id).error;
    const reason = `The stream failed to load (code ${mediaError?.code ?? '?'}${mediaError?.message ? `: ${mediaError.message}` : ''}, ${streamHost(this.deck(id).currentSrc)})`;
    if (isNative()) recordStreamFailure(track.title, reason);
    invalidateDirectUrl(track.id);
    if (attempts >= 2) {
      this.retries.delete(track.id);
      state.setState('paused');
      nativeNotice(couldNotPlay(track));
      return;
    }
    this.retries.set(track.id, attempts + 1);
    if (attempts === 0) {
      // The URL may have expired or been minted for another address: resolve
      // again and retry the same track once.
      void this.load(track, true);
      return;
    }
    if (isNative() && !track.streamUrl) {
      // Two different URLs failed. YouTube's own player gets its audio another
      // way, so let it play the song instead of skipping it.
      this.retries.delete(track.id);
      void this.startEmbed(track, ++this.loadToken);
      return;
    }
    this.failedInARow += 1;
    if (this.failedInARow >= 3) {
      // Several songs in a row would not load: stop rather than race
      // through the whole queue.
      this.failedInARow = 0;
      this.retries.delete(track.id);
      state.setState('paused');
      useUIStore.getState().showNotice("Rem couldn't load the last few songs, so it stopped. Check your connection and try again.");
      return;
    }
    nativeNotice(canSkip() ? `${track.title} couldn't play, so Rem skipped it.` : couldNotPlay(track));
    state.next(true);
  }

  // ── Animation loop ───────────────────────────────────────

  private tick = (): void => {
    this.raf = requestAnimationFrame(this.tick);
    this.step();
  };

  private step = (): void => {
    const now = performance.now();
    this.stepCrossfade(now);

    const state = usePlayerStore.getState();
    const el = this.deck(this.active);

    if (state.sleepTimerEndsAt && Date.now() >= state.sleepTimerEndsAt) {
      state.setSleepTimer(null);
      state.pause();
    }

    if (this.embedActive) {
      if (now - this.lastEmbedReport > 250) {
        this.lastEmbedReport = now;
        const duration = this.embed?.duration() ?? 0;
        if (duration > 0) state.setDuration(duration);
        if (state.state === 'playing') {
          const time = this.embed?.currentTime() ?? 0;
          if (time > 0) state.setProgress(time);
        }
        const playerState = this.embed?.playerState();
        if (
          state.state === 'loading' &&
          !(isNative() && this.autoplayRequest) &&
          Date.now() - this.embedStartedAt > 15_000 &&
          playerState !== 1 &&
          playerState !== 3
        ) {
          // The embed never started; usually the video is not embeddable or
          // autoplay was blocked. Stop spinning and let the user press play.
          // On Android a paused player was held back by the hidden page, and
          // can go on from there.
          const heldBack = isNative() && playerState === 2;
          this.embedFailed = !heldBack;
          state.setState('paused');
          if (!heldBack && state.currentTrack) nativeNotice(couldNotPlay(state.currentTrack));
        }
      }
    } else if (!this.crossfade && state.state === 'playing') {
      if (Number.isFinite(el.duration)) state.setDuration(el.duration);
      if (!el.paused) state.setProgress(el.currentTime);
      this.maybeStartCrossfade();
    }

    if ('mediaSession' in navigator && state.state === 'playing' && now - this.lastPositionReport > 1000) {
      this.lastPositionReport = now;
      const duration = this.embedActive
        ? this.embed?.duration() ?? 0
        : Number.isFinite(el.duration) && el.duration > 0
          ? el.duration
          : state.duration;
      const position = this.embedActive ? this.embed?.currentTime() ?? 0 : el.currentTime;
      const rate = this.embedActive ? state.playbackRate : el.playbackRate || 1;
      if (duration > 0) {
        try {
          navigator.mediaSession.setPositionState({
            duration,
            playbackRate: rate,
            position: Math.min(position, duration),
          });
        } catch {
          /* noop */
        }
      }
    }
  };

  // ── Helpers ──────────────────────────────────────────────

  private deck(id: DeckId): HTMLAudioElement {
    const el = id === 'a' ? this.deckA : this.deckB;
    if (!el) throw new Error('Playback deck missing');
    return el;
  }

  private otherDeck(id: DeckId): DeckId {
    return id === 'a' ? 'b' : 'a';
  }

  private createDeck(id: string): HTMLAudioElement {
    const el = document.createElement('audio');
    el.id = id;
    el.preload = 'auto';
    document.body.appendChild(el);
    return el;
  }

  private ensureGraph(): void {
    if (this.ctx || !directUsesCors()) return;
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;

    try {
      this.ctx = new Ctx();
      for (const id of ['a', 'b'] as DeckId[]) {
        const el = this.deck(id);
        const source = this.ctx.createMediaElementSource(el);
        const gain = this.ctx.createGain();
        gain.gain.value = 0;
        source.connect(gain);
        gain.connect(this.ctx.destination);
        this.gains[id] = gain;
        el.volume = 1;
      }
    } catch (err) {
      console.warn('Web Audio graph unavailable, using element volume:', err);
      this.ctx = null;
    }
  }

  private setLevel(id: DeckId, value: number): void {
    const clamped = Math.max(0, Math.min(1, value));
    const gain = this.gains[id];
    if (gain) gain.gain.value = clamped;
    else this.deck(id).volume = clamped;
  }
}

let singleton: PlaybackEngine | null = null;

export function getPlaybackEngine(): PlaybackEngine {
  if (!singleton) {
    singleton = new PlaybackEngine();
    singleton.init();
  }
  return singleton;
}

/** The listener has not paused or stopped the music. */
function wantsSound(): boolean {
  const { state } = usePlayerStore.getState();
  return state === 'playing' || state === 'loading';
}

/** Another song comes after this one. */
function canSkip(): boolean {
  const { queue, queueIndex, repeat } = usePlayerStore.getState();
  return repeat !== 'one' && (queueIndex + 1 < queue.length || (repeat === 'all' && queue.length > 1));
}

function couldNotPlay(track: Track): string {
  return `${track.title} couldn't play. Check your connection, then press play.`;
}

/**
 * The Android app has no console to look at, so say on screen that a song
 * did not play; Settings has the details. The web app keeps its quieter
 * fallbacks.
 */
function nativeNotice(text: string): void {
  if (!isNative()) return;
  useUIStore.getState().showNotice(text);
}

/** Where a stream URL points, for on-screen diagnostics (no query string). */
function streamHost(url: string): string {
  try {
    const parsed = new URL(url);
    const inner = parsed.searchParams.get('u');
    if (inner) {
      const target = new URL(inner);
      return `via the app's stream route to ${target.hostname}, ${target.searchParams.get('c') ?? 'unknown client'}`;
    }
    return parsed.hostname || 'no source';
  } catch {
    return url ? 'unreadable source' : 'no source';
  }
}

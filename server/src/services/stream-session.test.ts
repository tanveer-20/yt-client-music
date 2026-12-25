// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StreamSession } from './stream-session.js';

/** Hands out numbered sessions; `fail` makes the next openings throw. */
function fakeYouTube() {
  const state = { opened: 0, fail: false };
  const create = async () => {
    await Promise.resolve();
    if (state.fail) throw new Error('offline');
    state.opened += 1;
    return { id: state.opened };
  };
  return { state, create };
}

describe('StreamSession', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('opens one session for concurrent first requests and keeps it', async () => {
    const { state, create } = fakeYouTube();
    const holder = new StreamSession(create);
    const [a, b] = await Promise.all([holder.get(), holder.get()]);
    expect(a).toBe(b);
    expect(await holder.get()).toBe(a);
    expect(state.opened).toBe(1);
  });

  it('opens one replacement when many requests are refused at once', async () => {
    const { state, create } = fakeYouTube();
    const holder = new StreamSession(create);
    const bad = await holder.get();
    const next = await Promise.all(Array.from({ length: 10 }, () => holder.replace(bad)));
    expect(new Set(next).size).toBe(1);
    expect(next[0]).not.toBe(bad);
    expect(state.opened).toBe(2);
  });

  it('hands a late refusal the session that already replaced it', async () => {
    const { state, create } = fakeYouTube();
    const holder = new StreamSession(create);
    const bad = await holder.get();
    const next = await holder.replace(bad);
    expect(await holder.replace(bad)).toBe(next);
    expect(state.opened).toBe(2);
  });

  it('stops at the limit and allows more once the window has passed', async () => {
    const { state, create } = fakeYouTube();
    const holder = new StreamSession(create, 2, 1000);
    let session = await holder.get();
    session = (await holder.replace(session))!;
    session = (await holder.replace(session))!;
    expect(await holder.replace(session)).toBeNull();
    expect(await holder.get()).toBe(session);
    expect(state.opened).toBe(3);

    vi.advanceTimersByTime(1000);
    expect(await holder.replace(session)).not.toBeNull();
    expect(state.opened).toBe(4);
  });

  it('keeps the old session when a new one cannot be opened', async () => {
    const { state, create } = fakeYouTube();
    const holder = new StreamSession(create);
    const bad = await holder.get();
    state.fail = true;
    expect(await holder.replace(bad)).toBeNull();
    expect(await holder.get()).toBe(bad);
  });

  it('tries again after the first session could not be opened', async () => {
    const { state, create } = fakeYouTube();
    const holder = new StreamSession(create);
    state.fail = true;
    await expect(holder.get()).rejects.toThrow('offline');
    state.fail = false;
    expect(await holder.get()).toEqual({ id: 1 });
  });
});

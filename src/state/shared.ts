import { create } from 'zustand';

type Change<T> = (state: T) => Partial<T>;

interface Edit<T> {
  id: string;
  at: number;
  change: Change<T>;
}

/** How long a tab watches for a save from another tab that missed its edit. */
const WATCH_MS = 60_000;
const LOG_LENGTH = 200;

/**
 * A store saved in localStorage that every open tab shares. Each tab keeps its
 * own copy, so `update` reads storage again before it applies a change, and
 * other tabs' changes are picked up as they land.
 *
 * Browsers take a few milliseconds to show one tab's write to another, so two
 * tabs can still save over each other. Each save therefore lists the edits it
 * contains, and a tab whose recent edit is missing from the list makes it again.
 */
export function createShared<T extends object>(
  name: string,
  init: (update: (change: Change<T>) => void, get: () => T) => T
) {
  /** The saved text this tab last read or wrote, and the edits listed in it. */
  let seen: string | null = null;
  let log: string[] = [];
  /** This tab's own recent edits. */
  let mine: Edit<T>[] = [];

  const read = () => {
    try {
      return localStorage.getItem(name);
    } catch {
      return seen; // storage is blocked: the store lives in memory
    }
  };

  const apply = (edits: Edit<T>[]) => {
    const before = store.getState();
    for (const { id, change } of edits) {
      store.setState(change);
      log = [id, ...log].slice(0, LOG_LENGTH);
    }
    if (store.getState() === before) return;
    const text = JSON.stringify({ state: store.getState(), version: 0, log });
    try {
      localStorage.setItem(name, text);
      seen = text;
    } catch (error) {
      console.warn(`Could not save ${name}:`, error);
    }
  };

  const sync = () => {
    const text = read();
    if (text === seen) return;
    seen = text;
    let saved: { state?: Partial<T>; log?: string[] } = {};
    if (text === null) mine = []; // cleared on purpose
    else {
      try {
        saved = JSON.parse(text);
      } catch {
        return; // damaged: keep what this tab has
      }
    }
    store.setState({ ...store.getInitialState(), ...saved.state }, true);
    log = saved.log ?? [];
    mine = mine.filter((edit) => Date.now() - edit.at < WATCH_MS);
    apply(mine.filter((edit) => !log.includes(edit.id)));
  };

  const update = (change: Change<T>) => {
    sync();
    const edit = { id: Math.random().toString(36).slice(2, 10), at: Date.now(), change };
    mine.push(edit);
    apply([edit]);
  };

  const store = create<T>()((_set, get) => init(update, get));
  sync();
  window.addEventListener('storage', (event) => {
    if (event.key === name || event.key === null) sync();
  });

  return store;
}

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePlayerStore } from '@/state/player';
import { useKeyboardShortcuts } from './useKeyboardShortcuts';

const togglePlay = vi.fn();
let root: Root;

function Harness() {
  useKeyboardShortcuts();
  return (
    <>
      <button type="button">Like</button>
      <a href="/library">Library</a>
      <div role="button" tabIndex={0} onKeyDown={(event) => event.preventDefault()}>
        Row
      </div>
      <div tabIndex={-1}>Panel</div>
    </>
  );
}

function press(key: string, target: Element = document.body): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
}

const find = (selector: string) => document.querySelector(selector)!;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  usePlayerStore.setState({ togglePlay });
  const host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  act(() => root.render(<MemoryRouter><Harness /></MemoryRouter>));
});

afterEach(() => {
  act(() => root.unmount());
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

describe('Space', () => {
  it.each(['button', 'a', '[role=button]'])('is left to a focused %s', (selector) => {
    press(' ', find(selector));
    expect(togglePlay).not.toHaveBeenCalled();
  });

  it('is not swallowed on a focused button, so the browser presses it', () => {
    expect(press(' ', find('button')).defaultPrevented).toBe(false);
  });

  it.each(['body', '[tabindex="-1"]'])('plays or pauses on %s', (selector) => {
    expect(press(' ', find(selector)).defaultPrevented).toBe(true);
    expect(togglePlay).toHaveBeenCalledTimes(1);
  });

  it('plays or pauses after a click left focus on a button, until Tab is used', () => {
    const button = find('button');
    button.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    press(' ', button);
    expect(togglePlay).toHaveBeenCalledTimes(1);

    press('Tab', button);
    press(' ', button);
    expect(togglePlay).toHaveBeenCalledTimes(1);
  });
});

it('k plays or pauses even on a focused button', () => {
  press('k', find('button'));
  expect(togglePlay).toHaveBeenCalledTimes(1);
});

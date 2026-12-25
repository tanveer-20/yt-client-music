import { useEffect, useRef, useState } from 'react';

export interface SwipeHandlers {
  /** Called while a finger drags, with the distance moved so far. */
  onMove?: (dx: number, dy: number) => void;
  /** Called when the finger lifts without finishing a swipe. */
  onCancel?: () => void;
  onLeft?: () => void;
  onRight?: () => void;
  onUp?: () => void;
  onDown?: () => void;
}

interface Options {
  /** Distance in px that counts as a swipe. */
  distance?: number;
  /** Elements a gesture may not start on, such as sliders or scrolling lists. */
  ignore?: string;
  /**
   * Take the gesture from the browser so it is not read as a scroll. Without
   * this a downward drag inside a scrolling area cancels the pointer (the
   * Android WebView pans instead). `down` is only claimed while the content
   * under the finger is scrolled to the top.
   */
  claim?: { down?: boolean; sideways?: boolean };
}

/** True when something between [target] and [root] is scrolled down. */
function scrolledAbove(target: EventTarget | null, root: HTMLElement): boolean {
  let node = target instanceof Element ? target : null;
  while (node && node !== root.parentElement) {
    if (node.scrollTop > 0 && node.scrollHeight > node.clientHeight) return true;
    node = node.parentElement;
  }
  return false;
}

const FLICK = 0.45; // px per ms: a quick flick counts even when short

/**
 * Touch swipes on one element. Mouse and pen are left alone, so clicks and
 * text selection work as before. A click right after a swipe is swallowed,
 * so a swipe on a button does not also press it.
 */
export function useSwipe<T extends HTMLElement>(handlers: SwipeHandlers, { distance = 70, ignore, claim }: Options = {}) {
  // A callback ref, so gestures attach whenever the element appears.
  const [el, setEl] = useState<T | null>(null);
  const latest = useRef(handlers);
  latest.current = handlers;

  useEffect(() => {
    if (!el) return;
    let start: { x: number; y: number; t: number; id: number } | null = null;
    let swiped = false;
    let claimed: boolean | null = null;

    const down = (event: PointerEvent) => {
      if (event.pointerType !== 'touch' || start) return;
      const target = event.target as Element | null;
      if (ignore && target?.closest(ignore)) return;
      // Leave the screen edges to the browser's own back gesture.
      if (event.clientX < 24 || event.clientX > window.innerWidth - 24) return;
      start = { x: event.clientX, y: event.clientY, t: event.timeStamp, id: event.pointerId };
      swiped = false;
      claimed = null;
    };

    const move = (event: PointerEvent) => {
      if (!start || event.pointerId !== start.id) return;
      latest.current.onMove?.(event.clientX - start.x, event.clientY - start.y);
    };

    const up = (event: PointerEvent) => {
      if (!start || event.pointerId !== start.id) return;
      const dx = event.clientX - start.x;
      const dy = event.clientY - start.y;
      const speed = Math.hypot(dx, dy) / Math.max(event.timeStamp - start.t, 1);
      start = null;
      const far = (d: number) => Math.abs(d) > distance || (Math.abs(d) > 24 && speed > FLICK);
      const h = latest.current;
      if (Math.abs(dx) > Math.abs(dy) * 1.3 && far(dx)) {
        swiped = true;
        (dx < 0 ? h.onLeft : h.onRight)?.();
      } else if (Math.abs(dy) > Math.abs(dx) * 1.3 && far(dy)) {
        swiped = true;
        (dy < 0 ? h.onUp : h.onDown)?.();
      } else {
        h.onCancel?.();
      }
      if (!swiped) return;
      // A swipe that ends over a button should not press it too.
      const swallow = (click: Event) => {
        click.stopPropagation();
        click.preventDefault();
      };
      el.addEventListener('click', swallow, { capture: true, once: true });
      window.setTimeout(() => el.removeEventListener('click', swallow, { capture: true }), 400);
    };

    const cancel = () => {
      if (!start) return;
      start = null;
      latest.current.onCancel?.();
    };

    // Touch events are the only ones that can stop the browser's own pan;
    // the first move decides for the whole gesture.
    const touchMove = (event: TouchEvent) => {
      if (!claim || !start) return;
      if (claimed === true) {
        if (event.cancelable) event.preventDefault();
        return;
      }
      if (claimed === false) return;
      const touch = event.touches[0];
      if (!touch) return;
      const dx = touch.clientX - start.x;
      const dy = touch.clientY - start.y;
      if (Math.hypot(dx, dy) < 3) return;
      claimed =
        Math.abs(dx) > Math.abs(dy)
          ? Boolean(claim.sideways)
          : dy > 0 && Boolean(claim.down) && !scrolledAbove(event.target, el);
      if (claimed && event.cancelable) event.preventDefault();
    };

    if (claim) el.addEventListener('touchmove', touchMove, { passive: false });
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', cancel);
    return () => {
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', cancel);
      if (claim) el.removeEventListener('touchmove', touchMove);
    };
  }, [el, distance, ignore, claim?.down, claim?.sideways]);

  return [setEl, el] as const;
}

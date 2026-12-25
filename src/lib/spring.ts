/**
 * Velocity-aware spring motion for gestures.
 *
 * The spring is simulated once into keyframes and played with the Web
 * Animations API, so it runs on the compositor (transform/translate only) at
 * the display's own rate, 120 Hz included, without JS work per frame.
 */

/**
 * Apple's spring model: a perceptual duration and a bounce (0 = no
 * overshoot). SwiftUI's presets are smooth (0.5 s, 0), snappy (0.5 s, 0.15)
 * and bouncy (0.5 s, 0.3); tokens.css holds the same curves for CSS.
 */
export interface SpringOptions {
  duration?: number;
  bounce?: number;
}

export const SPRINGS = {
  smooth: { duration: 0.5, bounce: 0 },
  snappy: { duration: 0.5, bounce: 0.15 },
  bouncy: { duration: 0.5, bounce: 0.3 },
  quick: { duration: 0.3, bounce: 0 },
} satisfies Record<string, SpringOptions>;

const running = new WeakMap<Element, Animation>();

/** Positions over time for a spring from [from] to [to] starting at [velocity] (px/s). */
function simulate(from: number, to: number, velocity: number, opts: SpringOptions): number[] {
  const { duration = 0.5, bounce = 0 } = opts;
  const stiffness = (2 * Math.PI / duration) ** 2;
  const damping = (4 * Math.PI * (1 - bounce)) / duration;
  const dt = 1 / 120;
  const steps = 8; // integrate finely, sample at 120 Hz
  const points: number[] = [from];
  let x = from;
  let v = velocity;
  for (let i = 0; i < 240; i++) {
    for (let j = 0; j < steps; j++) {
      const force = -stiffness * (x - to) - damping * v;
      v += force * (dt / steps);
      x += v * (dt / steps);
    }
    points.push(x);
    if (Math.abs(x - to) < 0.4 && Math.abs(v) < 12) break;
  }
  points[points.length - 1] = to;
  return points;
}

/** Stop any spring on [el] so a new drag takes over. */
export function stopSpring(el: Element): void {
  running.get(el)?.cancel();
  running.delete(el);
}

/**
 * Spring [el] along one axis. [format] turns a position into the CSS value of
 * [property] (transform or translate). Resolves when the motion settles or is
 * interrupted.
 */
export function springTo(
  el: HTMLElement,
  property: 'transform' | 'translate',
  format: (value: number) => string,
  from: number,
  to: number,
  velocity = 0,
  opts: SpringOptions = {}
): Promise<void> {
  stopSpring(el);
  const points = simulate(from, to, velocity, opts);
  const frames = points.map((p) => ({ [property]: format(p) }) as Keyframe);
  // Hold the end state inline, so nothing jumps when the animation finishes.
  el.style.setProperty(property, to === 0 ? '' : format(to));
  el.style.transition = 'none';
  if (typeof el.animate !== 'function' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    el.style.transition = '';
    return Promise.resolve();
  }
  const animation = el.animate(frames, {
    duration: (points.length - 1) * (1000 / 120),
    easing: 'linear',
  });
  running.set(el, animation);
  return animation.finished
    .catch(() => undefined)
    .then(() => {
      if (running.get(el) === animation) {
        running.delete(el);
        el.style.transition = '';
      }
    });
}

/** Tracks finger velocity (px/s) from the last few move events. */
export class VelocityTracker {
  private samples: Array<{ x: number; y: number; t: number }> = [];

  reset(): void {
    this.samples = [];
  }

  add(x: number, y: number): void {
    const t = performance.now();
    this.samples.push({ x, y, t });
    while (this.samples.length > 2 && t - this.samples[0].t > 80) this.samples.shift();
  }

  velocity(): { x: number; y: number } {
    const s = this.samples;
    if (s.length < 2) return { x: 0, y: 0 };
    const a = s[0];
    const b = s[s.length - 1];
    const dt = Math.max(b.t - a.t, 1) / 1000;
    return { x: (b.x - a.x) / dt, y: (b.y - a.y) / dt };
  }
}

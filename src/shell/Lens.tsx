import { useId, useLayoutEffect, useRef, useState } from 'react';

/** How far in from the edge the glass curves, and how far it bends, as a share of its thickness. */
const BEZEL = 0.42;
const DEPTH = 0.62;
/** A tall panel is as thick as the tab bar, not as thick as it is tall. */
const THICKEST = 64;

/**
 * What the glass does to the tones behind it, so its labels always read:
 * dark glass holds highlights back, light glass lifts shadows.
 */
const TONES = {
  dark: '0 0.25 0.42 0.53 0.6',
  light: '0.36 0.52 0.68 0.85 1',
};

/**
 * Only Chromium runs an SVG filter on what is behind an element. Safari and
 * Firefox claim support, so the engine has to be asked for by name.
 */
const canBend = /Chrom(e|ium)\//.test(navigator.userAgent);

const maps = new Map<string, string>();

/**
 * A displacement map for a capsule or a rounded panel: near the edge, each
 * point shows what lies further in, more so the closer it is. Red moves
 * sideways, green up and down.
 */
function lensMap(width: number, height: number): string {
  const size = `${width}x${height}`;
  const known = maps.get(size);
  if (known) return known;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) return '';
  const image = context.createImageData(width, height);
  const thickness = Math.min(height, THICKEST);
  const radius = thickness / 2;
  const bezel = thickness * BEZEL;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const dx = x + 0.5 - Math.min(Math.max(x + 0.5, radius), width - radius);
      const dy = y + 0.5 - Math.min(Math.max(y + 0.5, radius), height - radius);
      const fromCentre = Math.hypot(dx, dy) || 1;
      const inBezel = Math.min(1, Math.max(0, 1 - (radius - fromCentre) / bezel));
      const bend = 1 - Math.sqrt(1 - inBezel * inBezel);
      const at = (y * width + x) * 4;
      image.data[at] = 128 - (dx / fromCentre) * bend * 127;
      image.data[at + 1] = 128 - (dy / fromCentre) * bend * 127;
      image.data[at + 2] = 128;
      image.data[at + 3] = 255;
    }
  }
  context.putImageData(image, 0, 0);
  const map = canvas.toDataURL();
  maps.set(size, map);
  return map;
}

/**
 * Put inside a `.glass` control to make it clear glass that bends what is
 * behind its edges. Without it, or where the browser can't, `.glass` stays
 * frosted.
 */
export function Lens() {
  const id = `lens-${useId().replace(/[^\w-]/g, '')}`;
  const ref = useRef<HTMLSpanElement>(null);
  const [lens, setLens] = useState<{ width: number; height: number; map: string } | null>(null);

  useLayoutEffect(() => {
    const glass = ref.current?.parentElement;
    if (!glass || !canBend || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      const width = glass.offsetWidth;
      const height = glass.offsetHeight;
      if (!width || !height) return;
      setLens((last) =>
        last?.width === width && last.height === height ? last : { width, height, map: lensMap(width, height) }
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(glass);
    return () => observer.disconnect();
  }, []);

  const ready = Boolean(lens?.map);
  useLayoutEffect(() => {
    const glass = ref.current?.parentElement;
    if (!glass || !ready) return;
    for (const theme of Object.keys(TONES)) glass.style.setProperty(`--lens-${theme}`, `url(#${id}-${theme})`);
    glass.dataset.lens = 'true';
  }, [ready, id]);

  return (
    <span ref={ref} className="glass-rim" aria-hidden="true">
      {lens?.map && (
        <svg width="0" height="0">
          {Object.entries(TONES).map(([theme, tone]) => (
            <filter
              key={theme}
              id={`${id}-${theme}`}
              x="0"
              y="0"
              width={lens.width}
              height={lens.height}
              filterUnits="userSpaceOnUse"
              colorInterpolationFilters="sRGB"
            >
              <feImage href={lens.map} x="0" y="0" width={lens.width} height={lens.height} result="map" />
              <feDisplacementMap
                in="SourceGraphic"
                in2="map"
                scale={Math.min(lens.height, THICKEST) * DEPTH * 2}
                xChannelSelector="R"
                yChannelSelector="G"
              />
              <feComponentTransfer>
                <feFuncR type="table" tableValues={tone} />
                <feFuncG type="table" tableValues={tone} />
                <feFuncB type="table" tableValues={tone} />
              </feComponentTransfer>
            </filter>
          ))}
        </svg>
      )}
    </span>
  );
}

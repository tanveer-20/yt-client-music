import { Capacitor } from '@capacitor/core';

export const isNative = (): boolean => Capacitor.isNativePlatform();

export const isMobileViewport = (): boolean =>
  typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches;

export const isTouch = (): boolean =>
  typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;

/**
 * Set the document's referrer policy. In the Android app the page origin is
 * https://localhost, and googlevideo refuses direct VISIONOS streams that
 * carry a web Referer (the extension strips it on the web), while the
 * YouTube IFrame player needs one.
 */
export function setReferrerPolicy(policy: 'no-referrer' | 'strict-origin-when-cross-origin'): void {
  if (typeof document === 'undefined') return;
  let meta = document.querySelector<HTMLMetaElement>('meta[name="referrer"]');
  if (!meta) {
    meta = document.createElement('meta');
    meta.name = 'referrer';
    document.head.appendChild(meta);
  }
  if (meta.content !== policy) meta.content = policy;
}

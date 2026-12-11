export type InputControlMode = 'keyboard' | 'virtual';

const TABLET_UA = /iPad|Android|Tablet|PlayBook|Silk/i;

/**
 * Detects Pad / tablet / touch-first devices so the app can default to the
 * virtual joystick driving controls. SSR / headless safe.
 */
export function detectPadOrTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;

  const nav = window.navigator;
  const maxTouchPoints = typeof nav.maxTouchPoints === 'number' ? nav.maxTouchPoints : 0;

  // iPadOS 13+ Safari reports itself as a "MacIntel" desktop but keeps multi-touch
  if (nav.platform === 'MacIntel' && maxTouchPoints > 1) return true;

  if (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches
  ) {
    return true;
  }

  return maxTouchPoints > 0 && TABLET_UA.test(nav.userAgent);
}

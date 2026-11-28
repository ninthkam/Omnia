export type WheelMode = 'auto' | 'pan' | 'zoom';
export type WheelAction = 'pan' | 'zoom';

export interface WheelLike {
  deltaX: number;
  deltaY: number;
  deltaMode: number;
  ctrlKey: boolean;
  metaKey: boolean;
  /** Legacy Chrome property; a mouse notch reports multiples of 120. */
  wheelDeltaY?: number;
}

/**
 * Decides whether a wheel event pans or zooms.
 * - Pinch on a trackpad arrives as a wheel event with ctrlKey set: always zoom.
 * - Mod+scroll (Cmd on Mac) also zooms, for trackpad users.
 * - Otherwise follow the user's preference; in "auto", trackpad-like events pan
 *   and mouse-wheel-like events zoom.
 */
export function classifyWheel(e: WheelLike, mode: WheelMode, mac: boolean): WheelAction {
  if (e.ctrlKey) return 'zoom';
  if (mac && e.metaKey) return 'zoom';
  if (mode !== 'auto') return mode;
  return looksLikeMouseWheel(e) ? 'zoom' : 'pan';
}

/**
 * Chrome cannot say which device sent a wheel event, so this is a heuristic:
 * line/page deltas are mouse wheels; a trackpad reports pixel deltas where
 * wheelDeltaY is exactly -3 x deltaY, and often has a horizontal component.
 */
export function looksLikeMouseWheel(e: WheelLike): boolean {
  if (e.deltaMode !== 0) return true;
  if (e.deltaX !== 0) return false;
  if (e.wheelDeltaY !== undefined && e.wheelDeltaY !== 0) {
    if (e.wheelDeltaY === -3 * e.deltaY) return false;
    return e.wheelDeltaY % 120 === 0;
  }
  return false;
}

/** Wheel deltas in CSS pixels, whatever unit the event used. */
export function wheelPixels(e: WheelLike, pageHeight: number): { dx: number; dy: number } {
  const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? pageHeight : 1;
  return { dx: e.deltaX * unit, dy: e.deltaY * unit };
}

/** Zoom factor for a wheel/pinch delta. Pinch deltas are small, so they are scaled up. */
export function zoomFactor(dyPixels: number, isPinch: boolean): number {
  const k = isPinch ? 0.01 : 0.002;
  const clamped = Math.max(-200, Math.min(200, dyPixels));
  return Math.exp(-clamped * k);
}

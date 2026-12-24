import type { Rect, Vec } from '../model/types';

/**
 * View state (not saved, not undoable). `x`, `y` is the map point at the
 * top-left of the canvas; `zoom` is CSS pixels per map unit.
 */
export interface Camera {
  x: number;
  y: number;
  zoom: number;
}

export interface Viewport {
  width: number;
  height: number;
}

export const MIN_ZOOM = 0.01;
export const MAX_ZOOM = 40;

export function clampZoom(z: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));
}

export function worldToScreen(cam: Camera, p: Vec): Vec {
  return { x: (p.x - cam.x) * cam.zoom, y: (p.y - cam.y) * cam.zoom };
}

export function screenToWorld(cam: Camera, p: Vec): Vec {
  return { x: p.x / cam.zoom + cam.x, y: p.y / cam.zoom + cam.y };
}

/** Pans by a distance in screen pixels (content follows the pointer). */
export function panBy(cam: Camera, dxScreen: number, dyScreen: number): Camera {
  return { ...cam, x: cam.x - dxScreen / cam.zoom, y: cam.y - dyScreen / cam.zoom };
}

/** Zooms by `factor`, keeping the map point under `screenPt` fixed. */
export function zoomAt(cam: Camera, screenPt: Vec, factor: number): Camera {
  const zoom = clampZoom(cam.zoom * factor);
  const anchor = screenToWorld(cam, screenPt);
  return { zoom, x: anchor.x - screenPt.x / zoom, y: anchor.y - screenPt.y / zoom };
}

/** The map rectangle currently visible. */
export function visibleWorldRect(cam: Camera, vp: Viewport): Rect {
  return { x: cam.x, y: cam.y, width: vp.width / cam.zoom, height: vp.height / cam.zoom };
}

/** Camera that fits `rect` in the viewport with `padding` screen pixels around it (`x` at each side, `y` above and below). */
export function fitRect(rect: Rect, vp: Viewport, padding: number | Vec = 48, maxZoom = 4): Camera {
  // In a small view the margin shrinks, so it never takes up the whole view.
  const even = (p: number) => ({ x: p, y: p });
  const pad = typeof padding === 'number' ? even(Math.min(padding, vp.width / 6, vp.height / 6)) : { x: Math.min(padding.x, vp.width / 4), y: Math.min(padding.y, vp.height / 4) };
  const w = Math.max(1, vp.width - pad.x * 2);
  const h = Math.max(1, vp.height - pad.y * 2);
  const zoom = clampZoom(Math.min(w / Math.max(rect.width, 1e-6), h / Math.max(rect.height, 1e-6), maxZoom));
  const cx = rect.x + rect.width / 2;
  const cy = rect.y + rect.height / 2;
  return { zoom, x: cx - vp.width / 2 / zoom, y: cy - vp.height / 2 / zoom };
}

/** Camera at `zoom` centred on a map point. */
export function centreOn(p: Vec, vp: Viewport, zoom: number): Camera {
  const z = clampZoom(zoom);
  return { zoom: z, x: p.x - vp.width / 2 / z, y: p.y - vp.height / 2 / z };
}

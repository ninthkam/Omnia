import type { Rect, Vec } from '../model/types';

/** The eight resize handles, named by compass direction. */
export type HandleId = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

export const HANDLE_SIZE = 8;
const HIT_TOLERANCE = 6;
/** Edge handles are hidden when that side is shorter than this on screen. */
const MIN_SIDE_FOR_EDGE_HANDLE = 28;

export const HANDLE_CURSORS: Record<HandleId, string> = {
  nw: 'nwse-resize',
  se: 'nwse-resize',
  ne: 'nesw-resize',
  sw: 'nesw-resize',
  n: 'ns-resize',
  s: 'ns-resize',
  e: 'ew-resize',
  w: 'ew-resize',
};

/** Handle centres for a rectangle in screen space (`corners`: the four corners only; `only`: just these, at any size). */
export function handlePoints(r: Rect, corners = false, only?: readonly HandleId[]): { id: HandleId; x: number; y: number }[] {
  const x0 = r.x;
  const x1 = r.x + r.width;
  const xm = r.x + r.width / 2;
  const y0 = r.y;
  const y1 = r.y + r.height;
  const ym = r.y + r.height / 2;
  const out: { id: HandleId; x: number; y: number }[] = [
    { id: 'nw', x: x0, y: y0 },
    { id: 'ne', x: x1, y: y0 },
    { id: 'se', x: x1, y: y1 },
    { id: 'sw', x: x0, y: y1 },
  ];
  if (only) {
    out.push({ id: 'n', x: xm, y: y0 }, { id: 's', x: xm, y: y1 }, { id: 'e', x: x1, y: ym }, { id: 'w', x: x0, y: ym });
    return out.filter((h) => only.includes(h.id));
  }
  if (corners) return out;
  if (r.width >= MIN_SIDE_FOR_EDGE_HANDLE) out.push({ id: 'n', x: xm, y: y0 }, { id: 's', x: xm, y: y1 });
  if (r.height >= MIN_SIDE_FOR_EDGE_HANDLE) out.push({ id: 'e', x: x1, y: ym }, { id: 'w', x: x0, y: ym });
  return out;
}

export function hitHandle(r: Rect, p: Vec, corners = false, only?: readonly HandleId[]): HandleId | null {
  const reach = HANDLE_SIZE / 2 + HIT_TOLERANCE / 2;
  for (const h of handlePoints(r, corners, only)) {
    if (Math.abs(p.x - h.x) <= reach && Math.abs(p.y - h.y) <= reach) return h.id;
  }
  return null;
}

/**
 * New rectangle after dragging a handle so the moved edges sit at `to`
 * (already snapped). Edges never pass the opposite edge: the size stops at
 * `minSize`.
 */
export function resizeRect(r: Rect, handle: HandleId, to: Vec, minSize: number): Rect {
  let x0 = r.x;
  let y0 = r.y;
  let x1 = r.x + r.width;
  let y1 = r.y + r.height;
  if (handle.includes('w')) x0 = Math.min(to.x, x1 - minSize);
  if (handle.includes('e')) x1 = Math.max(to.x, x0 + minSize);
  if (handle.includes('n')) y0 = Math.min(to.y, y1 - minSize);
  if (handle.includes('s')) y1 = Math.max(to.y, y0 + minSize);
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

/** The same for a corner, with the rectangle keeping its shape. */
export function resizeInProportion(r: Rect, handle: HandleId, to: Vec, minSize: number): Rect {
  const free = resizeRect(r, handle, to, 0);
  const k = Math.max(free.width / r.width, free.height / r.height, minSize / Math.min(r.width, r.height));
  const [width, height] = [r.width * k, r.height * k];
  return { x: handle.includes('w') ? r.x + r.width - width : r.x, y: handle.includes('n') ? r.y + r.height - height : r.y, width, height };
}

/** The point on the rectangle that a handle controls. */
export function handleAnchor(r: Rect, handle: HandleId): Vec {
  return {
    x: handle.includes('w') ? r.x : handle.includes('e') ? r.x + r.width : r.x + r.width / 2,
    y: handle.includes('n') ? r.y : handle.includes('s') ? r.y + r.height : r.y + r.height / 2,
  };
}

import type { BlockElement, LevelElement, PlatformElement, Rect, SlopeCorner, SlopeElement, TerrainElement, Vec } from './types';

/**
 * Plain helpers over terrain, the solid parts of a level (no drawing).
 * Positions are measured from the level's origin. An element that is not
 * well formed is treated like an unknown type: kept, but never touched.
 */

const nums = (e: object, ...keys: string[]) => keys.every((k) => Number.isFinite((e as Record<string, unknown>)[k]));

export function isBlock(e: LevelElement): e is BlockElement {
  const { rects } = e as BlockElement;
  return e.type === 'block' && Array.isArray(rects) && rects.length > 0 && rects.every((r) => !!r && nums(r, 'x', 'y', 'width', 'height'));
}

export function isSlope(e: LevelElement): e is SlopeElement {
  return e.type === 'slope' && nums(e, 'x', 'y', 'width', 'height') && (e as SlopeElement).solid in FLIPPED;
}

export function isPlatform(e: LevelElement): e is PlatformElement {
  return e.type === 'platform' && nums(e, 'x', 'y', 'width');
}

export function isTerrain(e: LevelElement): e is TerrainElement {
  return isBlock(e) || isSlope(e) || isPlatform(e);
}

/** Box round an element, or null if this build does not know it. A platform has no height of its own. */
export function elementBounds(e: LevelElement): Rect | null {
  if (isBlock(e)) {
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const r of e.rects) {
      x0 = Math.min(x0, r.x);
      y0 = Math.min(y0, r.y);
      x1 = Math.max(x1, r.x + r.width);
      y1 = Math.max(y1, r.y + r.height);
    }
    return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
  }
  if (isSlope(e)) return { x: e.x, y: e.y, width: e.width, height: e.height };
  if (isPlatform(e)) return { x: e.x, y: e.y, width: e.width, height: 0 };
  return null;
}

export function translateElement<T extends LevelElement>(e: T, dx: number, dy: number): T {
  if (dx === 0 && dy === 0) return e;
  if (isBlock(e)) return { ...e, rects: e.rects.map((r) => ({ ...r, x: r.x + dx, y: r.y + dy })) };
  // Everything else, known or not, is placed by its x and y.
  const at = e as T & Partial<Vec>;
  return typeof at.x === 'number' && typeof at.y === 'number' ? { ...e, x: at.x + dx, y: at.y + dy } : e;
}

/** What the resize handles can do: blocks that are one box, slopes, and the ends of platforms. */
export function isResizable(e: LevelElement): boolean {
  return (isBlock(e) && e.rects.length === 1) || isSlope(e) || isPlatform(e);
}

export function resizeElement<T extends TerrainElement>(e: T, r: Rect): T {
  if (isBlock(e)) return { ...e, rects: [{ ...e.rects[0], ...r }] };
  if (isPlatform(e)) return { ...e, x: r.x, width: r.width };
  return { ...e, x: r.x, y: r.y, width: r.width, height: r.height };
}

const FLIPPED: Record<SlopeCorner, SlopeCorner> = { se: 'nw', nw: 'se', sw: 'ne', ne: 'sw' };

/** The same sloping line with the ground on its other side: a floor becomes a ceiling. */
export function flipSlope(e: SlopeElement): SlopeElement {
  return { ...e, solid: FLIPPED[e.solid] };
}

/** The slope drawn from one point to another: ground under the line, or above it for a ceiling. */
export function slopeBetween(a: Vec, b: Vec, ceiling: boolean): Omit<SlopeElement, 'id'> {
  const risesRight = b.x > a.x === b.y < a.y;
  const floor: SlopeCorner = risesRight ? 'se' : 'sw';
  return {
    type: 'slope',
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(b.x - a.x),
    height: Math.abs(b.y - a.y),
    solid: ceiling ? FLIPPED[floor] : floor,
  };
}

/** A slope's three corners, clockwise on screen. */
export function slopePoints(e: SlopeElement): [Vec, Vec, Vec] {
  const nw = { x: e.x, y: e.y };
  const ne = { x: e.x + e.width, y: e.y };
  const se = { x: e.x + e.width, y: e.y + e.height };
  const sw = { x: e.x, y: e.y + e.height };
  if (e.solid === 'sw') return [sw, nw, se];
  if (e.solid === 'se') return [se, sw, ne];
  if (e.solid === 'nw') return [nw, ne, sw];
  return [ne, se, nw];
}

/** The middle of an element's mass, or null if it has no place this build knows. */
export function elementCentre(e: LevelElement): Vec | null {
  if (isSlope(e)) {
    const p = slopePoints(e);
    return { x: (p[0].x + p[1].x + p[2].x) / 3, y: (p[0].y + p[1].y + p[2].y) / 3 };
  }
  const b = elementBounds(e);
  if (b) return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  const at = e as Partial<Vec>;
  return typeof at.x === 'number' && typeof at.y === 'number' ? { x: at.x, y: at.y } : null;
}

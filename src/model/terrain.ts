import { polygonCentre } from '../geometry/polygon';
import type { BlockElement, LevelElement, PlatformElement, Rect, ShapeElement, TerrainElement, Vec } from './types';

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

export function isShape(e: LevelElement): e is ShapeElement {
  const { points } = e as ShapeElement;
  return e.type === 'shape' && Array.isArray(points) && points.length >= 3 && points.every((p) => !!p && nums(p, 'x', 'y'));
}

export function isPlatform(e: LevelElement): e is PlatformElement {
  return e.type === 'platform' && nums(e, 'x', 'y', 'width');
}

export function isTerrain(e: LevelElement): e is TerrainElement {
  return isBlock(e) || isShape(e) || isPlatform(e);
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
  if (isShape(e)) {
    const xs = e.points.map((p) => p.x);
    const ys = e.points.map((p) => p.y);
    const [x, y] = [Math.min(...xs), Math.min(...ys)];
    return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
  }
  if (isPlatform(e)) return { x: e.x, y: e.y, width: e.width, height: 0 };
  return null;
}

export function translateElement<T extends LevelElement>(e: T, dx: number, dy: number): T {
  if (dx === 0 && dy === 0) return e;
  if (isBlock(e)) return { ...e, rects: e.rects.map((r) => ({ ...r, x: r.x + dx, y: r.y + dy })) };
  if (isShape(e)) return { ...e, points: e.points.map((p) => ({ ...p, x: p.x + dx, y: p.y + dy })) };
  // Everything else, known or not, is placed by its x and y.
  const at = e as T & Partial<Vec>;
  return typeof at.x === 'number' && typeof at.y === 'number' ? { ...e, x: at.x + dx, y: at.y + dy } : e;
}

/** What the resize handles can do: blocks that are one box, and the ends of platforms. Shapes are changed by their points. */
export function isResizable(e: LevelElement): e is BlockElement | PlatformElement {
  return (isBlock(e) && e.rects.length === 1) || isPlatform(e);
}

export function resizeElement(e: BlockElement | PlatformElement, r: Rect): TerrainElement {
  if (isBlock(e)) return { ...e, rects: [{ ...e.rects[0], ...r }] };
  return { ...e, x: r.x, width: r.width };
}

/** Half a turn about the middle of its box. A slope keeps its line, with the ground on the other side. */
export function flipShape(e: ShapeElement): ShapeElement {
  const b = elementBounds(e)!;
  return { ...e, points: e.points.map((p) => ({ ...p, x: 2 * b.x + b.width - p.x, y: 2 * b.y + b.height - p.y })) };
}

/** The slope drawn from one point to another: ground under the line, or above it for a ceiling. */
export function slopeBetween(a: Vec, b: Vec, ceiling: boolean): Omit<ShapeElement, 'id'> {
  const [high, low] = a.y < b.y ? [a, b] : [b, a];
  // The third corner is straight below the high end, or straight above the low one.
  const corner = ceiling ? { x: low.x, y: high.y } : { x: high.x, y: low.y };
  return { type: 'shape', points: [{ ...a }, { ...b }, corner] };
}

/** A shape with some of its points moved. */
export function movePoints(e: ShapeElement, at: ReadonlySet<number>, dx: number, dy: number): ShapeElement {
  return { ...e, points: e.points.map((p, i) => (at.has(i) ? { ...p, x: p.x + dx, y: p.y + dy } : p)) };
}

/** A shape with a new point on the edge that starts at point `edge`; the new one becomes number `edge + 1`. */
export function insertPoint(e: ShapeElement, edge: number, p: Vec): ShapeElement {
  return { ...e, points: [...e.points.slice(0, edge + 1), { x: p.x, y: p.y }, ...e.points.slice(edge + 1)] };
}

export function removePoints(e: ShapeElement, at: ReadonlySet<number>): ShapeElement {
  return { ...e, points: e.points.filter((_, i) => !at.has(i)) };
}

/** The middle of an element's mass, or null if it has no place this build knows. */
export function elementCentre(e: LevelElement): Vec | null {
  if (isShape(e)) return polygonCentre(e.points);
  const b = elementBounds(e);
  if (b) return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  const at = e as Partial<Vec>;
  return typeof at.x === 'number' && typeof at.y === 'number' ? { x: at.x, y: at.y } : null;
}

import type { Vec } from '../model/types';
import { EPS } from './rectRegion';

/** Plain helpers for shapes given as a ring of points (the last joins the first). */

/** Twice the area, positive when the points run clockwise on screen (y down). */
export function twiceArea(points: readonly Vec[]): number {
  let sum = 0;
  points.forEach((a, i) => {
    const b = points[(i + 1) % points.length]!;
    sum += a.x * b.y - b.x * a.y;
  });
  return sum;
}

export function polygonArea(points: readonly Vec[]): number {
  return Math.abs(twiceArea(points)) / 2;
}

/** The balance point. */
export function polygonCentre(points: readonly Vec[]): Vec {
  const area = twiceArea(points);
  if (Math.abs(area) < EPS) return points[0]!;
  // Measured from the first point, so far-away shapes lose no precision.
  const o = points[0]!;
  let x = 0;
  let y = 0;
  points.forEach((a, i) => {
    const b = points[(i + 1) % points.length]!;
    const cross = (a.x - o.x) * (b.y - o.y) - (b.x - o.x) * (a.y - o.y);
    x += (a.x + b.x - 2 * o.x) * cross;
    y += (a.y + b.y - 2 * o.y) * cross;
  });
  return { x: o.x + x / (3 * area), y: o.y + y / (3 * area) };
}

export function polygonContains(points: readonly Vec[], p: Vec): boolean {
  let inside = false;
  points.forEach((a, i) => {
    const b = points[(i + 1) % points.length]!;
    if (a.y > p.y !== b.y > p.y && p.x < a.x + ((p.y - a.y) * (b.x - a.x)) / (b.y - a.y)) inside = !inside;
  });
  return inside;
}

/** Whether a point is in an area given as its outside ring and holes. */
export function areaContains(rings: readonly (readonly Vec[])[], p: Vec): boolean {
  return rings.length > 0 && polygonContains(rings[0]!, p) && !rings.slice(1).some((h) => polygonContains(h, p));
}

/** Whether one ring is a proper shape. */
export function isSimplePolygon(points: readonly Vec[]): boolean {
  return isProperArea([points]);
}

/**
 * Whether an outside ring and its holes are a proper shape: some area, no
 * edge that crosses, touches or folds back on another, and holes inside.
 */
export function isProperArea(rings: readonly (readonly Vec[])[]): boolean {
  const edges: { a: Vec; b: Vec; ring: number; i: number; n: number; left: number; right: number }[] = [];
  for (const [ring, points] of rings.entries()) {
    const n = points.length;
    if (n < 3 || polygonArea(points) <= EPS) return false;
    if (ring > 0 && !polygonContains(rings[0]!, points[0]!)) return false;
    for (let i = 0; i < n; i++) {
      const a = points[i]!;
      const b = points[(i + 1) % n]!;
      const c = points[(i + 2) % n]!;
      if (Math.hypot(b.x - a.x, b.y - a.y) <= EPS) return false;
      // The next edge must not run back over this one.
      if (Math.abs(sideOf(a, b, c)) <= EPS && (b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y) < 0) return false;
      edges.push({ a, b, ring, i, n, left: Math.min(a.x, b.x), right: Math.max(a.x, b.x) });
    }
  }
  // From left to right, so each edge only meets the ones beside it.
  edges.sort((p, q) => p.left - q.left);
  for (let k = 0; k < edges.length; k++) {
    const p = edges[k]!;
    for (let m = k + 1; m < edges.length && edges[m]!.left <= p.right + EPS; m++) {
      const q = edges[m]!;
      const neighbours = p.ring === q.ring && ((p.i + 1) % p.n === q.i || (q.i + 1) % q.n === p.i);
      if (!neighbours && touches(p.a, p.b, q.a, q.b)) return false;
    }
  }
  return true;
}

/** Distance of a point from the line through a and b, signed by side. */
function sideOf(a: Vec, b: Vec, p: Vec): number {
  return ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) / (Math.hypot(b.x - a.x, b.y - a.y) || 1);
}

function touches(a: Vec, b: Vec, c: Vec, d: Vec): boolean {
  const boxesApart =
    Math.max(a.x, b.x) < Math.min(c.x, d.x) - EPS || Math.max(c.x, d.x) < Math.min(a.x, b.x) - EPS || Math.max(a.y, b.y) < Math.min(c.y, d.y) - EPS || Math.max(c.y, d.y) < Math.min(a.y, b.y) - EPS;
  if (boxesApart) return false;
  const apart = (p: number, q: number) => (p > EPS && q > EPS) || (p < -EPS && q < -EPS);
  return !apart(sideOf(a, b, c), sideOf(a, b, d)) && !apart(sideOf(c, d, a), sideOf(c, d, b));
}

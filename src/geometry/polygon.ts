import type { Vec } from '../model/types';
import { EPS } from './rectRegion';

/** Plain helpers for shapes given as a ring of points (the last joins the first). */

/** Twice the area, positive when the points run clockwise on screen (y down). */
function twiceArea(points: readonly Vec[]): number {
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

const turned = new WeakMap<readonly Vec[], readonly Vec[]>();

/** The same ring running clockwise. Moving a point can turn a shape inside out, so files may hold either. */
export function clockwise(points: readonly Vec[]): readonly Vec[] {
  let out = turned.get(points);
  if (!out) turned.set(points, (out = twiceArea(points) < 0 ? [...points].reverse() : points));
  return out;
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

/** Whether the ring is a proper shape: some area, and no edge that crosses, touches or folds back on another. */
export function isSimplePolygon(points: readonly Vec[]): boolean {
  const n = points.length;
  if (n < 3 || polygonArea(points) <= EPS) return false;
  for (let i = 0; i < n; i++) {
    const a = points[i]!;
    const b = points[(i + 1) % n]!;
    const c = points[(i + 2) % n]!;
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    if (length <= EPS) return false;
    // The next edge must not run back over this one.
    if (Math.abs(sideOf(a, b, c)) <= EPS && (b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y) < 0) return false;
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue; // neighbours, round the end
      if (touches(a, b, points[j]!, points[(j + 1) % n]!)) return false;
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

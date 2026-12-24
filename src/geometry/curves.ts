import type { ShapeElement, ShapePoint, Vec } from '../model/types';
import { twiceArea } from './polygon';

/**
 * The edges of shapes. An edge between two sharp points is straight; one that
 * meets a rounded (`smooth`) point is a cubic curve through both points, with
 * the same direction on either side of the rounded one.
 */

/** Control points of the edge from each point to the next, or null where it is straight. */
export type EdgeCurve = readonly [Vec, Vec] | null;

/** Flattened curves stay this close (map units) to the real one. */
const FLAT = 0.04;
/** How many times longer than its neighbour an edge may be before its curve is held back. */
const UNEVEN = 2;

const curveCache = new WeakMap<readonly ShapePoint[], readonly EdgeCurve[]>();
const flatCache = new WeakMap<readonly ShapePoint[], readonly Vec[]>();
const ringCache = new WeakMap<ShapeElement, readonly (readonly Vec[])[]>();

export function edgeCurves(points: readonly ShapePoint[]): readonly EdgeCurve[] {
  let out = curveCache.get(points);
  if (!out) curveCache.set(points, (out = makeCurves(points)));
  return out;
}

function makeCurves(points: readonly ShapePoint[]): EdgeCurve[] {
  const n = points.length;
  const at = (i: number) => points[(i + n) % n]!;
  const length = points.map((p, i) => Math.hypot(at(i + 1).x - p.x, at(i + 1).y - p.y));
  const directions = points.map((p, i) => (p.smooth ? directionAt(at(i - 1), p, at(i + 1)) : null));
  return points.map((a, i) => {
    const b = at(i + 1);
    const da = directions[i]!;
    const db = directions[(i + 1) % n]!;
    const long = length[i]!;
    if ((!da && !db) || long === 0) return null;
    const along = { x: (b.x - a.x) / long, y: (b.y - a.y) / long };
    // A handle this long gives a round arc for the angle it makes with the edge. Beside a
    // much shorter edge it is kept short, so rounding a corner does not bow a long wall.
    const reach = (d: Vec, beside: number) => (Math.min(long, beside * UNEVEN) * 2) / (3 * (1 + Math.max(0, d.x * along.x + d.y * along.y)));
    const before = length[(i + n - 1) % n]!;
    const after = length[(i + 1) % n]!;
    if (da && db) {
      const [ra, rb] = [reach(da, before), reach(db, after)];
      return [
        { x: a.x + da.x * ra, y: a.y + da.y * ra },
        { x: b.x - db.x * rb, y: b.y - db.y * rb },
      ] as const;
    }
    // One end is sharp: it leaves along the same arc, or straight for the rounded end's handle where that was kept short.
    const [sharp, round, d, r, way, room] = da ? [b, a, da, reach(da, before), 1, before] : [a, b, db!, reach(db!, after), -1, after];
    const even = Math.min(1, (room * UNEVEN) / long) ** 2;
    const dot = 2 * (d.x * along.x + d.y * along.y);
    const leave = { x: -(dot * along.x - d.x) * way, y: -(dot * along.y - d.y) * way };
    // If the edge on its other side is straight, the curve never passes the line of that edge: a flat top runs on into a round end.
    const far = da ? at(i + 2) : at(i - 1);
    const on = far.smooth ? null : lineAhead(far, sharp, round, leave);
    const held = on ? Math.min(r, Math.abs(cross(on, { x: round.x - sharp.x, y: round.y - sharp.y }) / (cross(on, d) || Infinity)) || r) : r;
    const handle = { x: round.x + d.x * held * way, y: round.y + d.y * held * way };
    const mirrored = { x: sharp.x + (on ?? leave).x * r, y: sharp.y + (on ?? leave).y * r };
    const aimed = { x: sharp.x + (handle.x - sharp.x) / 3, y: sharp.y + (handle.y - sharp.y) / 3 };
    const other = { x: aimed.x + (mirrored.x - aimed.x) * even, y: aimed.y + (mirrored.y - aimed.y) * even };
    return da ? ([handle, other] as const) : ([other, handle] as const);
  });
}

const cross = (a: Vec, b: Vec) => a.x * b.y - a.y * b.x;

/** The direction from `far` through `sharp`, if that line lies between where a curve goes (to `round`) and how it would leave. */
function lineAhead(far: Vec, sharp: Vec, round: Vec, leave: Vec): Vec | null {
  const length = Math.hypot(sharp.x - far.x, sharp.y - far.y);
  if (length === 0) return null;
  const on = { x: (sharp.x - far.x) / length, y: (sharp.y - far.y) / length };
  const going = { x: round.x - sharp.x, y: round.y - sharp.y };
  const ahead = (v: Vec) => on.x * v.x + on.y * v.y > 0;
  return ahead(going) && ahead(leave) && cross(on, going) * cross(on, leave) < 0 ? on : null;
}

/** The direction through a rounded point, leaning toward the nearer neighbour, as on a circle (but never far, so a corner is not thrown past a long wall). */
function directionAt(prev: Vec, p: Vec, next: Vec): Vec | null {
  const a = { x: p.x - prev.x, y: p.y - prev.y };
  const b = { x: next.x - p.x, y: next.y - p.y };
  const la = Math.hypot(a.x, a.y);
  const lb = Math.hypot(b.x, b.y);
  if (la === 0 || lb === 0) return null;
  const [wa, wb] = [Math.min(lb, la * UNEVEN), Math.min(la, lb * UNEVEN)];
  const d = { x: (a.x / la) * wa + (b.x / lb) * wb, y: (a.y / la) * wa + (b.y / lb) * wb };
  const length = Math.hypot(d.x, d.y);
  // A spike: straight across its tip.
  return length < 1e-6 * (la + lb) ? { x: -a.y / la, y: a.x / la } : { x: d.x / length, y: d.y / length };
}

export function pointOnCurve(a: Vec, c: readonly [Vec, Vec], b: Vec, t: number): Vec {
  const u = 1 - t;
  const [w0, w1, w2, w3] = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
  return { x: w0 * a.x + w1 * c[0].x + w2 * c[1].x + w3 * b.x, y: w0 * a.y + w1 * c[0].y + w2 * c[1].y + w3 * b.y };
}

/** Points along one edge, without its two ends. */
export function alongEdge(a: Vec, curve: EdgeCurve, b: Vec): Vec[] {
  if (!curve) return [];
  const [c1, c2] = curve;
  const angle = (p: Vec, q: Vec, r: Vec, s: Vec) => {
    const [ux, uy, vx, vy] = [q.x - p.x, q.y - p.y, s.x - r.x, s.y - r.y];
    return Math.abs(Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy));
  };
  const turn = angle(a, c1, c1, c2) + angle(c1, c2, c2, b);
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  const n = Math.min(48, Math.max(2, Math.ceil(turn / (Math.PI / 16)), Math.ceil(Math.sqrt((length * turn) / (8 * FLAT)))));
  return Array.from({ length: n - 1 }, (_, i) => pointOnCurve(a, curve, b, (i + 1) / n));
}

/** A ring with its curves replaced by short straight edges. */
export function flattenRing(points: readonly ShapePoint[]): readonly Vec[] {
  let out = flatCache.get(points);
  if (!out) {
    const curves = edgeCurves(points);
    out = curves.every((c) => c === null) ? points : points.flatMap((p, i) => [p, ...alongEdge(p, curves[i]!, points[(i + 1) % points.length]!)]);
    flatCache.set(points, out);
  }
  return out;
}

/** The rings of a shape with straight edges only: the outside, then its holes. For measuring, picking and cutting. */
export function shapeRings(e: ShapeElement): readonly (readonly Vec[])[] {
  let out = ringCache.get(e);
  if (!out) ringCache.set(e, (out = [e.points, ...(e.holes ?? [])].map(flattenRing)));
  return out;
}

const turned = [new WeakMap<readonly ShapePoint[], readonly ShapePoint[]>(), new WeakMap<readonly ShapePoint[], readonly ShapePoint[]>()] as const;

/** The same ring running clockwise, or the other way (for holes). Moving a point can turn a shape inside out, so files may hold either. */
export function runningClockwise(points: readonly ShapePoint[], yes: boolean): readonly ShapePoint[] {
  const cache = turned[yes ? 1 : 0];
  let out = cache.get(points);
  if (!out) cache.set(points, (out = twiceArea(flattenRing(points)) > 0 === yes ? points : [...points].reverse()));
  return out;
}

/** The middle of the edge from each point to the next. */
export function edgeMiddles(points: readonly ShapePoint[]): Vec[] {
  return edgeCurves(points).map((c, i) => {
    const a = points[i]!;
    const b = points[(i + 1) % points.length]!;
    return c ? pointOnCurve(a, c, b, 0.5) : { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  });
}

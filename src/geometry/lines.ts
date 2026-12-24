import type { ShapePoint, Vec } from '../model/types';
import { alongEdge, edgeCurves, pointOnCurve, type EdgeCurve } from './curves';
import { distanceTo } from './tidy';

/**
 * Lines with two ends, through a few points: the same curves as the edges of
 * shapes, but not closed. The two ends are always sharp. A place along a line
 * is a number: 2.5 is half way from point 2 to point 3.
 */

const curveCache = new WeakMap<readonly ShapePoint[], readonly EdgeCurve[]>();
const flatCache = new WeakMap<readonly ShapePoint[], readonly (Vec & { at: number })[]>();

const sharp = ({ x, y }: Vec): ShapePoint => ({ x, y });

/** The curve from each point to the next, or null where it is straight. */
export function lineCurves(points: readonly ShapePoint[]): readonly EdgeCurve[] {
  let out = curveCache.get(points);
  if (!out) {
    // As a ring with each end doubled, so the edge that closes it has no say in how the line leaves its ends.
    const [a, b] = [sharp(points[0]!), sharp(points.at(-1)!)];
    out = edgeCurves([a, a, ...points.slice(1, -1), b, b]).slice(1, points.length);
    curveCache.set(points, out);
  }
  return out;
}

/** The line as short straight pieces, each vertex with its place along it. */
export function flattenLine(points: readonly ShapePoint[]): readonly (Vec & { at: number })[] {
  let out = flatCache.get(points);
  if (!out) {
    const curves = lineCurves(points);
    out = points.flatMap((p, i) => {
      const next = points[i + 1];
      const between = next ? alongEdge(p, curves[i]!, next) : [];
      return [p, ...between].map((q, k) => ({ x: q.x, y: q.y, at: i + k / (between.length + 1) }));
    });
    flatCache.set(points, out);
  }
  return out;
}

/** The spot at a place along a line. Places past its ends are at the ends. */
export function pointAlong(points: readonly ShapePoint[], at: number): Vec {
  const place = Math.max(0, Math.min(points.length - 1, at));
  const i = Math.min(points.length - 2, Math.floor(place));
  const [a, b, t] = [points[i]!, points[i + 1]!, place - i];
  const c = lineCurves(points)[i]!;
  return c ? pointOnCurve(a, c, b, t) : { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

/** The place along a line nearest to a spot, and how far away it is. `from` and `to` keep to one stretch of it. */
export function nearestAlong(points: readonly ShapePoint[], p: Vec, from = 0, to = points.length - 1): { at: number; distance: number } {
  const flat = flattenLine(points);
  let best = { at: from, distance: Infinity };
  for (let i = 0; i + 1 < flat.length; i++) {
    const [a, b] = [flat[i]!, flat[i + 1]!];
    if (b.at <= from || a.at >= to) continue;
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    const long = dx * dx + dy * dy;
    const t = long ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / long)) : 0;
    const distance = Math.hypot(a.x + dx * t - p.x, a.y + dy * t - p.y);
    if (distance < best.distance) best = { at: a.at + (b.at - a.at) * t, distance };
  }
  return best;
}

/** Drawing with the mouse, in screen px: distance between samples, how far the tidied line may stray, and how far each way a corner is looked for. */
const SAMPLE_PX = 4;
const STRAY_PX = 4;
const CORNER_REACH_PX = 16;
const CORNER_TURN = (40 * Math.PI) / 180;

/** A stroke drawn by hand as a smooth line through a few points, sharp where it turns a corner. `px` is a screen pixel in map units. */
export function lineFromStroke(stroke: readonly Vec[], px: number): ShapePoint[] {
  const line = resample(stroke, SAMPLE_PX * px);
  const n = line.length;
  const reach = Math.round(CORNER_REACH_PX / SAMPLE_PX);
  const turn = line.map((p, i) => {
    if (i < reach || i >= n - reach) return 0;
    const [a, b] = [line[i - reach]!, line[i + reach]!];
    const [ux, uy, vx, vy] = [p.x - a.x, p.y - a.y, b.x - p.x, b.y - p.y];
    return Math.abs(Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy));
  });
  const chosen = new Map<number, boolean>([[0, false], [n - 1, false]]);
  turn.forEach((t, i) => {
    if (t < CORNER_TURN) return;
    for (let k = 1; k <= reach; k++) if ((turn[i + k] ?? 0) > t || (turn[i - k] ?? 0) >= t) return;
    chosen.set(i, false);
  });
  const result = () => {
    const order = [...chosen.keys()].sort((a, b) => a - b);
    return { order, points: order.map((i): ShapePoint => (chosen.get(i) ? { ...line[i]!, smooth: true } : { ...line[i]! })) };
  };
  /** The place along the line that is furthest from the curve between each two points, if that is too far. */
  const strays = () => {
    const { order, points } = result();
    const curves = lineCurves(points);
    return order.slice(1).flatMap((to, k) => {
      const [a, b] = [points[k]!, points[k + 1]!];
      const curve = [a, ...alongEdge(a, curves[k]!, b), b];
      let [worst, far] = [-1, STRAY_PX * px];
      for (let i = order[k]! + 1; i < to; i++) {
        const d = distanceTo(curve, line[i]!);
        if (d > far) [worst, far] = [i, d];
      }
      return worst < 0 ? [] : [worst];
    });
  };
  for (let pass = 0; pass < 24; pass++) {
    const add = strays();
    if (add.length === 0) break;
    for (const i of add) chosen.set(i, true);
  }
  // A point added early may no longer be needed once there are others beside it.
  for (const i of [...chosen.keys()].filter((i) => chosen.get(i))) {
    chosen.delete(i);
    if (strays().length > 0) chosen.set(i, true);
  }
  return result().points;
}

/** Points at even distances along a stroke, its two ends included. */
function resample(stroke: readonly Vec[], step: number): Vec[] {
  let length = 0;
  for (let i = 1; i < stroke.length; i++) length += Math.hypot(stroke[i]!.x - stroke[i - 1]!.x, stroke[i]!.y - stroke[i - 1]!.y);
  const n = Math.max(2, Math.min(1500, Math.round(length / step) + 1));
  const gap = length / (n - 1);
  const out: Vec[] = [{ ...stroke[0]! }];
  let along = 0;
  for (let i = 1; i < stroke.length; i++) {
    const [a, b] = [stroke[i - 1]!, stroke[i]!];
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    while (out.length < n - 1 && d > 0 && out.length * gap <= along + d) {
      const t = (out.length * gap - along) / d;
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    }
    along += d;
  }
  out.push({ ...stroke.at(-1)! });
  return out;
}

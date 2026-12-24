import type { ShapePoint, Vec } from '../model/types';
import { alongEdge, edgeCurves, flattenRing } from './curves';
import { isProperArea, polygonArea } from './polygon';
import { uncross } from './polygonOps';

/** Turns rings of many points into few, rounded where the ring is round and sharp at its corners. */

/** Drawing with the mouse, in screen px: distance between samples, how far the tidied line may stray, and how far each way a corner is looked for. */
const SAMPLE_PX = 3;
const STRAY_PX = 2;
const CORNER_REACH_PX = 12;
const CORNER_TURN = (50 * Math.PI) / 180;
/** Strokes that enclose less than this (screen px squared) draw nothing. */
const SMALLEST_PX = 60;

/** A straight run is at least this many times `stray` long, and this many times longer than the edges beside it. */
const STRAIGHT_MIN = 20;
const STRAIGHT_RATIO = 2.5;

/** How sharply a ring turns at vertex `i`, seen from `reach` away on each side (0 = straight on). */
export function turnAt(ring: readonly Vec[], i: number, reach: number): number {
  const p = ring[i]!;
  const from = pointBeside(ring, i, -1, reach);
  const to = pointBeside(ring, i, 1, reach);
  const [ux, uy, vx, vy] = [p.x - from.x, p.y - from.y, to.x - p.x, to.y - p.y];
  return Math.abs(Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy));
}

/** The point `reach` along the ring from vertex `i`. */
function pointBeside(ring: readonly Vec[], i: number, step: 1 | -1, reach: number): Vec {
  const n = ring.length;
  let at = ring[i]!;
  let left = reach;
  for (let k = 1; k < n; k++) {
    const next = ring[(((i + step * k) % n) + n) % n]!;
    const d = Math.hypot(next.x - at.x, next.y - at.y);
    if (d >= left) return { x: at.x + ((next.x - at.x) * left) / d, y: at.y + ((next.y - at.y) * left) / d };
    left -= d;
    at = next;
  }
  return at;
}

/** Cuts edges longer than `step` into equal pieces, keeping every vertex. Returns the new ring and where each vertex went. */
function densify(ring: readonly Vec[], step: number): { ring: Vec[]; at: number[] } {
  const out: Vec[] = [];
  const at: number[] = [];
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length]!;
    at.push(out.length);
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / step));
    for (let k = 0; k < n; k++) out.push({ x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n });
  });
  return { ring: out, at };
}

function perimeter(ring: readonly Vec[]): number {
  return ring.reduce((sum, a, i) => sum + Math.hypot(ring[(i + 1) % ring.length]!.x - a.x, ring[(i + 1) % ring.length]!.y - a.y), 0);
}

/** Distance from a point to a line made of short straight pieces. */
export function distanceTo(line: readonly Vec[], p: Vec): number {
  let best = Infinity;
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i]!;
    const b = line[i + 1]!;
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    const l2 = dx * dx + dy * dy;
    const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
    best = Math.min(best, Math.hypot(a.x + dx * t - p.x, a.y + dy * t - p.y));
  }
  return best;
}

/**
 * Chooses few vertices of a ring so that the edges through them stay within
 * `stray` of it. `keep` names vertices that must stay, and whether each is
 * rounded; the ones added are rounded if `smooth`, else sharp. Long straight
 * runs keep sharp ends, so a curve beside one does not bend it.
 */
export function fitRing(source: readonly Vec[], keep: ReadonlyMap<number, boolean>, stray: number, smooth: boolean): ShapePoint[] {
  if (!smooth) return choose(source, keep, stray, false).points;
  // Long straight edges get vertices along them, so a curve that bulges away from one is noticed.
  const { ring, at } = densify(source, Math.max(perimeter(source) / 300, stray * 4));
  const kept = new Map([...keep].map(([i, s]) => [at[i]!, s]));
  for (const i of straightEnds(ring, kept, stray)) if (!kept.has(i)) kept.set(i, false);
  return choose(ring, kept, stray, true).points;
}

/** The ends of the straight runs of a ring: edges much longer than the ones a curve beside them needs. */
function straightEnds(ring: readonly Vec[], keep: ReadonlyMap<number, boolean>, stray: number): number[] {
  let { order } = choose(ring, keep, stray, false);
  // Vertices chosen only to get started may lie in the middle of a run.
  order = order.filter((i, k) => {
    const [a, b] = [ring[order[(k + order.length - 1) % order.length]!]!, ring[order[(k + 1) % order.length]!]!];
    return keep.has(i) || distanceTo([a, b], ring[i]!) > stray / 2;
  });
  const n = order.length;
  if (n < 3) return [];
  const length = order.map((i, k) => Math.hypot(ring[order[(k + 1) % n]!]!.x - ring[i]!.x, ring[order[(k + 1) % n]!]!.y - ring[i]!.y));
  const corner = (k: number) => keep.get(order[(k + n) % n]!) === false;
  return order.flatMap((i, k) => {
    const long = length[k]!;
    if (long < stray * STRAIGHT_MIN) return [];
    const clear = (end: number, beside: number) => corner(end) || long > length[(beside + n) % n]! * STRAIGHT_RATIO;
    return clear(k, k - 1) && clear(k + 1, k + 1) ? [i, order[(k + 1) % n]!] : [];
  });
}

function choose(ring: readonly Vec[], keep: ReadonlyMap<number, boolean>, stray: number, smooth: boolean): { order: number[]; points: ShapePoint[] } {
  const n = ring.length;
  const chosen = new Map(keep);
  // A ring with no corners starts from its four quarters, like a circle.
  const enough = smooth && keep.size === 0 ? 4 : 3;
  for (let k = 0; chosen.size < enough && k < 4; k++) {
    const i = Math.round((k * n) / 4) % n;
    if (!chosen.has(i)) chosen.set(i, smooth);
  }
  const result = () => {
    const order = [...chosen.keys()].sort((a, b) => a - b);
    const points = order.map((i): ShapePoint => (chosen.get(i) ? { ...ring[i]!, smooth: true } : { ...ring[i]! }));
    return { order, points };
  };
  for (let pass = 0; pass < 24; pass++) {
    const { order, points } = result();
    const curves = edgeCurves(points);
    let added = false;
    order.forEach((from, k) => {
      const to = order[(k + 1) % order.length]!;
      const count = (to - from + n) % n || n;
      if (count < 2) return;
      const [a, b] = [points[k]!, points[(k + 1) % points.length]!];
      const line = [a, ...alongEdge(a, curves[k]!, b), b];
      let [worst, far] = [-1, stray];
      for (let j = 1; j < count; j++) {
        const i = (from + j) % n;
        const d = distanceTo(line, ring[i]!);
        if (d > far) [worst, far] = [i, d];
      }
      if (worst < 0) return;
      chosen.set(worst, smooth);
      added = true;
    });
    if (!added) break;
  }
  return result();
}

/** The shapes a hand-drawn outline makes: closed, filled, and tidied. `px` is the size of a screen pixel in map units. */
export function shapesFromStroke(stroke: readonly Vec[], px: number): ShapePoint[][] {
  if (stroke.length < 3) return [];
  // Where the stroke crosses itself everything it goes round is filled, so holes are dropped.
  const outsides = (uncross(stroke) ?? []).map((area) => area[0]!);
  const largest = Math.max(0, ...outsides.map(polygonArea));
  return outsides.filter((r) => polygonArea(r) >= Math.max(largest / 50, SMALLEST_PX * px * px)).map((r) => tidyStroke(r, px));
}

function tidyStroke(outside: readonly Vec[], px: number): ShapePoint[] {
  const ring = resample(outside, SAMPLE_PX * px);
  const turns = ring.map((_, i) => turnAt(ring, i, CORNER_REACH_PX * px));
  const near = Math.ceil(CORNER_REACH_PX / SAMPLE_PX);
  const n = ring.length;
  const corners = new Map<number, boolean>();
  turns.forEach((t, i) => {
    if (t < CORNER_TURN) return;
    for (let k = 1; k <= near; k++) if (turns[(i + k) % n]! > t || turns[(i - k + n * near) % n]! >= t) return;
    corners.set(i, false);
  });
  for (const stray of [STRAY_PX, STRAY_PX / 2, STRAY_PX / 4]) {
    const points = fitRing(ring, corners, stray * px, true);
    if (isProperArea([flattenRing(points)])) return points;
  }
  return fitRing(ring, corners, STRAY_PX * px, false);
}

/** Points at even distances along a ring. */
function resample(ring: readonly Vec[], step: number): Vec[] {
  const length = perimeter(ring);
  const n = Math.max(12, Math.min(1500, Math.round(length / step)));
  const gap = length / n;
  const out: Vec[] = [];
  let along = 0;
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length]!;
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    while (out.length < n && out.length * gap <= along + d) {
      const t = d === 0 ? 0 : (out.length * gap - along) / d;
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    }
    along += d;
  });
  return out;
}

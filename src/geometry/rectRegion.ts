import type { Rect } from '../model/types';

/**
 * Adds, cuts and trims areas made of rectangles. Results never overlap and
 * use few rectangles. Edges closer than EPS count as the same line, so
 * thirds of a cell and rounding never leave slivers.
 */
export const EPS = 1e-3;

const ADD = 1;
const CUT = 2;
const WITHIN = 4;

/** The area covered by `add`, minus `cut`, and (if given) only inside `within`. */
export function combineRects(add: readonly Rect[], opts: { cut?: readonly Rect[]; within?: readonly Rect[] } = {}): Rect[] {
  const { cut = [], within } = opts;
  if (add.length === 0) return [];
  const all = [...add, ...cut, ...(within ?? [])];
  const xs = lines(all.flatMap((r) => [r.x, r.x + r.width]));
  const ys = lines(all.flatMap((r) => [r.y, r.y + r.height]));
  const nx = xs.length - 1;
  const ny = ys.length - 1;
  const cells = new Uint8Array(nx * ny);
  const paint = (rects: readonly Rect[], bit: number) => {
    for (const r of rects) {
      const x0 = lineAt(xs, r.x);
      const x1 = lineAt(xs, r.x + r.width);
      const y0 = lineAt(ys, r.y);
      const y1 = lineAt(ys, r.y + r.height);
      for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) cells[j * nx + i]! |= bit;
    }
  };
  paint(add, ADD);
  paint(cut, CUT);
  if (within) paint(within, WITHIN);
  const want = within ? ADD | WITHIN : ADD;

  // Runs along each row; a run directly under an equal one makes it taller.
  const out: Rect[] = [];
  let above = new Map<number, Rect>();
  for (let j = 0; j < ny; j++) {
    const here = new Map<number, Rect>();
    for (let i = 0; i < nx; i++) {
      if (cells[j * nx + i] !== want) continue;
      const from = i;
      while (i + 1 < nx && cells[j * nx + i + 1] === want) i++;
      const key = from * (nx + 1) + i;
      let r = above.get(key);
      if (r) r.height = ys[j + 1]! - r.y;
      else {
        r = { x: xs[from]!, y: ys[j]!, width: xs[i + 1]! - xs[from]!, height: ys[j + 1]! - ys[j]! };
        out.push(r);
      }
      here.set(key, r);
    }
    above = here;
  }
  return out;
}

/** Groups rectangles that are joined along an edge (touching only at a corner does not join them). */
export function connectedRects(rects: readonly Rect[]): Rect[][] {
  const left = new Set(rects);
  const out: Rect[][] = [];
  for (const start of rects) {
    if (!left.delete(start)) continue;
    const group = [start];
    for (let i = 0; i < group.length; i++) {
      for (const r of left) {
        if (!joined(group[i]!, r)) continue;
        left.delete(r);
        group.push(r);
      }
    }
    out.push(group);
  }
  return out;
}

export function areaOf(rects: readonly Rect[]): number {
  return rects.reduce((sum, r) => sum + r.width * r.height, 0);
}

/** What is left of a span after cutting others out of it. */
export function cutSpan(from: number, to: number, cuts: readonly (readonly [number, number])[]): [number, number][] {
  let left: [number, number][] = [[from, to]];
  for (const [a, b] of cuts) {
    left = left.flatMap(([x0, x1]): [number, number][] => (b <= x0 + EPS || a >= x1 - EPS ? [[x0, x1]] : [[x0, a], [b, x1]]));
    left = left.filter(([x0, x1]) => x1 - x0 > EPS);
  }
  return left;
}

/** Whether two rectangles share area (more than rounding error). */
export function shareArea(a: Rect, b: Rect): boolean {
  return overlap(a.x, a.width, b.x, b.width) > EPS && overlap(a.y, a.height, b.y, b.height) > EPS;
}

function joined(a: Rect, b: Rect): boolean {
  const w = overlap(a.x, a.width, b.x, b.width);
  const h = overlap(a.y, a.height, b.y, b.height);
  return w >= -EPS && h >= -EPS && (w > EPS || h > EPS);
}

function overlap(a: number, aSize: number, b: number, bSize: number): number {
  return Math.min(a + aSize, b + bSize) - Math.max(a, b);
}

/** Distinct values in order; those closer than EPS count as one. */
export function lines(values: number[]): number[] {
  values.sort((a, b) => a - b);
  const out: number[] = [];
  for (const v of values) if (out.length === 0 || v - out[out.length - 1]! > EPS) out.push(v);
  return out;
}

/** Index of the line a value lies on. */
export function lineAt(list: readonly number[], v: number): number {
  let lo = 0;
  let hi = list.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (list[mid]! <= v + EPS) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

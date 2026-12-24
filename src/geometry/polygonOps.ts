import polygonClipping, { type Polygon as Raw } from 'polygon-clipping';
import type { Vec } from '../model/types';
import { polygonArea } from './polygon';

/**
 * Adds, cuts and trims areas with straight edges in any direction. This is
 * the only module that uses the polygon-clipping library.
 */

/** An area: its outside ring, then its holes. */
export type Area = readonly (readonly Vec[])[];

/** Positions are rounded to this before cutting, so points meant to meet do. */
const STEP = 4096;
/** Leftovers smaller than this (square map units) are dropped. */
const CRUMB = 0.05;

const round = (v: number) => Math.round(v * STEP) / STEP;
const keyOf = (x: number, y: number) => `${x},${y}`;

/** Names a position; two points that a cut treats as the same have the same name. */
export const pointKey = (p: Vec) => keyOf(round(p.x), round(p.y));

/** What is in any of `a`, less what is in any of `b`. Null if it could not be worked out. */
export function subtractAreas(a: readonly Area[], b: readonly Area[]): Vec[][][] | null {
  return run(a, b, (x, y) => polygonClipping.difference(x, y));
}

/** What is in both. Null if it could not be worked out. */
export function intersectAreas(a: readonly Area[], b: readonly Area[]): Vec[][][] | null {
  return run(a, b, (x, y) => polygonClipping.intersection(x, y));
}

/** One ring that may cross itself, as proper areas. Null if it could not be worked out. */
export function uncross(ring: readonly Vec[]): Vec[][][] | null {
  return run([[ring]], [], (x) => polygonClipping.union(x));
}

function run(a: readonly Area[], b: readonly Area[], op: (a: Raw[], b: Raw[]) => Raw[]): Vec[][][] | null {
  // Points that were there before come back exactly as they were.
  const exact = new Map<string, Vec>();
  const raw = (areas: readonly Area[]): Raw[] =>
    areas.map((rings) =>
      rings.map((ring) =>
        ring.map((p): [number, number] => {
          const [x, y] = [round(p.x), round(p.y)];
          const key = keyOf(x, y);
          if (!exact.has(key)) exact.set(key, { x: p.x, y: p.y });
          return [x, y];
        }),
      ),
    );
  try {
    return op(raw(a), raw(b))
      .map((rings) => rings.map((ring) => ring.slice(0, -1).map(([x, y]) => exact.get(keyOf(x, y)) ?? { x, y })))
      .filter((rings) => polygonArea(rings[0]!) > CRUMB)
      .map(([outside, ...holes]) => [outside!, ...holes.filter((h) => polygonArea(h) > CRUMB)]);
  } catch {
    return null; // the library gives up on some rare near-touching edges
  }
}

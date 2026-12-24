import type { Vec } from '../model/types';
import { HANDLE_SIZE } from './handles';

/** The points of a selected shape, and the dots between them that add a point. All in screen space. */

/** Edges shorter than this on screen have no dot. */
const MIN_EDGE_FOR_DOT = 30;
const REACH = HANDLE_SIZE / 2 + 4;

export type PointHit = { kind: 'point'; index: number } | { kind: 'edge'; index: number };

/** Where the dots go: the middle of each edge that has room. `index` is the point the edge starts from. */
export function edgeDots(points: readonly Vec[]): (Vec & { index: number })[] {
  return points.flatMap((a, index) => {
    const b = points[(index + 1) % points.length]!;
    return Math.hypot(b.x - a.x, b.y - a.y) < MIN_EDGE_FOR_DOT ? [] : [{ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, index }];
  });
}

/** The point or dot under the pointer: the nearest one, points first. */
export function hitPoint(points: readonly Vec[], p: Vec): PointHit | null {
  const nearest = (list: readonly (Vec & { index: number })[]) => {
    let best: number | null = null;
    let reach = REACH;
    for (const q of list) {
      const d = Math.hypot(q.x - p.x, q.y - p.y);
      if (d <= reach) [best, reach] = [q.index, d];
    }
    return best;
  };
  const point = nearest(points.map((q, index) => ({ ...q, index })));
  if (point !== null) return { kind: 'point', index: point };
  const edge = nearest(edgeDots(points));
  return edge === null ? null : { kind: 'edge', index: edge };
}

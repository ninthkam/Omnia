import { allPoints, ringsOf } from '../model/terrain';
import type { ShapeElement, Vec } from '../model/types';
import { edgeMiddles } from './curves';
import { HANDLE_SIZE } from './handles';

/** The points of a selected shape, and the dots between them that add a point. */

/** Edges shorter than this on screen have no dot. */
const MIN_EDGE_FOR_DOT = 30;
const REACH = HANDLE_SIZE / 2 + 4;

export type PointHit = { kind: 'point'; index: number } | { kind: 'edge'; index: number };

/** Where the dots go: the middle of each edge that has room at this zoom. `index` is the point the edge starts from. */
export function edgeDots(e: ShapeElement, zoom: number): (Vec & { index: number })[] {
  let first = 0;
  return ringsOf(e).flatMap((ring) => {
    const from = first;
    first += ring.length;
    return edgeMiddles(ring).flatMap((m, i) => {
      const a = ring[i]!;
      const b = ring[(i + 1) % ring.length]!;
      return Math.hypot(b.x - a.x, b.y - a.y) * zoom < MIN_EDGE_FOR_DOT ? [] : [{ x: m.x, y: m.y, index: from + i }];
    });
  });
}

/** The point or dot under a place in the level: the nearest one, points first. */
export function hitPoint(e: ShapeElement, p: Vec, zoom: number): (PointHit & { at: Vec }) | null {
  const nearest = (list: readonly Vec[]) => {
    let best = -1;
    let reach = REACH / zoom;
    list.forEach((q, i) => {
      const d = Math.hypot(q.x - p.x, q.y - p.y);
      if (d <= reach) [best, reach] = [i, d];
    });
    return best;
  };
  const points = allPoints(e);
  const index = nearest(points);
  if (index >= 0) return { kind: 'point', index, at: { x: points[index]!.x, y: points[index]!.y } };
  const dots = edgeDots(e, zoom);
  const dot = dots[nearest(dots)];
  return dot ? { kind: 'edge', index: dot.index, at: { x: dot.x, y: dot.y } } : null;
}

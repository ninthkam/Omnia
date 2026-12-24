import { bodyBox, isLoop, legsOf } from '../model/moving';
import { pointsOf, type PointedElement } from '../model/points';
import { ringsOf } from '../model/terrain';
import type { MoverElement, RollerElement, ShapePoint, Vec } from '../model/types';
import { edgeMiddles } from './curves';
import { pointAlong } from './lines';
import { HANDLE_SIZE } from './handles';

/** The points of a selected shape, path or arrow, and the dots that add a point: between two of them, and past the end of a path. */

/** Edges shorter than this on screen have no dot. */
const MIN_EDGE_FOR_DOT = 30;
/** The dot past the end of a path is this far clear of the thing that stops there, on screen. */
const END_DOT_PX = 26;
const REACH = HANDLE_SIZE / 2 + 4;

export type PointHit = { kind: 'point'; index: number } | { kind: 'edge'; index: number };

/** The points that can be dragged. Something that goes nowhere yet has none: it is moved as a whole. */
export function shownPoints(e: PointedElement): readonly ShapePoint[] {
  const points = pointsOf(e);
  // The ends of a route are sharp whatever they were.
  if (e.type === 'route') return points.map((p, i) => (i === 0 || i === points.length - 1 ? { x: p.x, y: p.y } : p));
  return (e.type === 'mover' || e.type === 'roller') && points.length === 1 ? [] : points;
}

/** Where the dots go: the middle of each edge that has room at this zoom. `index` is the point the edge starts from. */
export function edgeDots(e: PointedElement, zoom: number): (Vec & { index: number })[] {
  if (e.type === 'launchPad' || e.type === 'arc' || e.type === 'callout') return [];
  if (e.type === 'route') {
    const { points } = e;
    return points.slice(1).flatMap((b, i) => (Math.hypot(b.x - points[i]!.x, b.y - points[i]!.y) * zoom < MIN_EDGE_FOR_DOT ? [] : [{ ...pointAlong(points, i + 0.5), index: i }]));
  }
  if (e.type !== 'shape') return pathDots(e, zoom);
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

function pathDots(e: MoverElement | RollerElement, zoom: number): (Vec & { index: number })[] {
  const dots = legsOf(e).flatMap(([a, b], index) => (Math.hypot(b.x - a.x, b.y - a.y) * zoom < MIN_EDGE_FOR_DOT ? [] : [{ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, index }]));
  if (isLoop(e)) return dots;
  // On in the direction it was going; to the right if it has not gone anywhere.
  const end = e.path.at(-1)!;
  const was = e.path.at(-2) ?? { x: end.x - 1, y: end.y };
  const long = Math.hypot(end.x - was.x, end.y - was.y) || 1;
  const [x, y] = [(end.x - was.x) / long, (end.y - was.y) / long];
  const box = bodyBox(e);
  const clear = Math.min(box.width / 2 / (Math.abs(x) || 1e-9), Math.max(box.height / 2, 1) / (Math.abs(y) || 1e-9));
  const far = clear + END_DOT_PX / zoom;
  return [...dots, { x: end.x + x * far, y: end.y + y * far, index: e.path.length - 1 }];
}

/** The point or dot under a place in the level: the nearest one, points first. */
export function hitPoint(e: PointedElement, p: Vec, zoom: number): (PointHit & { at: Vec }) | null {
  const nearest = (list: readonly Vec[]) => {
    let best = -1;
    let reach = REACH / zoom;
    list.forEach((q, i) => {
      const d = Math.hypot(q.x - p.x, q.y - p.y);
      if (d <= reach) [best, reach] = [i, d];
    });
    return best;
  };
  const points = shownPoints(e);
  const index = nearest(points);
  if (index >= 0) return { kind: 'point', index, at: { x: points[index]!.x, y: points[index]!.y } };
  const dots = edgeDots(e, zoom);
  const dot = dots[nearest(dots)];
  return dot ? { kind: 'edge', index: dot.index, at: { x: dot.x, y: dot.y } } : null;
}

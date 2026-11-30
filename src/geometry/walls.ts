import type { Room, Side } from '../model/types';
import type { OutlineEdge } from './outline';
import { roomOutline } from './roomOutline';

/** A straight piece of wall, in map units. */
export interface WallSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

const OPPOSITE: Record<Side, Side> = { n: 's', s: 'n', e: 'w', w: 'e' };
const EPS = 1e-6;

/**
 * Where two rooms touch: the stretches where an outer wall of one lies on an
 * outer wall of the other, facing it (one room's east wall on the other's
 * west wall, and so on). Rooms that only meet at a corner do not touch.
 */
export function sharedWalls(a: Room, b: Room): WallSegment[] {
  const out: WallSegment[] = [];
  const ea = edges(a);
  const eb = edges(b);
  for (const p of ea) {
    for (const q of eb) {
      if (q.side !== OPPOSITE[p.side]) continue;
      const horizontal = p.side === 'n' || p.side === 's';
      if (horizontal) {
        if (Math.abs(p.a.y - q.a.y) > EPS) continue;
        const from = Math.max(Math.min(p.a.x, p.b.x), Math.min(q.a.x, q.b.x));
        const to = Math.min(Math.max(p.a.x, p.b.x), Math.max(q.a.x, q.b.x));
        if (to - from > EPS) out.push({ x1: from, y1: p.a.y, x2: to, y2: p.a.y });
      } else {
        if (Math.abs(p.a.x - q.a.x) > EPS) continue;
        const from = Math.max(Math.min(p.a.y, p.b.y), Math.min(q.a.y, q.b.y));
        const to = Math.min(Math.max(p.a.y, p.b.y), Math.max(q.a.y, q.b.y));
        if (to - from > EPS) out.push({ x1: p.a.x, y1: from, x2: p.a.x, y2: to });
      }
    }
  }
  return out;
}

function edges(room: Room): OutlineEdge[] {
  return roomOutline(room).loops.flatMap((l) => l.edges);
}

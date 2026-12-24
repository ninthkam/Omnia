import type { DoorEntry } from '../editor/sheetIndex';
import type { Door, Side, Vec } from '../model/types';
import { OPPOSITE, type DoorSegment } from './doors';
import type { Outline } from './outline';

/** A door seen from inside one room: the opening it makes in that room's wall. */
export interface Opening {
  door: Door;
  seg: DoorSegment;
  /** Which way is out of the room (a door on the neighbour's wall is turned round). */
  side: Side;
  /** For one-way doors: which way you can pass, seen from this room. */
  direction: 'out' | 'in';
  /** The room it leads to, or null for an exit. */
  toRoomId: string | null;
  /** False when the door's wall is no longer an outer wall, so it opens nothing. */
  onWall: boolean;
}

/** The openings of a room: doors on its own walls, and neighbours' doors that lead into it. */
export function openingsOf(roomId: string, doors: readonly DoorEntry[]): Opening[] {
  return doors.map(({ door, seg, onWall }) =>
    door.roomId === roomId
      ? { door, seg, onWall, side: door.side, direction: door.direction, toRoomId: door.toRoomId }
      : { door, seg, onWall, side: OPPOSITE[door.side], direction: door.direction === 'out' ? 'in' : 'out', toRoomId: door.roomId },
  );
}

/** A solid stretch of wall. An end is a corner of the room, or the edge of an opening. */
export interface WallPiece {
  a: Vec;
  b: Vec;
  side: Side;
  cornerA: boolean;
  cornerB: boolean;
}

const EPS = 1e-6;

/** A room's outline as walls, with a gap left at every opening. Ends run left to right, or top to bottom. */
export function wallsWithGaps(outline: Outline, openings: readonly Pick<Opening, 'seg' | 'onWall' | 'side'>[]): WallPiece[] {
  const out: WallPiece[] = [];
  for (const loop of outline.loops) {
    for (const edge of loop.edges) {
      const alongX = edge.side === 'n' || edge.side === 's';
      const line = alongX ? edge.a.y : edge.a.x;
      const p = alongX ? edge.a.x : edge.a.y;
      const q = alongX ? edge.b.x : edge.b.y;
      const from = Math.min(p, q);
      const to = Math.max(p, q);
      const at = (v: number): Vec => (alongX ? { x: v, y: line } : { x: line, y: v });
      const gaps = openings
        .filter((o) => o.onWall && o.side === edge.side && Math.abs(o.seg.line - line) < EPS && o.seg.to > from + EPS && o.seg.from < to - EPS)
        .map((o) => o.seg)
        .sort((a, b) => a.from - b.from);
      let start = from;
      for (const g of gaps) {
        if (g.from > start + EPS) out.push({ a: at(start), b: at(g.from), side: edge.side, cornerA: start === from, cornerB: false });
        start = Math.max(start, g.to);
      }
      if (to > start + EPS) out.push({ a: at(start), b: at(to), side: edge.side, cornerA: start === from, cornerB: true });
    }
  }
  return out;
}

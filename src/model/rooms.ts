import { newId } from './ids';
import { cloneLevel, translateLevel } from './levels';
import type { Part, Rect, Room, Sheet } from './types';

/**
 * Plain helpers over room data (no drawing). Parts are a tagged union; parts
 * of a type this build does not know are kept but have no known geometry.
 */

export function partBounds(part: Part): Rect | null {
  switch (part.type) {
    case 'rect':
      return { x: part.x, y: part.y, width: part.width, height: part.height };
    default:
      return null;
  }
}

/** Bounding box of all known parts, or null if the room has none. */
export function roomBounds(room: Room): Rect | null {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const p of room.parts) {
    const b = partBounds(p);
    if (!b) continue;
    x0 = Math.min(x0, b.x);
    y0 = Math.min(y0, b.y);
    x1 = Math.max(x1, b.x + b.width);
    y1 = Math.max(y1, b.y + b.height);
  }
  return x0 === Infinity ? null : { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

export function unionRects(rects: Rect[]): Rect | null {
  if (rects.length === 0) return null;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const r of rects) {
    x0 = Math.min(x0, r.x);
    y0 = Math.min(y0, r.y);
    x1 = Math.max(x1, r.x + r.width);
    y1 = Math.max(y1, r.y + r.height);
  }
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

export function translatePart(part: Part, dx: number, dy: number): Part {
  switch (part.type) {
    case 'rect':
      return { ...part, x: part.x + dx, y: part.y + dy };
    default:
      return part;
  }
}

export function translateRoom(room: Room, dx: number, dy: number): Room {
  return { ...room, parts: room.parts.map((p) => translatePart(p, dx, dy)), level: room.level && translateLevel(room.level, dx, dy) };
}

/** True when the room is a single rectangle, the only shape step 2 can resize. */
export function isSingleRect(room: Room): boolean {
  return room.parts.length === 1 && room.parts[0]!.type === 'rect';
}

/** Next free default name: "Room 1", "Room 2", ... */
export function nextRoomName(sheet: Sheet): string {
  let max = 0;
  for (const r of sheet.rooms) {
    const m = /^Room (\d+)$/.exec(r.name);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `Room ${max + 1}`;
}

export function createRoom(rect: Rect, layerId: string, name: string): Room {
  return {
    id: newId(),
    name,
    layerId,
    regionId: null,
    groupId: null,
    color: null,
    tags: [],
    notes: '',
    parts: [{ id: newId(), type: 'rect', ...rect }],
    level: null,
  };
}

/** Copies rooms, with their levels, giving everything fresh ids (pasting and duplicating never reuse ids). `ids` notes what is in the levels, to relink their wires. */
export function cloneRooms(rooms: readonly Room[], dx: number, dy: number, ids = new Map<string, string>()): Room[] {
  return rooms.map((r) => {
    const moved = translateRoom(r, dx, dy);
    return { ...moved, id: newId(), parts: moved.parts.map((p) => ({ ...p, id: newId() })), level: cloneLevel(moved.level, ids) };
  });
}

/** True when two rectangles share area (touching edges, a shared wall, is not overlap). */
export function rectsOverlap(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

export function rectIntersection(a: Rect, b: Rect): Rect | null {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const r = Math.min(a.x + a.width, b.x + b.width);
  const bt = Math.min(a.y + a.height, b.y + b.height);
  return r > x && bt > y ? { x, y, width: r - x, height: bt - y } : null;
}

/** Areas where parts of two different rooms overlap. */
export function roomOverlapAreas(a: Room, b: Room): Rect[] {
  const out: Rect[] = [];
  for (const pa of a.parts) {
    const ra = partBounds(pa);
    if (!ra) continue;
    for (const pb of b.parts) {
      const rb = partBounds(pb);
      if (!rb) continue;
      const i = rectIntersection(ra, rb);
      if (i) out.push(i);
    }
  }
  return out;
}

export function roomContainsPoint(room: Room, x: number, y: number): boolean {
  for (const p of room.parts) {
    const b = partBounds(p);
    if (b && x >= b.x && x <= b.x + b.width && y >= b.y && y <= b.y + b.height) return true;
  }
  return false;
}

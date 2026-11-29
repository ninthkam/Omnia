import { partBounds, roomBounds } from '../model/rooms';
import type { Door, DoorResize, Part, Rect, Room, Sheet, Side, Vec } from '../model/types';
import { roomOutline } from './roomOutline';

/**
 * Door geometry. A door sits on one side of one part, `offset` to `offset +
 * width` along it. Everything here is pure: it reads rooms and doors and
 * returns new values.
 */

export const OPPOSITE: Record<Side, Side> = { n: 's', s: 'n', e: 'w', w: 'e' };

/** One side of a rectangle: the line it lies on and its span along that line. */
export interface SideLine {
  /** 'x' for top and bottom sides (they run along x), 'y' for left and right sides. */
  axis: 'x' | 'y';
  /** Fixed coordinate: y for top/bottom, x for left/right. */
  line: number;
  start: number;
  length: number;
}

export function sideLine(r: Rect, side: Side): SideLine {
  switch (side) {
    case 'n':
      return { axis: 'x', line: r.y, start: r.x, length: r.width };
    case 's':
      return { axis: 'x', line: r.y + r.height, start: r.x, length: r.width };
    case 'w':
      return { axis: 'y', line: r.x, start: r.y, length: r.height };
    case 'e':
      return { axis: 'y', line: r.x + r.width, start: r.y, length: r.height };
  }
}

/** Where a door is on the map: its two ends, plus its span along the wall. */
export interface DoorSegment {
  a: Vec;
  b: Vec;
  axis: 'x' | 'y';
  line: number;
  from: number;
  to: number;
  side: Side;
}

export function doorSegment(door: Door, part: Part): DoorSegment | null {
  const b = partBounds(part);
  if (!b) return null;
  const s = sideLine(b, door.side);
  const from = s.start + door.offset;
  const to = from + door.width;
  const at = (v: number): Vec => (s.axis === 'x' ? { x: v, y: s.line } : { x: s.line, y: v });
  return { a: at(from), b: at(to), axis: s.axis, line: s.line, from, to, side: door.side };
}

/** A thin rectangle around a door segment, `pad` map units each way. */
export function segmentRect(seg: DoorSegment, pad = 0): Rect {
  return seg.axis === 'x'
    ? { x: seg.from - pad, y: seg.line - pad, width: seg.to - seg.from + pad * 2, height: pad * 2 }
    : { x: seg.line - pad, y: seg.from - pad, width: pad * 2, height: seg.to - seg.from + pad * 2 };
}

/** Whether the room's outline has a wall on `side` of `partId` covering `from`..`to`. */
export function onOuterWall(room: Room, partId: string, side: Side, from: number, to: number): boolean {
  for (const loop of roomOutline(room).loops) {
    for (const edge of loop.edges) {
      if (edge.side !== side) continue;
      for (const src of edge.sources) {
        if (src.partId === partId && src.side === side && src.from <= from + 1e-6 && src.to >= to - 1e-6) return true;
      }
    }
  }
  return false;
}

/**
 * The room on the other side of a door: one on the same layer whose outer
 * wall faces this one on the same line and covers the whole door.
 */
export function connectionOf(seg: DoorSegment, owner: Room, nearby: readonly Room[]): string | null {
  const facing = OPPOSITE[seg.side];
  for (const other of nearby) {
    if (other.id === owner.id || other.layerId !== owner.layerId) continue;
    for (const loop of roomOutline(other).loops) {
      for (const edge of loop.edges) {
        if (edge.side !== facing) continue;
        const line = seg.axis === 'x' ? edge.a.y : edge.a.x;
        if (Math.abs(line - seg.line) > 1e-6) continue;
        const lo = seg.axis === 'x' ? Math.min(edge.a.x, edge.b.x) : Math.min(edge.a.y, edge.b.y);
        const hi = seg.axis === 'x' ? Math.max(edge.a.x, edge.b.x) : Math.max(edge.a.y, edge.b.y);
        if (lo <= seg.from + 1e-6 && hi >= seg.to - 1e-6) return other.id;
      }
    }
  }
  return null;
}

/** A wall found under the pointer: one stretch of a part's side that is on the room's outline. */
export interface WallHit {
  room: Room;
  partId: string;
  side: Side;
  axis: 'x' | 'y';
  line: number;
  /** The stretch of wall (along the axis) where a door can go. */
  from: number;
  to: number;
  /** Start of the part's side, so a position along the wall becomes a door offset. */
  sideStart: number;
  distance: number;
}

/** The outer wall nearest to `p`, within `tolerance` map units, among `rooms` (later rooms win ties). */
export function wallAt(p: Vec, rooms: readonly Room[], tolerance: number): WallHit | null {
  let best: WallHit | null = null;
  for (const room of rooms) {
    const parts = new Map(room.parts.map((x) => [x.id, x]));
    for (const loop of roomOutline(room).loops) {
      for (const edge of loop.edges) {
        const axis = edge.side === 'n' || edge.side === 's' ? 'x' : 'y';
        const line = axis === 'x' ? edge.a.y : edge.a.x;
        const along = axis === 'x' ? p.x : p.y;
        const across = axis === 'x' ? p.y : p.x;
        const distance = Math.abs(across - line);
        if (distance > tolerance) continue;
        for (const src of edge.sources) {
          if (along < src.from || along > src.to) continue;
          const part = parts.get(src.partId);
          const b = part && partBounds(part);
          if (!b) continue;
          if (!best || distance <= best.distance) {
            best = { room, partId: src.partId, side: src.side, axis, line, from: src.from, to: src.to, sideStart: sideLine(b, src.side).start, distance };
          }
        }
      }
    }
  }
  return best;
}

/**
 * Where a door of `width` centred at `centre` (along the wall) goes on a wall:
 * kept within the stretch of outer wall. Returns null if the wall is shorter
 * than `minWidth`.
 */
export function placeOnWall(hit: WallHit, centre: number, width: number, minWidth: number): { offset: number; width: number } | null {
  const room = hit.to - hit.from;
  if (room < minWidth - 1e-6) return null;
  const w = Math.min(width, room);
  const start = Math.max(hit.from, Math.min(hit.to - w, centre - w / 2));
  return { offset: start - hit.sideStart, width: w };
}

/** Whether two doors on the same line overlap along it (sharing an end is fine). */
export function segmentsClash(a: DoorSegment, b: DoorSegment): boolean {
  return a.axis === b.axis && Math.abs(a.line - b.line) < 1e-6 && a.from < b.to - 1e-6 && b.from < a.to - 1e-6;
}

/**
 * Keeps doors in step with the rooms after an edit (the editor runs this as
 * part of every command, in the same undo step):
 * - a door whose part is gone is deleted;
 * - `roomId` follows the part (merge, detach);
 * - when the part is resized along the door's wall, the door stays put on the
 *   map ('stay') or keeps its place as a fraction of the wall ('scale'), and
 *   is kept on the wall;
 * - `toRoomId` is worked out again from which room faces the door.
 *
 * Only doors that could be affected are looked at: doors that changed, doors
 * of rooms that changed, and exits near rooms that changed. `nearby` finds
 * rooms around a rectangle in the edited sheet (a spatial index), so this
 * stays quick on big maps. Returns null when nothing needs to change.
 */
export function syncDoors(
  before: Sheet | null,
  after: Sheet,
  mode: DoorResize,
  nearby: (r: Rect) => readonly Room[] = (r) => after.rooms.filter((x) => intersects(roomBounds(x), r)),
  /** Ids of doors near a rectangle (a spatial index of doors); without it every exit is checked. */
  doorsNear?: (r: Rect) => Iterable<string>,
): Door[] | null {
  if (after.doors.length === 0) return null;
  if (before && before.rooms === after.rooms && before.doors === after.doors) return null;

  const beforeRooms = new Map((before?.rooms ?? []).map((r) => [r.id, r]));
  const afterRooms = new Map(after.rooms.map((r) => [r.id, r]));
  const changed = new Set<string>();
  for (const r of after.rooms) if (beforeRooms.get(r.id) !== r) changed.add(r.id);
  for (const id of beforeRooms.keys()) if (!afterRooms.has(id)) changed.add(id);
  const changedBounds: Rect[] = [];
  for (const id of changed) {
    const r = afterRooms.get(id);
    const b = r && roomBounds(r);
    if (b) changedBounds.push(b);
  }
  const beforeDoors = new Set(before?.doors ?? []);
  // Exits near a changed room may now face a room. With a door index, find them directly.
  let exitsNearChanged: Set<string> | null = null;
  if (doorsNear && changedBounds.length > 0) {
    exitsNearChanged = new Set();
    for (const b of changedBounds) for (const id of doorsNear({ x: b.x - 1, y: b.y - 1, width: b.width + 2, height: b.height + 2 })) exitsNearChanged.add(id);
  }

  let owners: Map<string, { room: Room; part: Part }> | null = null;
  const ownerOf = (partId: string, hint: string) => {
    const r = afterRooms.get(hint);
    const part = r?.parts.find((p) => p.id === partId);
    if (r && part) return { room: r, part };
    owners ??= new Map(after.rooms.flatMap((room) => room.parts.map((part) => [part.id, { room, part }] as const)));
    return owners.get(partId) ?? null;
  };
  let beforeParts: Map<string, Part> | null = null;
  const beforePart = (partId: string) => {
    beforeParts ??= new Map((before?.rooms ?? []).flatMap((r) => r.parts.map((p) => [p.id, p] as const)));
    return beforeParts.get(partId);
  };

  let next: (Door | null)[] | null = null;
  for (let i = 0; i < after.doors.length; i++) {
    const door = after.doors[i]!;
    const isNew = !beforeDoors.has(door);
    let affected = isNew || changed.has(door.roomId) || (door.toRoomId !== null && changed.has(door.toRoomId));
    if (!affected && exitsNearChanged) {
      affected = door.toRoomId === null && exitsNearChanged.has(door.id);
    } else if (!affected && changedBounds.length > 0 && door.toRoomId === null) {
      // An exit can gain a connection when a room arrives beside it. (A door between two
      // unchanged rooms keeps its connection, so only exits need this check.)
      const o = ownerOf(door.partId, door.roomId);
      const seg = o && doorSegment(door, o.part);
      if (seg) {
        const r = segmentRect(seg, 1);
        affected = changedBounds.some((b) => intersects(b, r));
      }
    }
    if (!affected) continue;

    const o = ownerOf(door.partId, door.roomId);
    if (!o) {
      next ??= [...after.doors];
      next[i] = null;
      continue;
    }
    let d: Door = door;
    if (o.room.id !== d.roomId) d = { ...d, roomId: o.room.id };
    // A door that was itself just edited is already where it should be; only keep it on its wall.
    d = refit(d, isNew ? undefined : beforePart(d.partId), o.part, mode);
    const seg = doorSegment(d, o.part);
    if (seg) {
      const to = connectionOf(seg, o.room, nearby(segmentRect(seg, 1)));
      if (to !== d.toRoomId) d = { ...d, toRoomId: to };
    }
    if (d !== door) {
      next ??= [...after.doors];
      next[i] = d;
    }
  }
  return next ? (next as (Door | null)[]).filter((d): d is Door => d !== null) : null;
}

/** Applies the resize rule and keeps the door on its wall. */
function refit(door: Door, oldPart: Part | undefined, part: Part, mode: DoorResize): Door {
  const nb = partBounds(part);
  if (!nb) return door;
  const ns = sideLine(nb, door.side);
  let offset = door.offset;
  const ob = oldPart && partBounds(oldPart);
  if (ob) {
    const os = sideLine(ob, door.side);
    if (Math.abs(os.length - ns.length) > 1e-9) {
      offset =
        mode === 'stay'
          ? os.start + door.offset - ns.start // same place on the map
          : ((door.offset + door.width / 2) / os.length) * ns.length - door.width / 2; // same fraction of the wall
    }
  }
  const width = Math.min(door.width, ns.length);
  offset = Math.max(0, Math.min(ns.length - width, offset));
  if (offset === door.offset && width === door.width) return door;
  return { ...door, offset, width };
}

function intersects(a: Rect | null, b: Rect): boolean {
  return a !== null && a.x <= b.x + b.width && a.x + a.width >= b.x && a.y <= b.y + b.height && a.y + a.height >= b.y;
}

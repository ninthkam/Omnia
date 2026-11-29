import { SpatialIndex } from '../geometry/spatialIndex';
import { roomBounds, roomContainsPoint, roomOverlapAreas } from '../model/rooms';
import type { Rect, Room, Sheet } from '../model/types';

/**
 * Derived, read-only lookups over one sheet: a spatial index of rooms, each
 * room's drawing order, and which rooms overlap. Kept in step with the
 * document by `sync`, which only re-examines rooms whose object changed
 * (unchanged rooms are the same object between document versions).
 */
export class SheetIndex {
  readonly rooms = new SpatialIndex(512);
  private sheetId: string | null = null;
  private roomsArray: readonly Room[] | null = null;
  private byId = new Map<string, Room>();
  private order = new Map<string, number>();
  /** roomId -> ids of rooms it overlaps */
  private overlapPairs = new Map<string, Set<string>>();

  sync(sheet: Sheet): this {
    if (sheet.id !== this.sheetId) {
      this.reset();
      this.sheetId = sheet.id;
    }
    if (sheet.rooms === this.roomsArray) return this;
    this.roomsArray = sheet.rooms;

    const next = new Map<string, Room>();
    const changed: Room[] = [];
    this.order.clear();
    sheet.rooms.forEach((room, i) => {
      next.set(room.id, room);
      this.order.set(room.id, i);
      if (this.byId.get(room.id) !== room) changed.push(room);
    });
    const removed: string[] = [];
    for (const id of this.byId.keys()) if (!next.has(id)) removed.push(id);
    this.byId = next;

    for (const id of removed) {
      this.rooms.delete(id);
      this.clearOverlaps(id);
    }
    for (const room of changed) {
      const b = roomBounds(room);
      if (b) this.rooms.set(room.id, b);
      else this.rooms.delete(room.id);
      this.clearOverlaps(room.id);
    }
    for (const room of changed) this.findOverlaps(room);
    return this;
  }

  room(id: string): Room | undefined {
    return this.byId.get(id);
  }

  /** Drawing order: higher is drawn later (on top). */
  zOf(id: string): number {
    return this.order.get(id) ?? -1;
  }

  /** Rooms whose bounds touch `rect`, in drawing order. */
  roomsIn(rect: Rect): Room[] {
    return this.rooms
      .query(rect)
      .map((id) => this.byId.get(id)!)
      .sort((a, b) => this.zOf(a.id) - this.zOf(b.id));
  }

  /** The topmost room containing the point, or null. */
  roomAt(x: number, y: number): Room | null {
    let best: Room | null = null;
    let bestZ = -1;
    for (const id of this.rooms.query({ x, y, width: 0, height: 0 })) {
      const room = this.byId.get(id)!;
      const z = this.zOf(id);
      if (z > bestZ && roomContainsPoint(room, x, y)) {
        best = room;
        bestZ = z;
      }
    }
    return best;
  }

  overlapsOf(id: string): ReadonlySet<string> {
    return this.overlapPairs.get(id) ?? EMPTY;
  }

  /** Ids of every room that overlaps another room. */
  overlappingRoomIds(): string[] {
    return [...this.overlapPairs.keys()];
  }

  /** Number of overlapping pairs of rooms. */
  get overlapPairCount(): number {
    let n = 0;
    for (const s of this.overlapPairs.values()) n += s.size;
    return n / 2;
  }

  private findOverlaps(room: Room): void {
    const b = this.rooms.boundsOf(room.id);
    if (!b) return;
    for (const otherId of this.rooms.query(b)) {
      if (otherId === room.id) continue;
      const other = this.byId.get(otherId)!;
      if (roomOverlapAreas(room, other).length === 0) continue;
      this.link(room.id, otherId);
      this.link(otherId, room.id);
    }
  }

  private link(a: string, b: string): void {
    let s = this.overlapPairs.get(a);
    if (!s) this.overlapPairs.set(a, (s = new Set()));
    s.add(b);
  }

  private clearOverlaps(id: string): void {
    const others = this.overlapPairs.get(id);
    if (!others) return;
    for (const o of others) {
      const s = this.overlapPairs.get(o);
      if (!s) continue;
      s.delete(id);
      if (s.size === 0) this.overlapPairs.delete(o);
    }
    this.overlapPairs.delete(id);
  }

  private reset(): void {
    this.rooms.clear();
    this.byId.clear();
    this.order.clear();
    this.overlapPairs.clear();
    this.roomsArray = null;
  }
}

const EMPTY: ReadonlySet<string> = new Set();

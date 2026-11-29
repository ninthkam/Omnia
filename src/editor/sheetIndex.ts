import { SpatialIndex } from '../geometry/spatialIndex';
import { depthOf, regionColor, regionMap } from '../model/regions';
import { partBounds, roomBounds, roomContainsPoint, roomOverlapAreas, unionRects } from '../model/rooms';
import type { Layer, Part, Rect, Region, Room, Sheet } from '../model/types';

/**
 * Derived, read-only lookups over one sheet: a spatial index of rooms, each
 * room's drawing order, which rooms overlap, and which rooms are hidden or
 * locked by their layer. Kept in step with the document by `sync`, which only
 * re-examines rooms whose object changed (unchanged rooms are the same object
 * between document versions).
 *
 * Drawing order: layers bottom to top, then the sheet's room order within a
 * layer. Rooms on hidden layers are not drawn or picked; rooms on locked
 * layers are drawn but not picked. Overlaps count only between rooms on the
 * same layer.
 */
export class SheetIndex {
  readonly rooms = new SpatialIndex(512);
  private sheetId: string | null = null;
  private roomsArray: readonly Room[] | null = null;
  private byId = new Map<string, Room>();
  private order = new Map<string, number>();
  /** roomId -> ids of rooms it overlaps */
  private overlapPairs = new Map<string, Set<string>>();
  private groups = new Map<string, string[]>();
  private regionsArray: readonly Region[] | null = null;
  private regions = new Map<string, Region>();
  private regionColors = new Map<string, string | null>();
  private regionInfo: Map<string, { bounds: Rect; depth: number }> | null = null;
  private layersArray: readonly Layer[] | null = null;
  private layerRank = new Map<string, number>();
  private layerById = new Map<string, Layer>();

  sync(sheet: Sheet): this {
    if (sheet.id !== this.sheetId) {
      this.reset();
      this.sheetId = sheet.id;
    }
    const layersChanged = sheet.layers !== this.layersArray;
    if (layersChanged) {
      this.layersArray = sheet.layers;
      this.layerRank = new Map(sheet.layers.map((l, i) => [l.id, i]));
      this.layerById = new Map(sheet.layers.map((l) => [l.id, l]));
      this.regionInfo = null;
    }
    if (sheet.regions !== this.regionsArray) {
      this.regionsArray = sheet.regions;
      this.regions = regionMap(sheet.regions);
      this.regionColors = new Map(sheet.regions.map((r) => [r.id, regionColor(this.regions, r.id)]));
      this.regionInfo = null;
    }
    if (sheet.rooms === this.roomsArray) {
      if (layersChanged) this.computeOrder();
      return this;
    }
    this.roomsArray = sheet.rooms;
    this.regionInfo = null;
    this.groups.clear();

    const next = new Map<string, Room>();
    const changed: Room[] = [];
    sheet.rooms.forEach((room) => {
      next.set(room.id, room);
      if (room.groupId) {
        const g = this.groups.get(room.groupId);
        if (g) g.push(room.id);
        else this.groups.set(room.groupId, [room.id]);
      }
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
    this.computeOrder();
    return this;
  }

  private computeOrder(): void {
    const rooms = this.roomsArray ?? [];
    const n = rooms.length;
    this.order.clear();
    rooms.forEach((room, i) => this.order.set(room.id, (this.layerRank.get(room.layerId) ?? 0) * n + i));
  }

  layer(id: string): Layer | undefined {
    return this.layerById.get(id);
  }

  /** False when the room's layer is hidden. */
  isVisible(id: string): boolean {
    const room = this.byId.get(id);
    return room !== undefined && this.layerById.get(room.layerId)?.visible !== false;
  }

  /** Whether the room can be clicked, boxed, selected or edited: it exists and its layer is shown and unlocked. */
  isPickable(id: string): boolean {
    const room = this.byId.get(id);
    if (!room) return false;
    const layer = this.layerById.get(room.layerId);
    return !layer || (layer.visible && !layer.locked);
  }

  /** Opacity of the room's layer (1 if unknown). */
  opacityOf(room: Room): number {
    return this.layerById.get(room.layerId)?.opacity ?? 1;
  }

  room(id: string): Room | undefined {
    return this.byId.get(id);
  }

  /** Drawing order: higher is drawn later (on top). */
  zOf(id: string): number {
    return this.order.get(id) ?? -1;
  }

  /** Rooms on shown layers whose bounds touch `rect`, in drawing order. */
  roomsIn(rect: Rect): Room[] {
    return this.rooms
      .query(rect)
      .filter((id) => this.isVisible(id))
      .map((id) => this.byId.get(id)!)
      .sort((a, b) => this.zOf(a.id) - this.zOf(b.id));
  }

  /**
   * Pickable rooms whose shape (any part) touches `rect`, in drawing order.
   * Used by the selection box: the box must touch a part, not just the bounds.
   */
  roomsTouching(rect: Rect): Room[] {
    return this.roomsIn(rect).filter((room) => this.isPickable(room.id) && room.parts.some((p) => partTouches(p, rect)));
  }

  /** The topmost pickable room containing the point, or null. */
  roomAt(x: number, y: number): Room | null {
    let best: Room | null = null;
    let bestZ = -1;
    for (const id of this.rooms.query({ x, y, width: 0, height: 0 })) {
      if (!this.isPickable(id)) continue;
      const room = this.byId.get(id)!;
      const z = this.zOf(id);
      if (z > bestZ && roomContainsPoint(room, x, y)) {
        best = room;
        bestZ = z;
      }
    }
    return best;
  }

  /** Rooms in a group, in drawing order. */
  groupMembers(groupId: string): string[] {
    return this.groups.get(groupId) ?? [];
  }

  region(id: string): Region | undefined {
    return this.regions.get(id);
  }

  /** The colour a room shows: its own, else its region's (inherited), else `fallback`. */
  roomColor(room: Room, fallback: string): string {
    return room.color ?? (room.regionId ? this.regionColors.get(room.regionId) : null) ?? fallback;
  }

  regionColor(id: string, fallback: string): string {
    return this.regionColors.get(id) ?? fallback;
  }

  /**
   * For every region with rooms: the bounds of its rooms and of rooms in
   * regions nested inside it, and its nesting depth. Cached until rooms or
   * regions change.
   */
  regionLayout(): ReadonlyMap<string, { bounds: Rect; depth: number }> {
    if (this.regionInfo) return this.regionInfo;
    const boxes = new Map<string, Rect[]>();
    for (const room of this.byId.values()) {
      if (!room.regionId || !this.regions.has(room.regionId) || !this.isVisible(room.id)) continue;
      const b = this.rooms.boundsOf(room.id);
      if (!b) continue;
      // Count the room for its region and every region it is nested in.
      const seen = new Set<string>();
      let cur: string | null = room.regionId;
      while (cur && !seen.has(cur)) {
        seen.add(cur);
        const list = boxes.get(cur);
        if (list) list.push(b);
        else boxes.set(cur, [b]);
        cur = this.regions.get(cur)?.parentId ?? null;
      }
    }
    const info = new Map<string, { bounds: Rect; depth: number }>();
    for (const [id, list] of boxes) info.set(id, { bounds: unionRects(list)!, depth: depthOf(this.regions, id) });
    this.regionInfo = info;
    return info;
  }

  overlapsOf(id: string): ReadonlySet<string> {
    return this.overlapPairs.get(id) ?? EMPTY;
  }

  /** Ids of every room that overlaps another room. */
  overlappingRoomIds(): string[] {
    return [...this.overlapPairs.keys()];
  }

  /** Every overlapping pair of rooms, once each. */
  overlapPairList(): [string, string][] {
    const out: [string, string][] = [];
    for (const [a, others] of this.overlapPairs) for (const b of others) if (a < b) out.push([a, b]);
    return out;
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
      // Only rooms on the same layer can overlap (tracing over a sketch layer is not a clash).
      if (other.layerId !== room.layerId || roomOverlapAreas(room, other).length === 0) continue;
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
    this.groups.clear();
    this.roomsArray = null;
    this.regionsArray = null;
    this.layersArray = null;
    this.regionInfo = null;
  }
}

const EMPTY: ReadonlySet<string> = new Set();

/** Whether a part's rectangle touches `r` (sharing an edge counts). */
function partTouches(part: Part, r: Rect): boolean {
  const b = partBounds(part);
  return b !== null && b.x <= r.x + r.width && b.x + b.width >= r.x && b.y <= r.y + r.height && b.y + b.height >= r.y;
}

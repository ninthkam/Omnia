import { doorSegment, onOuterWall, segmentRect, type DoorSegment } from '../geometry/doors';
import { SpatialIndex } from '../geometry/spatialIndex';
import { sharedWalls, type WallSegment } from '../geometry/walls';
import { depthOf, regionColor, regionMap } from '../model/regions';
import { partBounds, roomBounds, roomContainsPoint, roomOverlapAreas, unionRects } from '../model/rooms';
import { isItem } from '../model/terrain';
import { estimateText, iconBounds, noteBounds, type MeasureText } from '../model/items';
import type { Door, Icon, Layer, Level, Note, Part, Rect, Region, Room, Sheet, Vec } from '../model/types';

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
  /** roomId -> rooms it touches, with the walls they share. Worked out only when asked for (themes that draw walls). */
  private wallPairs = new Map<string, Map<string, WallSegment[]>>();
  /** Rooms whose touching walls need working out again. */
  private wallsStale = new Set<string>();
  private groups = new Map<string, string[]>();
  private regionsArray: readonly Region[] | null = null;
  private regions = new Map<string, Region>();
  private regionColors = new Map<string, string | null>();
  private regionInfo: Map<string, { bounds: Rect; depth: number }> | null = null;
  private layersArray: readonly Layer[] | null = null;
  private layerRank = new Map<string, number>();
  private layerById = new Map<string, Layer>();
  readonly doors = new SpatialIndex(512);
  private doorsArray: readonly Door[] | null = null;
  private doorRoomsArray: readonly Room[] | null = null;
  private doorEntries = new Map<string, DoorEntry>();
  private doorOrder = new Map<string, number>();
  /** Icons and notes. */
  readonly items = new SpatialIndex(512);
  private iconsArray: readonly Icon[] | null = null;
  private notesArray: readonly Note[] | null = null;
  private itemEntries = new Map<string, ItemEntry>();
  private measure: MeasureText = estimateText;
  private tetherCache: { doors: readonly Door[] | null; rooms: readonly Room[] | null; icons: readonly Icon[] | null; list: Tether[] } | null = null;

  /**
   * How label text is measured (the view passes the canvas's own measuring,
   * in the theme's font). Bounds of labels already indexed are worked out again.
   */
  setTextMeasure(fn: MeasureText): void {
    this.measure = fn;
    for (const [id, e] of this.itemEntries) {
      if (e.kind !== 'note' || e.note.kind !== 'label') continue;
      e.bounds = noteBounds(e.note, fn);
      this.items.set(id, e.bounds);
    }
  }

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
      this.syncDoors(sheet);
      this.syncItems(sheet);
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
      this.clearWalls(id);
      this.wallsStale.delete(id);
    }
    for (const room of changed) {
      const b = roomBounds(room);
      if (b) this.rooms.set(room.id, b);
      else this.rooms.delete(room.id);
      this.clearOverlaps(room.id);
      this.clearWalls(room.id);
      this.wallsStale.add(room.id);
    }
    for (const room of changed) this.findOverlaps(room);
    this.computeOrder();
    this.syncDoors(sheet);
    this.syncItems(sheet);
    return this;
  }

  /** Re-places icons and notes whose object changed. */
  private syncItems(sheet: Sheet): void {
    if (sheet.icons === this.iconsArray && sheet.notes === this.notesArray) return;
    const seen = new Set<string>();
    if (sheet.icons !== this.iconsArray) {
      sheet.icons.forEach((icon, i) => {
        seen.add(icon.id);
        const old = this.itemEntries.get(icon.id);
        if (old && old.kind === 'icon' && old.icon === icon) {
          old.order = i;
          return;
        }
        const bounds = iconBounds(icon);
        this.itemEntries.set(icon.id, { kind: 'icon', icon, bounds, order: i });
        this.items.set(icon.id, bounds);
      });
    } else for (const icon of sheet.icons) seen.add(icon.id);
    if (sheet.notes !== this.notesArray) {
      sheet.notes.forEach((note, i) => {
        seen.add(note.id);
        const old = this.itemEntries.get(note.id);
        if (old && old.kind === 'note' && old.note === note) {
          old.order = i;
          return;
        }
        const bounds = noteBounds(note, this.measure);
        this.itemEntries.set(note.id, { kind: 'note', note, bounds, order: i });
        this.items.set(note.id, bounds);
      });
    } else for (const note of sheet.notes) seen.add(note.id);
    this.iconsArray = sheet.icons;
    this.notesArray = sheet.notes;
    for (const id of [...this.itemEntries.keys()]) {
      if (!seen.has(id)) {
        this.itemEntries.delete(id);
        this.items.delete(id);
      }
    }
  }

  /** An icon or note with its bounds, or undefined. */
  item(id: string): ItemEntry | undefined {
    return this.itemEntries.get(id);
  }

  isItem(id: string): boolean {
    return this.itemEntries.has(id);
  }

  isIcon(id: string): boolean {
    return this.itemEntries.get(id)?.kind === 'icon';
  }

  isNote(id: string): boolean {
    return this.itemEntries.get(id)?.kind === 'note';
  }

  /** Shown icons and notes touching `rect`, in drawing order (icons below notes). */
  itemsIn(rect: Rect): ItemEntry[] {
    return this.items
      .query(rect)
      .filter((id) => this.isVisible(id))
      .map((id) => this.itemEntries.get(id)!)
      .sort((a, b) => this.itemZ(a) - this.itemZ(b));
  }

  /** The topmost pickable icon or note under the point (within `tolerance`), or null. */
  itemAt(p: Vec, tolerance = 0): ItemEntry | null {
    let best: ItemEntry | null = null;
    for (const id of this.items.query({ x: p.x - tolerance, y: p.y - tolerance, width: tolerance * 2, height: tolerance * 2 })) {
      if (!this.isPickable(id)) continue;
      const e = this.itemEntries.get(id)!;
      if (!best || this.itemZ(e) > this.itemZ(best)) best = e;
    }
    return best;
  }

  /** Pickable icons and notes whose bounds touch `rect`. */
  itemsTouching(rect: Rect): ItemEntry[] {
    return this.items
      .query(rect)
      .filter((id) => this.isPickable(id))
      .map((id) => this.itemEntries.get(id)!);
  }

  private itemZ(e: ItemEntry): number {
    const layerId = e.kind === 'icon' ? e.icon.layerId : e.note.layerId;
    return (e.kind === 'note' ? 1e12 : 0) + (this.layerRank.get(layerId) ?? 0) * 1e6 + e.order;
  }

  /**
   * Requirement tethers: a line from each locked door or gate to every icon
   * that gives what it needs. Worked out again only when doors, rooms or
   * icons change.
   */
  tethers(): readonly Tether[] {
    const c = this.tetherCache;
    if (c && c.doors === this.doorsArray && c.rooms === this.doorRoomsArray && c.icons === this.iconsArray) return c.list;
    const givers = new Map<string, Icon[]>();
    for (const e of this.itemEntries.values()) {
      if (e.kind !== 'icon' || !e.icon.givesRequirementId) continue;
      const list = givers.get(e.icon.givesRequirementId);
      if (list) list.push(e.icon);
      else givers.set(e.icon.givesRequirementId, [e.icon]);
    }
    const list: Tether[] = [];
    for (const e of this.doorEntries.values()) {
      const d = e.door;
      if ((d.type !== 'locked' && d.type !== 'gate') || !d.requirementId) continue;
      const from = givers.get(d.requirementId);
      if (!from) continue;
      const a = { x: (e.seg.a.x + e.seg.b.x) / 2, y: (e.seg.a.y + e.seg.b.y) / 2 };
      for (const icon of from) list.push({ doorId: d.id, iconId: icon.id, requirementId: d.requirementId, a, b: { x: icon.x, y: icon.y } });
    }
    this.tetherCache = { doors: this.doorsArray, rooms: this.doorRoomsArray, icons: this.iconsArray, list };
    return list;
  }

  /** Icons on this sheet that give a requirement. */
  giversOf(requirementId: string): Icon[] {
    const out: Icon[] = [];
    for (const e of this.itemEntries.values()) if (e.kind === 'icon' && e.icon.givesRequirementId === requirementId) out.push(e.icon);
    return out;
  }

  /** Rooms with an item in their level (and not on the map) that gives a requirement. */
  levelGiversOf(requirementId: string): Room[] {
    return [...this.byId.values()].filter((r) => givenInLevel(r.level).has(requirementId));
  }

  /** Requirements that a locked door or gate on this sheet needs but no icon on it, or item in its levels, gives. */
  unsourcedRequirements(): string[] {
    const given = new Set<string>();
    for (const e of this.itemEntries.values()) if (e.kind === 'icon' && e.icon.givesRequirementId) given.add(e.icon.givesRequirementId);
    for (const r of this.byId.values()) for (const id of givenInLevel(r.level)) given.add(id);
    const out = new Set<string>();
    for (const e of this.doorEntries.values()) {
      const d = e.door;
      if ((d.type === 'locked' || d.type === 'gate') && d.requirementId && !given.has(d.requirementId)) out.add(d.requirementId);
    }
    return [...out];
  }

  /** Re-places doors whose object or owning room changed. */
  private syncDoors(sheet: Sheet): void {
    if (sheet.doors === this.doorsArray && sheet.rooms === this.doorRoomsArray) return;
    this.doorsArray = sheet.doors;
    this.doorRoomsArray = sheet.rooms;
    const seen = new Set<string>();
    this.doorOrder.clear();
    sheet.doors.forEach((door, i) => {
      seen.add(door.id);
      this.doorOrder.set(door.id, i);
      const room = this.byId.get(door.roomId);
      const old = this.doorEntries.get(door.id);
      if (old && old.door === door && old.room === room) return;
      const part = room?.parts.find((p) => p.id === door.partId);
      const seg = part ? doorSegment(door, part) : null;
      if (!room || !seg) {
        this.doorEntries.delete(door.id);
        this.doors.delete(door.id);
        return;
      }
      this.doorEntries.set(door.id, { door, room, seg, onWall: onOuterWall(room, door.partId, door.side, seg.from, seg.to) });
      this.doors.set(door.id, segmentRect(seg, 0.5));
    });
    for (const id of [...this.doorEntries.keys()]) {
      if (!seen.has(id)) {
        this.doorEntries.delete(id);
        this.doors.delete(id);
      }
    }
  }

  /** A door with where it sits on the map, or undefined. */
  door(id: string): DoorEntry | undefined {
    return this.doorEntries.get(id);
  }

  isDoor(id: string): boolean {
    return this.doorEntries.has(id);
  }

  /** Doors on shown layers whose room is shown, touching `rect`, in drawing order. */
  doorsIn(rect: Rect): DoorEntry[] {
    return this.doors
      .query(rect)
      .filter((id) => this.isVisible(id))
      .map((id) => this.doorEntries.get(id)!)
      .sort((a, b) => this.doorZ(a.door) - this.doorZ(b.door));
  }

  /** The topmost pickable door within `tolerance` of the point, or null. */
  doorAt(p: Vec, tolerance: number): DoorEntry | null {
    let best: DoorEntry | null = null;
    for (const id of this.doors.query({ x: p.x - tolerance, y: p.y - tolerance, width: tolerance * 2, height: tolerance * 2 })) {
      if (!this.isPickable(id)) continue;
      const e = this.doorEntries.get(id)!;
      const { seg } = e;
      const along = seg.axis === 'x' ? p.x : p.y;
      const across = seg.axis === 'x' ? p.y : p.x;
      if (along < seg.from - tolerance || along > seg.to + tolerance || Math.abs(across - seg.line) > tolerance) continue;
      if (!best || this.doorZ(e.door) > this.doorZ(best.door)) best = e;
    }
    return best;
  }

  /** Doors on a room's walls or leading into it. */
  doorsOfRoom(roomId: string): DoorEntry[] {
    const out: DoorEntry[] = [];
    for (const e of this.doorEntries.values()) if (e.door.roomId === roomId || e.door.toRoomId === roomId) out.push(e);
    return out;
  }

  /** Doors whose wall is no longer an outer wall of their room. */
  offWallDoors(): DoorEntry[] {
    return [...this.doorEntries.values()].filter((e) => !e.onWall);
  }

  private doorZ(door: Door): number {
    return (this.layerRank.get(door.layerId) ?? 0) * 1e6 + (this.doorOrder.get(door.id) ?? 0);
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

  /** False when the room's layer is hidden (for a door: its layer, or its room's layer). */
  isVisible(id: string): boolean {
    const room = this.byId.get(id);
    if (room) return this.layerById.get(room.layerId)?.visible !== false;
    const door = this.doorEntries.get(id);
    if (door) return this.layerById.get(door.door.layerId)?.visible !== false && this.isVisible(door.room.id);
    const item = this.itemEntries.get(id);
    if (!item) return false;
    const it = item.kind === 'icon' ? item.icon : item.note;
    // An item attached to a room is hidden with it.
    return this.layerById.get(it.layerId)?.visible !== false && (it.roomId === null || !this.byId.has(it.roomId) || this.isVisible(it.roomId));
  }

  /**
   * Whether a room or door can be clicked, selected or edited: it exists and
   * its layer is shown and unlocked (a door also needs its room to be shown).
   */
  isPickable(id: string): boolean {
    const room = this.byId.get(id);
    if (room) {
      const layer = this.layerById.get(room.layerId);
      return !layer || (layer.visible && !layer.locked);
    }
    const door = this.doorEntries.get(id);
    if (door) {
      const layer = this.layerById.get(door.door.layerId);
      return (!layer || (layer.visible && !layer.locked)) && this.isVisible(door.room.id);
    }
    const item = this.itemEntries.get(id);
    if (!item) return false;
    const layer = this.layerById.get(item.kind === 'icon' ? item.icon.layerId : item.note.layerId);
    return (!layer || (layer.visible && !layer.locked)) && this.isVisible(id);
  }

  /** Rooms (on any layer) whose bounds touch `rect`. */
  allRoomsIn(rect: Rect): Room[] {
    return this.rooms.query(rect).map((id) => this.byId.get(id)!);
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

  /** The topmost shown room containing the point (locked rooms count), or null. Icons and notes attach to it. */
  roomUnder(x: number, y: number): Room | null {
    let best: Room | null = null;
    let bestZ = -1;
    for (const id of this.rooms.query({ x, y, width: 0, height: 0 })) {
      if (!this.isVisible(id)) continue;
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

  /**
   * Walls shared by touching rooms near `rect`, each pair once, for themes
   * that draw walls between rooms. Rooms on hidden layers are left out.
   * Only rooms changed since the last call are worked out again.
   */
  wallsIn(rect: Rect): WallSegment[] {
    this.resolveWalls();
    const out: WallSegment[] = [];
    for (const id of this.rooms.query(rect)) {
      const pairs = this.wallPairs.get(id);
      if (!pairs || !this.isVisible(id)) continue;
      for (const [other, segs] of pairs) {
        // Each pair once: from the lower id, or from this room if the other is out of the query.
        if (other < id && this.rooms.boundsOf(other) && rectsTouch(this.rooms.boundsOf(other)!, rect)) continue;
        if (!this.isVisible(other)) continue;
        for (const s of segs) out.push(s);
      }
    }
    return out;
  }

  private resolveWalls(): void {
    if (this.wallsStale.size === 0) return;
    const stale = this.wallsStale;
    this.wallsStale = new Set();
    const done = new Set<string>();
    for (const id of stale) {
      done.add(id);
      const room = this.byId.get(id);
      const b = this.rooms.boundsOf(id);
      if (!room || !b) continue;
      for (const otherId of this.rooms.query(b)) {
        // A pair between two stale rooms is worked out once.
        if (otherId === id || done.has(otherId)) continue;
        const segs = sharedWalls(room, this.byId.get(otherId)!);
        if (segs.length === 0) continue;
        this.wallMapOf(id).set(otherId, segs);
        this.wallMapOf(otherId).set(id, segs);
      }
    }
  }

  private wallMapOf(id: string): Map<string, WallSegment[]> {
    let m = this.wallPairs.get(id);
    if (!m) this.wallPairs.set(id, (m = new Map()));
    return m;
  }

  private clearWalls(id: string): void {
    const others = this.wallPairs.get(id);
    if (!others) return;
    for (const o of others.keys()) {
      const m = this.wallPairs.get(o);
      if (!m) continue;
      m.delete(id);
      if (m.size === 0) this.wallPairs.delete(o);
    }
    this.wallPairs.delete(id);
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
    this.wallPairs.clear();
    this.wallsStale.clear();
    this.groups.clear();
    this.roomsArray = null;
    this.regionsArray = null;
    this.layersArray = null;
    this.doors.clear();
    this.doorEntries.clear();
    this.doorOrder.clear();
    this.doorsArray = null;
    this.doorRoomsArray = null;
    this.regionInfo = null;
    this.items.clear();
    this.itemEntries.clear();
    this.iconsArray = null;
    this.notesArray = null;
    this.tetherCache = null;
  }
}

const EMPTY: ReadonlySet<string> = new Set();

export interface DoorEntry {
  door: Door;
  /** The room whose wall the door is on. */
  room: Room;
  seg: DoorSegment;
  /** False when the door's wall is no longer an outer wall of its room (another part covers it). */
  onWall: boolean;
}

export type ItemEntry =
  | { kind: 'icon'; icon: Icon; bounds: Rect; order: number }
  | { kind: 'note'; note: Note; bounds: Rect; order: number };

const givenBy = new WeakMap<Level, ReadonlySet<string>>();
const NONE_GIVEN: ReadonlySet<string> = new Set();

/** The keys and abilities given by items that are only in a level. */
function givenInLevel(level: Level | null): ReadonlySet<string> {
  if (!level) return NONE_GIVEN;
  let out = givenBy.get(level);
  if (!out) givenBy.set(level, (out = new Set(level.elements.filter(isItem).flatMap((e) => e.givesRequirementId ?? []))));
  return out;
}

/** A line from a locked door or gate (its middle) to an icon that gives what it needs. */
export interface Tether {
  doorId: string;
  iconId: string;
  requirementId: string;
  a: Vec;
  b: Vec;
}

/** Whether a part's rectangle touches `r` (sharing an edge counts). */
function partTouches(part: Part, r: Rect): boolean {
  const b = partBounds(part);
  return b !== null && b.x <= r.x + r.width && b.x + b.width >= r.x && b.y <= r.y + r.height && b.y + b.height >= r.y;
}

function rectsTouch(a: Rect, b: Rect): boolean {
  return a.x <= b.x + b.width && a.x + a.width >= b.x && a.y <= b.y + b.height && a.y + a.height >= b.y;
}

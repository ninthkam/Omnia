import { compound, type Command } from '../commands/command';
import { patchCommand } from '../commands/patch';
import { sheetLens } from '../commands/settings';
import { syncAttachments } from '../geometry/attachments';
import { syncDoors } from '../geometry/doors';
import { onlyLevelsDiffer, syncLevels } from '../geometry/syncLevels';
import { syncWires } from '../geometry/syncWires';
import { History } from '../commands/history';
import { deepEqual } from '../model/equal';
import { deepFreeze } from '../model/freeze';
import { findSheet } from '../model/project';
import { roomContainsPoint, roomOverlapAreas } from '../model/rooms';
import type { MeasureText } from '../model/items';
import { isShape } from '../model/terrain';
import { levelContents } from '../model/levelContents';
import { levelOrigin, playerHeight, tileSize } from '../model/levels';
import type { MovingKind } from '../model/moving';
import type { ObstacleKind } from '../model/obstacles';
import { isPointed, pointsOf, type PointedElement } from '../model/points';
import type { GroundKind } from '../model/surfaces';
import type { Beat, Door, DoorType, IconKind, LevelElement, NoteKind, Project, Rect, Room, RouteElement, RouteKind, ShapeElement, Sheet, Side, TriggerKind, ZoneKind } from '../model/types';
import { showsInLevel } from './levelChanges';
import { LevelIndex, NO_ENDS, type WireEnds } from './levelIndex';
import { SheetIndex } from './sheetIndex';

type Listener = () => void;

/**
 * Where editing happens. On the map, clicking a grouped room picks the whole
 * group. Inside a group, rooms of that group are picked one by one. In part
 * editing, the parts of one room are picked, moved and resized. In a level,
 * the inside of one room fills the canvas; `from` is where it was opened.
 */
export type MapContext = { kind: 'map' } | { kind: 'group'; groupId: string } | { kind: 'parts'; roomId: string; groupId: string | null };
export type LevelContext = { kind: 'level'; roomId: string; from: MapContext };
export type EditContext = MapContext | LevelContext;

export interface DispatchOptions {
  /** Join the previous undo step (a held key repeating). */
  merge?: boolean;
  /**
   * Rooms this edit creates or changes. When the project blocks overlaps and
   * the edit would make any of them newly overlap another room, it is refused.
   */
  touched?: Iterable<string>;
  /** Selection to set if the edit is applied. */
  select?: Iterable<string>;
}

/** Widths of the round eraser, in tiles. */
export const ERASER_SIZES = { min: 0.5, max: 8 } as const;
const NOTHING: readonly LevelElement[] = [];
const NO_POINTS: ReadonlySet<number> = new Set();

/**
 * The one place the document changes. Tools and UI call `dispatch` (or the
 * preview methods during a gesture); everything else reads `displayDoc` and
 * subscribes for changes.
 *
 * A preview is a command shown live during a gesture (a drag, a slider
 * movement) but not yet recorded. `commitPreview` records it as one undo step.
 *
 * Session state that is not saved and not undoable also lives here: the
 * active sheet, the active layer for new rooms, and the selection. Each
 * sheet keeps its own selection, active layer and spatial index, so
 * switching sheets and back finds things as they were.
 */
export class Editor {
  private committed: Project;
  private history = new History();
  private preview: Command | null = null;
  private previewDoc: Project | null = null;
  private listeners = new Set<Listener>();
  private _selection: ReadonlySet<string> = new Set();
  private _partSelection: ReadonlySet<string> = new Set();
  private _elementSelection: ReadonlySet<string> = new Set();
  /** Selected points of the one selected shape. Only good while the shape has the same number of points. */
  private _points: { id: string; count: number; at: ReadonlySet<number> } | null = null;
  private _slopeCeiling = false;
  private _freehand = false;
  private _eraserSize = 2;
  private _ground: GroundKind = 'solid';
  private _itemKind: IconKind = 'collectible';
  private _movingKind: MovingKind = 'mover';
  private _obstacleKind: ObstacleKind = 'mine';
  private _mineToggle = false;
  private _windWay: Side = 'e';
  private _crusherWay: Side = 's';
  private _routeKind: RouteKind = 'intended';
  private _triggerKind: TriggerKind = 'lever';
  private _zoneKind: ZoneKind = 'follow';
  private outsideEnds: { rooms: unknown; doors: unknown; icons: unknown; layers: unknown; roomId: string; ends: WireEnds } | null = null;
  /** The selected beat of the one selected route. */
  private _beat: string | null = null;
  private _moverBody: 'platform' | 'block' = 'platform';
  private levels = new LevelIndex();
  private _context: EditContext = { kind: 'map' };
  private indexes = new Map<string, SheetIndex>();
  private measure: MeasureText | null = null;
  /** Selection, editing context and active layer of the sheets not shown. */
  private parked = new Map<string, { selection: ReadonlySet<string>; context: EditContext; layerId: string }>();
  private _notice: { text: string; at: number } | null = null;
  private _region: string | null = null;
  private _activeLayerId: string;
  private _doorType: DoorType = 'open';
  private _iconKind: IconKind = 'enemy';
  private _noteKind: NoteKind = 'label';

  private _activeSheetId: string;
  private _generation = 0;

  constructor(doc: Project) {
    this.committed = deepFreeze(doc);
    this._activeSheetId = doc.sheets[0]!.id;
    this._activeLayerId = defaultLayerId(doc.sheets[0]!);
  }

  /** The sheet being shown and edited. */
  get activeSheetId(): string {
    return this._activeSheetId;
  }

  /**
   * Shows another sheet. The current sheet's selection, editing context and
   * active layer are kept for when it is shown again. Any live preview is
   * dropped.
   */
  setActiveSheet(id: string): void {
    if (id === this._activeSheetId || !this.displayDoc.sheets.some((s) => s.id === id)) return;
    this.clearPreview();
    this.switchTo(id);
    this.emit();
  }

  private switchTo(id: string): void {
    this.leaveLevel();
    this.parked.set(this._activeSheetId, { selection: this._selection, context: this._context, layerId: this._activeLayerId });
    this._activeSheetId = id;
    const back = this.parked.get(id);
    this.parked.delete(id);
    this._selection = back?.selection ?? new Set();
    this._context = back?.context ?? { kind: 'map' };
    this._activeLayerId = back?.layerId ?? defaultLayerId(findSheet(this.committed, id));
    this._partSelection = new Set();
    this._region = null;
    this.pruneSelection();
  }

  /** Measures label text; every sheet's index uses it for label bounds. */
  setTextMeasure(fn: MeasureText): void {
    this.measure = fn;
    for (const index of this.indexes.values()) index.setTextMeasure(fn);
  }

  /** The spatial index kept for a sheet (made on first use). */
  private indexFor(sheetId: string): SheetIndex {
    let index = this.indexes.get(sheetId);
    if (!index) {
      index = new SheetIndex();
      if (this.measure) index.setTextMeasure(this.measure);
      this.indexes.set(sheetId, index);
    }
    return index;
  }

  /** The icon the Icon tool places (session state). */
  get iconKind(): IconKind {
    return this._iconKind;
  }

  set iconKind(k: IconKind) {
    if (k === this._iconKind) return;
    this._iconKind = k;
    this.emit();
  }

  /** What the Text tool makes: a label or a sticky note (session state). */
  get noteKind(): NoteKind {
    return this._noteKind;
  }

  set noteKind(k: NoteKind) {
    if (k === this._noteKind) return;
    this._noteKind = k;
    this.emit();
  }

  /** Whether the Slope tool draws sloped ceilings rather than floors (session state). */
  get slopeCeiling(): boolean {
    return this._slopeCeiling;
  }

  set slopeCeiling(v: boolean) {
    if (v === this._slopeCeiling) return;
    this._slopeCeiling = v;
    this.emit();
  }

  /** Whether terrain is drawn by hand rather than on the tiles (session state). It never changes what is already there. */
  get freehand(): boolean {
    return this._freehand;
  }

  set freehand(v: boolean) {
    if (v === this._freehand) return;
    this._freehand = v;
    this.emit();
  }

  /** Width of the round eraser, in tiles (session state). */
  get eraserSize(): number {
    return this._eraserSize;
  }

  set eraserSize(v: number) {
    const size = Math.max(ERASER_SIZES.min, Math.min(ERASER_SIZES.max, v));
    if (size === this._eraserSize || !Number.isFinite(size)) return;
    this._eraserSize = size;
    this.emit();
  }

  /** What the Ground and Platform tools draw with (session state). */
  get ground(): GroundKind {
    return this._ground;
  }

  set ground(k: GroundKind) {
    if (k === this._ground) return;
    this._ground = k;
    this.emit();
  }

  /** What the Item tool places in a level (session state). */
  get itemKind(): IconKind {
    return this._itemKind;
  }

  set itemKind(k: IconKind) {
    if (k === this._itemKind) return;
    this._itemKind = k;
    this.emit();
  }

  /** The kind of route the Route tool draws next (session state). */
  get routeKind(): RouteKind {
    return this._routeKind;
  }

  set routeKind(k: RouteKind) {
    if (k === this._routeKind) return;
    this._routeKind = k;
    this.emit();
  }

  /** The trigger the Logic tool places next (session state). */
  get triggerKind(): TriggerKind {
    return this._triggerKind;
  }

  set triggerKind(k: TriggerKind) {
    if (k === this._triggerKind) return;
    this._triggerKind = k;
    this.emit();
  }

  /** What the Camera tool makes. */
  get zoneKind(): ZoneKind {
    return this._zoneKind;
  }

  set zoneKind(k: ZoneKind) {
    if (k === this._zoneKind) return;
    this._zoneKind = k;
    this.emit();
  }

  /** What the Moving things tool draws (session state). */
  get movingKind(): MovingKind {
    return this._movingKind;
  }

  set movingKind(k: MovingKind) {
    if (k === this._movingKind) return;
    this._movingKind = k;
    this.emit();
  }

  /** What the Obstacles tool draws, whether a new mine arms when it is touched, and which way new wind blows and a new crusher faces (session state). */
  get obstacleKind(): ObstacleKind {
    return this._obstacleKind;
  }

  set obstacleKind(k: ObstacleKind) {
    if (k === this._obstacleKind) return;
    this._obstacleKind = k;
    this.emit();
  }

  get mineToggle(): boolean {
    return this._mineToggle;
  }

  set mineToggle(v: boolean) {
    if (v === this._mineToggle) return;
    this._mineToggle = v;
    this.emit();
  }

  get windWay(): Side {
    return this._windWay;
  }

  set windWay(v: Side) {
    if (v === this._windWay) return;
    this._windWay = v;
    this.emit();
  }

  get crusherWay(): Side {
    return this._crusherWay;
  }

  set crusherWay(v: Side) {
    if (v === this._crusherWay) return;
    this._crusherWay = v;
    this.emit();
  }

  /** What a new mover is: a thin platform or a block (session state). */
  get moverBody(): 'platform' | 'block' {
    return this._moverBody;
  }

  set moverBody(v: 'platform' | 'block') {
    if (v === this._moverBody) return;
    this._moverBody = v;
    this.emit();
  }

  /** The type the Door tool places (session state). */
  get doorType(): DoorType {
    return this._doorType;
  }

  set doorType(t: DoorType) {
    if (t === this._doorType) return;
    this._doorType = t;
    this.emit();
  }

  /** The layer new rooms go on. Falls back to a default if that layer was deleted. */
  get activeLayerId(): string {
    const sheet = this.activeSheet;
    if (!sheet.layers.some((l) => l.id === this._activeLayerId)) this._activeLayerId = defaultLayerId(sheet);
    return this._activeLayerId;
  }

  set activeLayerId(id: string) {
    if (id === this._activeLayerId) return;
    this._activeLayerId = id;
    this.emit();
  }

  // ----------------------------------------------------------- reading --

  /** The last committed document (what undo and saving work from). */
  get doc(): Project {
    return this.committed;
  }

  /** What should be shown: the committed document plus any live preview. */
  get displayDoc(): Project {
    return this.previewDoc ?? this.committed;
  }

  get activeSheet(): Sheet {
    return findSheet(this.displayDoc, this.activeSheetId);
  }

  /** Spatial index and overlaps for the displayed sheet. */
  get index(): SheetIndex {
    return this.indexFor(this._activeSheetId).sync(this.activeSheet);
  }

  /** Spatial index of what is drawn in the open level (empty on the map). */
  get levelIndex(): LevelIndex {
    return this.levels.sync(this.levelContents, playerHeight(this.displayDoc.settings), this.measure ?? undefined, this.wireEnds);
  }

  /** What wires in the open level can lead to besides what is in it: the room's doors, and its icons on hidden layers (whose wires are hidden too). The same object until one of them changes. */
  get wireEnds(): WireEnds {
    const { rooms, doors, icons, layers } = this.activeSheet;
    const room = this.levelRoomId === null ? undefined : this.index.room(this.levelRoomId);
    if (!room) return NO_ENDS;
    const was = this.outsideEnds;
    if (was && was.roomId === room.id && was.rooms === rooms && was.doors === doors && was.icons === icons && was.layers === layers) return was.ends;
    const ends = this.wireEndsOf(room);
    const kept = was?.roomId === room.id && deepEqual(was.ends, ends) ? was.ends : ends;
    this.outsideEnds = { rooms, doors, icons, layers, roomId: room.id, ends: kept };
    return kept;
  }

  /** The same for any room. */
  wireEndsOf(room: Room): WireEnds {
    const { icons, layers } = this.activeSheet;
    const o = levelOrigin(room);
    const shown = new Map(layers.map((l) => [l.id, l.visible]));
    return {
      doors: this.index.doorsOfRoom(room.id).map(({ door, seg }) => ({ id: door.id, a: { x: seg.a.x - o.x, y: seg.a.y - o.y }, b: { x: seg.b.x - o.x, y: seg.b.y - o.y } })),
      hidden: icons.filter((i) => i.roomId === room.id && shown.get(i.layerId) === false).map((i) => i.id),
    };
  }

  /** Everything in the open level, with the room's map icons (nothing on the map). */
  get levelContents(): readonly LevelElement[] {
    const room = this.levelRoomId === null ? undefined : this.index.room(this.levelRoomId);
    return room ? levelContents(room, this.activeSheet, tileSize(this.displayDoc.settings)) : NOTHING;
  }

  get hasPreview(): boolean {
    return this.preview !== null;
  }

  get selection(): ReadonlySet<string> {
    return this._selection;
  }

  /** Short message for the status bar (for example an edit that was blocked). */
  get notice(): string | null {
    if (this._notice && performance.now() - this._notice.at < 4000) return this._notice.text;
    return null;
  }

  // ----------------------------------------------------------- editing --

  /**
   * Applies and records a command. Returns false if nothing was recorded
   * (no command, or the edit was blocked because it would overlap rooms).
   */
  dispatch(command: Command | null, opts: DispatchOptions = {}): boolean {
    let next: Project | null = null;
    if (command && command === this.preview) {
      next = this.previewDoc!;
    } else if (command) {
      ({ command, next } = this.withSync(command));
    }
    this.clearPreview();
    if (!command || !next || next === this.committed) {
      this.emit();
      return false;
    }
    if (opts.touched && this.blockedByOverlap(this.committed, next, opts.touched)) {
      this.say('Blocked: rooms would overlap (overlaps are set to Block)');
      this.emit();
      return false;
    }
    this.history.record(command, opts.merge);
    const before = this.committed;
    this.committed = deepFreeze(next);
    this.followSheets(before, false);
    if (opts.select) this._selection = new Set(opts.select);
    this.pruneSelection();
    this.emit();
    return true;
  }

  /** Shows a command live without recording it. Pass null to clear. */
  setPreview(command: Command | null): void {
    if (command) {
      const wrapped = this.withSync(command);
      this.preview = wrapped.command;
      this.previewDoc = deepFreeze(wrapped.next);
    } else {
      this.preview = null;
      this.previewDoc = null;
    }
    this.emit();
  }

  /**
   * Runs a command and, in the same undo step, keeps doors, icons and notes
   * in step with the rooms: doors follow their part, are refitted on resize,
   * are deleted with their room, and have their connection worked out again;
   * icons and notes move with their room, are attached to the room they are
   * dropped in, and are deleted with their room. Levels move with their room,
   * and wires in them go when either of their ends does.
   */
  private withSync(command: Command): { command: Command; next: Project } {
    const base = this.committed;
    let next = command.apply(base);
    const fixes: Command[] = [];
    for (const original of next.sheets) {
      const before = base.sheets.find((s) => s.id === original.id) ?? null;
      if (before && before.rooms === original.rooms && before.doors === original.doors && before.icons === original.icons && before.notes === original.notes) continue;
      // Drawing in a level moves no room, so no door or level has to follow.
      const still = !!before && before.doors === original.doors && onlyLevelsDiffer(before.rooms, original.rooms);
      const wires = () => {
        const rooms = syncWires(before, findSheet(next, original.id));
        const fix = rooms && patchCommand(command.label, sheetLens(original.id), next, { rooms });
        if (!fix) return;
        fixes.push(fix);
        next = fix.apply(next);
      };
      if (still && before.icons === original.icons && before.notes === original.notes) {
        wires();
        continue;
      }
      const rooms = before && !still && syncLevels(before, original);
      if (rooms) {
        const fix = patchCommand(command.label, sheetLens(original.id), next, { rooms });
        if (fix) {
          fixes.push(fix);
          next = fix.apply(next);
        }
      }
      // On the active sheet, use the shared spatial index (it updates incrementally).
      const active = original.id === this.activeSheetId;
      const sheetNow = () => findSheet(next, original.id);
      const index = this.indexFor(original.id);
      const nearby = active ? (r: Rect) => index.sync(sheetNow()).allRoomsIn(r) : undefined;
      // Doors on unchanged rooms are where they were, so the index finds exits near the rooms that changed.
      const doorsNear = active ? (r: Rect) => index.sync(sheetNow()).doors.query(r) : undefined;
      const doors: Door[] | null = still ? null : syncDoors(before, sheetNow(), next.settings.doorResize, nearby, doorsNear);
      if (doors) {
        const fix = patchCommand(command.label, sheetLens(original.id), next, { doors });
        if (fix) {
          fixes.push(fix);
          next = fix.apply(next);
        }
      }
      const roomAt = active
        ? (x: number, y: number) => index.sync(sheetNow()).roomUnder(x, y)
        : (x: number, y: number) => [...sheetNow().rooms].reverse().find((r) => roomContainsPoint(r, x, y)) ?? null;
      const items = syncAttachments(before, sheetNow(), roomAt);
      if (items) {
        const fix = patchCommand(command.label, sheetLens(original.id), next, items);
        if (fix) {
          fixes.push(fix);
          next = fix.apply(next);
        }
      }
      wires();
    }
    return fixes.length ? { command: compound(command.label, [command, ...fixes]), next } : { command, next };
  }

  /** Records the current preview as one undo step. */
  commitPreview(opts: DispatchOptions = {}): boolean {
    return this.dispatch(this.preview, opts);
  }

  cancelPreview(): void {
    if (!this.preview) return;
    this.clearPreview();
    this.emit();
  }

  /** Whether applying the current preview would be refused for overlapping. */
  previewBlocked(touched: Iterable<string>): boolean {
    return this.previewDoc !== null && this.blockedByOverlap(this.committed, this.previewDoc, touched);
  }

  undo(): void {
    this.clearPreview();
    const before = this.committed;
    const label = this.history.undoLabel;
    this.committed = deepFreeze(this.history.undo(this.committed));
    this.showChange(before, `undid “${label}”`);
    this.followSheets(before, true);
    this.pruneSelection();
    this.emit();
  }

  redo(): void {
    this.clearPreview();
    const before = this.committed;
    const label = this.history.redoLabel;
    this.committed = deepFreeze(this.history.redo(this.committed));
    this.showChange(before, `redid “${label}”`);
    this.followSheets(before, true);
    this.pruneSelection();
    this.emit();
  }

  /** After an undo or redo inside a level: back to the map if the change cannot be seen from the level. */
  private showChange(before: Project, what: string): void {
    const c = this._context;
    if (c.kind !== 'level' || before === this.committed || showsInLevel(before, this.committed, c.roomId)) return;
    this.leaveLevel();
    this.say(`Back on the map: ${what}`);
  }

  /**
   * After the document changes: if the shown sheet is gone, show its
   * neighbour; after an undo or redo that changed only other sheets, show
   * the sheet it changed, so the change is never out of sight. Indexes of
   * deleted sheets are dropped.
   */
  private followSheets(before: Project, history: boolean): void {
    const after = this.committed;
    if (before.sheets === after.sheets) return;
    const ids = new Set(after.sheets.map((s) => s.id));
    for (const id of this.indexes.keys()) if (!ids.has(id)) this.indexes.delete(id);
    for (const id of this.parked.keys()) if (!ids.has(id)) this.parked.delete(id);
    if (!ids.has(this._activeSheetId)) {
      const at = before.sheets.findIndex((s) => s.id === this._activeSheetId);
      const next = after.sheets[Math.min(Math.max(at, 0), after.sheets.length - 1)]!;
      this.parked.delete(this._activeSheetId);
      this._activeSheetId = next.id;
      const back = this.parked.get(next.id);
      this.parked.delete(next.id);
      this._selection = back?.selection ?? new Set();
      this._context = back?.context ?? { kind: 'map' };
      this._activeLayerId = back?.layerId ?? defaultLayerId(next);
      this._partSelection = new Set();
      return;
    }
    if (!history) return;
    const shown = (d: Project) => d.sheets.find((s) => s.id === this._activeSheetId);
    if (shown(before) !== shown(after)) return;
    const changed = after.sheets.find((s) => before.sheets.find((b) => b.id === s.id) !== s);
    if (changed) this.switchTo(changed.id);
  }

  get canUndo(): boolean {
    return this.history.canUndo;
  }

  get canRedo(): boolean {
    return this.history.canRedo;
  }

  get undoLabel(): string | null {
    return this.history.undoLabel;
  }

  get redoLabel(): string | null {
    return this.history.redoLabel;
  }

  get undoDepth(): number {
    return this.history.undoDepth;
  }

  /** Goes up by one each time the whole document is replaced (New, Open, Recover). */
  get generation(): number {
    return this._generation;
  }

  /** Replaces the whole document (opening a file). History starts fresh. */
  replaceDocument(doc: Project): void {
    this._generation++;
    this.clearPreview();
    this.history.clear();
    this.committed = deepFreeze(doc);
    this.indexes.clear();
    this.parked.clear();
    this._activeSheetId = doc.sheets[0]!.id;
    this._activeLayerId = defaultLayerId(doc.sheets[0]!);
    this._region = null;
    this._selection = new Set();
    this._partSelection = new Set();
    this._elementSelection = new Set();
    this._context = { kind: 'map' };
    this.emit();
  }

  // ----------------------------------------------------------- context --

  get context(): EditContext {
    return this._context;
  }

  /** Selected part ids while editing a room's parts. */
  get partSelection(): ReadonlySet<string> {
    return this._partSelection;
  }

  enterGroup(groupId: string, select: Iterable<string> = []): void {
    this._context = { kind: 'group', groupId };
    this._selection = new Set(select);
    this._partSelection = new Set();
    this.emit();
  }

  enterParts(roomId: string, select: Iterable<string> = []): void {
    const groupId = this._context.kind === 'group' ? this._context.groupId : null;
    this._context = { kind: 'parts', roomId, groupId };
    this._selection = new Set([roomId]);
    this._partSelection = new Set(select);
    this.emit();
  }

  /** Selected pieces of terrain in the open level. */
  get elementSelection(): ReadonlySet<string> {
    return this._elementSelection;
  }

  setElementSelection(ids: Iterable<string>): void {
    const next = new Set(ids);
    if (sameSet(next, this._elementSelection)) return;
    this._elementSelection = next;
    this._points = null;
    this._beat = null;
    this.emit();
  }

  /** The selected thing, if exactly one is selected and it has points to edit: a shape, a path or an arrow. */
  get selectedPointed(): PointedElement | null {
    if (this._elementSelection.size !== 1) return null;
    const e = this.levelIndex.element(this._elementSelection.values().next().value as string);
    return e && isPointed(e) ? e : null;
  }

  /** The same, only if it is a shape. */
  get selectedShape(): ShapeElement | null {
    const e = this.selectedPointed;
    return e && isShape(e) ? e : null;
  }

  /** Numbers of the selected points of the selected shape, path or arrow. */
  get pointSelection(): ReadonlySet<number> {
    const p = this._points;
    const e = p && this.selectedPointed;
    return e && e.id === p.id && pointsOf(e).length === p.count ? p.at : NO_POINTS;
  }

  setPointSelection(at: Iterable<number>): void {
    const e = this.selectedPointed;
    const next = new Set(at);
    if (!e || (next.size === 0 && this.pointSelection.size === 0)) return;
    this._beat = null;
    this._points = next.size ? { id: e.id, count: pointsOf(e).length, at: next } : null;
    this.emit();
  }

  /** The selected beat, with its route. */
  get selectedBeat(): { route: RouteElement; beat: Beat } | null {
    const route = this._beat === null ? null : this.selectedPointed;
    const beat = route?.type === 'route' && route.beats.find((b) => b.id === this._beat);
    return beat ? { route, beat } : null;
  }

  /** Selects a beat of the selected route, or none. */
  selectBeat(id: string | null): void {
    if (id === this._beat) return;
    this._beat = id;
    if (id !== null) this._points = null;
    this.emit();
  }

  /** The room whose level is open, or null on the map. */
  get levelRoomId(): string | null {
    return this._context.kind === 'level' ? this._context.roomId : null;
  }

  /** Opens the level inside a room. This only changes what is shown: it is never an edit. */
  openLevel(roomId: string): void {
    if (this._context.kind === 'level' || !this.index.room(roomId)) return;
    this.clearPreview();
    this._context = { kind: 'level', roomId, from: this._context };
    this._selection = new Set([roomId]);
    this._partSelection = new Set();
    this._region = null;
    this.emit();
  }

  /** From an open level straight to the one inside another room. Esc then goes back to the map, or to the group both rooms are in. */
  switchLevel(roomId: string): void {
    const c = this._context;
    const room = this.index.room(roomId);
    if (c.kind !== 'level' || c.roomId === roomId || !room) return;
    this.clearPreview();
    this.leaveLevel();
    const from: MapContext = c.from.kind === 'group' && room.groupId === c.from.groupId ? c.from : { kind: 'map' };
    this._context = { kind: 'level', roomId, from };
    this._selection = new Set([roomId]);
    this._points = null;
    this._beat = null;
    this.emit();
  }

  /** From a level back to where it was opened, with its room selected. */
  private leaveLevel(): void {
    const c = this._context;
    if (c.kind !== 'level') return;
    this._context = c.from;
    this._selection = new Set([c.roomId]);
    this._partSelection = new Set();
    this._elementSelection = new Set();
  }

  /** Steps out one step: level -> where it was opened; parts -> group (if the room is in one) -> map. Returns false at the top. */
  exitContext(): boolean {
    const c = this._context;
    if (c.kind === 'map') return false;
    if (c.kind === 'level') {
      this.clearPreview();
      this.leaveLevel();
      this.emit();
      return true;
    }
    if (c.kind === 'parts') {
      this._context = c.groupId ? { kind: 'group', groupId: c.groupId } : { kind: 'map' };
      this._selection = new Set([c.roomId]);
    } else {
      const members = this.index.groupMembers(c.groupId);
      this._context = { kind: 'map' };
      this._selection = new Set(members);
    }
    this._partSelection = new Set();
    this.emit();
    return true;
  }

  /** Back to the map, leaving any group or part editing. */
  resetContext(): void {
    if (this._context.kind === 'map') return;
    this.resetContextSilently();
    this.emit();
  }

  private resetContextSilently(): void {
    this._context = { kind: 'map' };
    this._partSelection = new Set();
  }

  setPartSelection(ids: Iterable<string>): void {
    const next = new Set(ids);
    if (sameSet(next, this._partSelection)) return;
    this._partSelection = next;
    this.emit();
  }

  // --------------------------------------------------------- selection --

  setSelection(ids: Iterable<string>): void {
    const next = new Set(ids);
    if (sameSet(next, this._selection) && (next.size === 0 || this._region === null)) return;
    this._selection = next;
    if (next.size > 0) this._region = null;
    this.emit();
  }

  /** The region picked in the outliner (shown in the inspector), or null. Picking a region clears the room selection. */
  get selectedRegionId(): string | null {
    return this._region;
  }

  selectRegion(id: string | null): void {
    if (id === this._region && (id === null || this._selection.size === 0)) return;
    this._region = id;
    if (id !== null) {
      this._selection = new Set();
      this.resetContextSilently();
    }
    this.emit();
  }

  /** Selected rooms that exist on the active sheet, in drawing order. */
  get selectedRooms() {
    const sheet = findSheet(this.committed, this.activeSheetId);
    return sheet.rooms.filter((r) => this._selection.has(r.id));
  }

  say(text: string): void {
    this._notice = { text, at: performance.now() };
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  // ----------------------------------------------------------- private --

  /**
   * With overlaps set to Block, refuses an edit that makes a touched room
   * overlap a room it did not overlap before. Existing overlaps never block,
   * so a room can always be moved out of one.
   */
  private blockedByOverlap(before: Project, after: Project, touched: Iterable<string>): boolean {
    if (after.settings.overlapPolicy !== 'block') return false;
    // The shared index updates incrementally, so syncing it to `after` is cheap.
    const index = this.indexFor(this._activeSheetId).sync(findSheet(after, this._activeSheetId));
    let beforeById: Map<string, Room> | null = null;
    for (const id of touched) {
      for (const otherId of index.overlapsOf(id)) {
        beforeById ??= new Map(findSheet(before, this.activeSheetId).rooms.map((r) => [r.id, r]));
        const a = beforeById.get(id);
        const b = beforeById.get(otherId);
        if (!a || !b || a.layerId !== b.layerId || roomOverlapAreas(a, b).length === 0) return true;
      }
    }
    return false;
  }

  /** After an edit, undo or redo: forget selections and contexts that no longer exist. */
  private pruneSelection(): void {
    const index = this.index;
    // A level closes when its room is gone.
    if (this._context.kind === 'level' && !index.room(this._context.roomId)) this._context = this._context.from;
    if (this._elementSelection.size > 0) {
      const level = this.levelIndex;
      const kept = [...this._elementSelection].filter((id) => level.element(id));
      if (kept.length !== this._elementSelection.size) this._elementSelection = new Set(kept);
    }
    const c = this._context;
    if (this._region !== null && !index.region(this._region)) this._region = null;
    if (c.kind === 'parts') {
      const room = index.room(c.roomId);
      if (!room || !index.isPickable(c.roomId)) {
        this._context = { kind: 'map' };
        this._partSelection = new Set();
      } else {
        const partIds = new Set(room.parts.map((p) => p.id));
        const keptParts = [...this._partSelection].filter((id) => partIds.has(id));
        if (keptParts.length !== this._partSelection.size) this._partSelection = new Set(keptParts);
      }
    } else if (c.kind === 'group' && index.groupMembers(c.groupId).length === 0) {
      this._context = { kind: 'map' };
    }
    if (this._selection.size === 0) return;
    // Rooms that were deleted, or whose layer was hidden or locked, drop out.
    const kept = [...this._selection].filter((id) => index.isPickable(id));
    if (kept.length !== this._selection.size) this._selection = new Set(kept);
  }

  private clearPreview(): void {
    this.preview = null;
    this.previewDoc = null;
  }

  private emit(): void {
    for (const l of this.listeners) l();
  }
}

/** New rooms go on the layer named "Rooms", or the first layer. */
function defaultLayerId(sheet: Sheet): string {
  return (sheet.layers.find((l) => l.name === 'Rooms') ?? sheet.layers[0])!.id;
}

function sameSet(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  if (a.size !== b.size) return false;
  for (const x of a) if (!b.has(x)) return false;
  return true;
}

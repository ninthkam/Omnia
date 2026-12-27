import type { Editor } from '../editor/editor';
import type { PrefsStore } from '../editor/prefs';
import { inflateRect, rectContains } from '../geometry/rect';
import { isSnapActive, snapPoint, snapStep, snapValue } from '../geometry/snap';
import { alignmentGuides, nearestGaps, smartSnap, type Gap, type Guide, type Probes } from '../geometry/smartSnap';
import { cameraSize, clampTilesPerCell, levelOrigin, playerHeight, tileSize } from '../model/levels';
import { isSingleRect, partBounds, roomBounds, unionRects } from '../model/rooms';
import { IS_MAC, isModKey, isTypingTarget } from '../input/platform';
import { classifyWheel, wheelPixels, zoomFactor, type WheelAction } from '../input/wheel';
import type { ArcElement, CalloutElement, Note, Rect, Room, Vec } from '../model/types';
import type { MeasureText } from '../model/items';
import { frameTabRect, renderScene, screenFrameLabel, screenFrameRect, type RenderResult } from '../render/renderer';
import type { TerrainScene } from '../render/terrain';
import { inRoom, joinedRooms, NeighbourLevels } from '../editor/neighbours';
import { renderLevel } from '../render/level';
import { drawReach } from '../render/reach';
import { MapTrails } from '../render/mapTrails';
import { drawTrails, type TrailScene } from '../render/trails';
import { getTheme } from '../themes';
import { DoorTool } from '../tools/doorTool';
import { IconTool } from '../tools/iconTool';
import { TextTool } from '../tools/textTool';
import { createTextMeasure, type IconGhost } from '../render/items';
import { calloutJob, noteJob } from './textJobs';
import { TextOverlay, type TextJob } from './textOverlay';
import { RoomTool } from '../tools/roomTool';
import { BlockTool } from '../tools/level/blockTool';
import { EraserTool } from '../tools/level/eraserTool';
import { LevelSelectTool } from '../tools/level/levelSelectTool';
import { PlatformTool } from '../tools/level/platformTool';
import { SlopeTool } from '../tools/level/slopeTool';
import { boxOf, drawsFree, snapCorner, tileAt, toWorldRect } from '../tools/level/tiles';
import { EitherTool } from '../tools/level/eitherTool';
import { ArcTool, CalloutTool, RouteTool } from '../tools/level/markupTools';
import { MovingTool } from '../tools/level/movingTool';
import { ObstacleTool } from '../tools/level/obstacleTool';
import { CameraTool } from '../tools/level/cameraTool';
import { LogicTool } from '../tools/level/logicTool';
import { FigureTool, ItemTool } from '../tools/level/placeTools';
import { PencilTool } from '../tools/level/pencilTool';
import { RoundEraserTool } from '../tools/level/roundEraserTool';
import type { DoorGhost } from '../render/doors';
import { SelectTool } from '../tools/selectTool';
import type { HandleTarget, LevelFrame, LevelToolId, MapToolId, SnapExclude, Tool, ToolHost, ToolId, ToolPointer } from '../tools/tool';
import { arcText, isArc, markupBounds } from '../model/markup';
import { JumpChecks } from './jumpChecks';
import { isOverlay, isTrigger, triggerKind } from '../model/logic';
import type { TriggerGhost, WireDraft } from '../render/logic';
import { isMoving } from '../model/moving';
import { handleBox } from '../model/points';
import { isTrace } from '../model/photos';
import { PhotoCache } from './photoCache';
import { PlayMode, type PlayHost } from './playMode';
import { isPlatform } from '../model/terrain';
import type { HandleId } from '../geometry/handles';
import { centreOn, fitRect, panBy, screenToWorld, visibleWorldRect, worldToScreen, zoomAt, type Camera } from './camera';

const FRAME_GRAB_PX = 6;
/** How clear trails in the level next door are, beside those in the open one. */
const NEXT_DOOR = 0.6;
/** How close (screen px) an edge must come to another room's edge to snap to it. */
const SMART_SNAP_PX = 6;
/** Room left round a level when it is fitted to the window, for the labels at its openings. */
const LEVEL_PADDING = { x: 160, y: 84 };
/** A fitted level is not magnified past this many screen pixels a tile. */
const LEVEL_MAX_TILE_PX = 64;
const WHEEL_GESTURE_MS = 220;
const STATS_SIZE = 600;

export interface ViewInfo {
  camera: Camera;
  /** Pointer position in map units (snapped when snapping is active), or null when off-canvas. */
  pointer: Vec | null;
  snapActive: boolean;
  tool: ToolId;
}

/** Handles for things with no height to change. */
const CORNERS: readonly HandleId[] = ['nw', 'ne', 'se', 'sw'];
const SIDEWAYS: readonly HandleId[] = ['e', 'w'];
const ALL_SIDES: readonly HandleId[] = ['n', 'e', 's', 'w'];
const MIN_TALL_PX = 40;
/** Tools for what H hides. */
const MARKUP_TOOLS: ReadonlySet<ToolId> = new Set<ToolId>(['arc', 'route', 'callout', 'logic', 'camera']);

/**
 * Connects the canvas element to the editor: owns the camera (view state),
 * turns mouse, trackpad and keyboard input into camera moves or tool
 * gestures, and redraws on the next animation frame when anything changes.
 */
export class CanvasView implements ToolHost, PlayHost {
  /** Playing the open level (v3). */
  readonly play = new PlayMode(this);
  /** Whether the jump arcs of the open level can be made. */
  readonly jumps: JumpChecks;
  camera: Camera = { x: 0, y: 0, zoom: 1 };
  private mapTools: Record<MapToolId, Tool> = {
    select: new SelectTool(),
    room: new RoomTool(),
    door: new DoorTool(),
    icon: new IconTool(),
    text: new TextTool(),
  };
  private levelTools: Record<LevelToolId, Tool> = {
    select: new LevelSelectTool(),
    block: new EitherTool('block', new BlockTool(), new PencilTool()),
    slope: new SlopeTool(),
    platform: new PlatformTool(),
    eraser: new EitherTool('eraser', new EraserTool(), new RoundEraserTool()),
    item: new ItemTool(),
    figure: new FigureTool(),
    moving: new MovingTool(),
    obstacle: new ObstacleTool(),
    arc: new ArcTool(),
    route: new RouteTool(),
    callout: new CalloutTool(),
    logic: new LogicTool(),
    camera: new CameraTool(),
  };
  /** The tool to go back to on the map while a level is open. */
  private mapTool: MapToolId = 'select';
  /** The last pointer position handed to the tool, to redraw a gesture when a key changes it. */
  private lastPointer: ToolPointer | null = null;
  tool: Tool = this.mapTools.select;
  lastRender: RenderResult = { roomsDrawn: 0, overlapAreasDrawn: 0, regionLabelsDrawn: 0, roomNamesDrawn: 0, doorsDrawn: 0, iconsDrawn: 0, notesDrawn: 0, tethersDrawn: 0, wallsDrawn: 0 };

  private ctx: CanvasRenderingContext2D;
  private width = 0;
  private height = 0;
  private dpr = 1;
  private frameRequested = false;
  private pointerScreen: Vec | null = null;
  private modHeld = false;
  private spaceHeld = false;
  private frameHot = false;
  private measure: { rect: Rect; text: string } | null = null;
  private blocked: ReadonlySet<string> = new Set();
  private guides: { lines: Guide[]; gaps: Gap[] } | null = null;
  private marquee: Rect | null = null;
  private ink: readonly Vec[] | null = null;
  private inkRoute = false;
  private calloutTyping: CalloutElement | null = null;
  private doorGhost: DoorGhost | null = null;
  private iconGhost: IconGhost | null = null;
  private figureGhost: Vec | null = null;
  private triggerGhost: TriggerGhost | null = null;
  private wireDraft: WireDraft | null = null;
  private zoneGhost: Rect | null = null;
  private photos = new PhotoCache(() => this.requestRender());
  private neighbours = new NeighbourLevels();
  private mapTrails = new MapTrails();
  /** The selection that was last looked through for photos. */
  private lookedAt: ReadonlySet<string> | null = null;
  private measureFor: { font: string; fn: MeasureText } | null = null;
  private text: TextOverlay;
  private targetCache: { exclude: SnapExclude; camera: Camera; rects: Rect[] } | null = null;
  private pan: { pointerId: number; last: Vec } | null = null;
  private toolPointerId: number | null = null;
  private lastWheel: { time: number; action: WheelAction } | null = null;
  private initialised = false;
  private cameras = new Map<string, Camera>();
  /** What the canvas shows: a sheet, or the level inside one of its rooms. */
  private shown: { sheetId: string; levelRoomId: string | null };
  /** The camera that fitted the open level, kept while the user has not moved it. */
  private levelFit: Camera | null = null;
  private shownGeneration: number;
  private listeners = new Set<() => void>();
  private cleanup: (() => void)[] = [];

  private renderTimes = new Float64Array(STATS_SIZE);
  private renderCount = 0;
  private inputTimes = new Float64Array(STATS_SIZE);
  private inputCount = 0;

  constructor(
    readonly canvas: HTMLCanvasElement,
    readonly editor: Editor,
    readonly prefs: PrefsStore,
  ) {
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Canvas 2D is not available');
    this.ctx = ctx;
    this.jumps = new JumpChecks(editor, () => this.requestRender());
    this.shown = { sheetId: editor.activeSheetId, levelRoomId: editor.levelRoomId };
    this.shownGeneration = editor.generation;
    this.text = new TextOverlay(
      canvas.parentElement ?? document.body,
      () => this.camera,
      () => {
        this.calloutTyping = null;
        this.requestRender();
      },
    );
    this.attach();
    // Size the canvas and place the camera now, so the view is ready before anything reads it.
    this.resize();
  }

  /** Measures label text in the current theme's note font; the index uses the same measure. */
  measureText(): MeasureText {
    const font = getTheme(this.editor.displayDoc.settings.themeId).note.font;
    if (this.measureFor?.font !== font) {
      this.measureFor = { font, fn: createTextMeasure(font) };
      this.editor.setTextMeasure(this.measureFor.fn);
    }
    return this.measureFor.fn;
  }

  // ------------------------------------------------------------ ToolHost --

  snap(world: Vec, mod: boolean): Vec {
    const level = this.levelRoom();
    if (level) return this.snapToTiles(level, world, mod);
    return snapPoint(world, this.editor.displayDoc.settings.grid, mod);
  }

  /** The room whose level is open, or null on the map. */
  private levelRoom(): Room | null {
    const id = this.editor.levelRoomId;
    return id === null ? null : (this.editor.index.room(id) ?? null);
  }

  levelFrame(): LevelFrame | null {
    const room = this.levelRoom();
    return room && { room, origin: levelOrigin(room), tile: tileSize(this.editor.displayDoc.settings) };
  }

  private snapToTiles(room: Room, p: Vec, mod: boolean): Vec {
    if (drawsFree(this, mod)) return p;
    const o = levelOrigin(room);
    const tile = tileSize(this.editor.displayDoc.settings);
    return { x: o.x + snapValue(p.x - o.x, tile), y: o.y + snapValue(p.y - o.y, tile) };
  }

  snapStep(): number {
    return snapStep(this.editor.displayDoc.settings.grid);
  }

  hitFrame(screen: Vec): 'tab' | 'border' | null {
    const sheet = this.editor.activeSheet;
    if (!sheet.screenFrame.visible) return null;
    const { cellSize } = this.editor.displayDoc.settings.grid;
    const r = this.toScreenRect(screenFrameRect(sheet, cellSize));
    const label = screenFrameLabel(sheet, this.editor.displayDoc.settings.scale.gamePixelsPerCell);
    if (rectContains(frameTabRect(this.ctx, r, label), screen)) return 'tab';
    const outer = inflateRect(r, FRAME_GRAB_PX);
    const inner = inflateRect(r, -FRAME_GRAB_PX);
    const onBorder = rectContains(outer, screen) && !(inner.width > 0 && inner.height > 0 && rectContains(inner, screen));
    return onBorder ? 'border' : null;
  }

  handleTarget(): HandleTarget | null {
    const { editor } = this;
    const ctx = editor.context;
    const frame = this.levelFrame();
    if (frame) {
      const [id, ...more] = editor.elementSelection;
      const e = id !== undefined && more.length === 0 ? editor.levelIndex.element(id) : undefined;
      const b = e ? handleBox(e) : null;
      if (!e || !b) return null;
      const bounds = toWorldRect(frame, b);
      if (isTrace(e)) return { kind: 'element', id: e.id, bounds, only: CORNERS };
      if (isPlatform(e) || (isTrigger(e) && triggerKind(e) === 'plate')) return { kind: 'element', id: e.id, bounds, only: SIDEWAYS };
      // A mover's own point is in its middle, so its handles keep to the sides, and to the top and bottom once those are clear of it.
      const tall = e.type === 'mover' && b.height * this.camera.zoom >= MIN_TALL_PX;
      return { kind: 'element', id: e.id, bounds, ...(isMoving(e) && { only: tall ? ALL_SIDES : SIDEWAYS }) };
    }
    if (ctx.kind === 'parts') {
      if (editor.partSelection.size !== 1) return null;
      const room = editor.index.room(ctx.roomId);
      const partId = editor.partSelection.values().next().value as string;
      const part = room?.parts.find((p) => p.id === partId);
      const b = part && partBounds(part);
      return b ? { kind: 'room', roomId: ctx.roomId, partId, bounds: b } : null;
    }
    const sel = editor.selection;
    if (sel.size !== 1) return null;
    const id = sel.values().next().value as string;
    const item = editor.index.item(id);
    if (item) {
      if (item.kind === 'note' && item.note.kind !== 'sticky') return null;
      if (item.kind === 'note' && this.text.editingId === id) return null;
      return { kind: 'item', id, bounds: item.bounds, square: item.kind === 'icon' };
    }
    const room = editor.index.room(id);
    if (!room || !isSingleRect(room)) return null;
    return { kind: 'room', roomId: id, partId: room.parts[0]!.id, bounds: roomBounds(room)! };
  }

  setMeasure(m: { rect: Rect; text: string } | null): void {
    this.measure = m;
    this.requestRender();
  }

  setBlocked(ids: Iterable<string>): void {
    this.blocked = new Set(ids);
    this.requestRender();
  }

  sizeLabel(r: Rect): string {
    const { grid, scale } = this.editor.displayDoc.settings;
    const fmt = (v: number) => String(Math.round(v * 100) / 100);
    const level = this.levelFrame();
    if (level) return r.height === 0 ? `${fmt(r.width / level.tile)} tiles` : `${fmt(r.width / level.tile)} × ${fmt(r.height / level.tile)} tiles`;
    const w = r.width / grid.cellSize;
    const h = r.height / grid.cellSize;
    let text = `${fmt(w)} × ${fmt(h)} cells`;
    if (scale.gamePixelsPerCell) text += ` · ${fmt(w * scale.gamePixelsPerCell)} × ${fmt(h * scale.gamePixelsPerCell)} px`;
    return text;
  }

  smartSnap(r: Rect, probes: Probes, mod: boolean, exclude: SnapExclude): { dx: number; dy: number } {
    if (isSnapActive(this.editor.displayDoc.settings.grid, mod)) return { dx: 0, dy: 0 };
    return smartSnap(r, this.snapTargets(exclude), probes, SMART_SNAP_PX / this.camera.zoom);
  }

  showGuides(r: Rect, probes: Probes, exclude: SnapExclude, gaps = true): void {
    const targets = this.snapTargets(exclude);
    const view = this.visibleRect();
    this.guides = {
      lines: alignmentGuides(r, targets, probes),
      gaps: gaps ? nearestGaps(r, targets, Math.max(view.width, view.height)) : [],
    };
    this.requestRender();
  }

  clearGuides(): void {
    if (!this.guides) return;
    this.guides = null;
    this.requestRender();
  }

  setMarquee(r: Rect | null): void {
    this.marquee = r;
    this.requestRender();
  }

  setInk(points: readonly Vec[] | null, route = false): void {
    this.ink = points;
    this.inkRoute = route;
    this.requestRender();
  }

  worldPerPixel(): number {
    return 1 / this.camera.zoom;
  }

  setDoorGhost(g: DoorGhost | null): void {
    if (g === null && this.doorGhost === null) return;
    this.doorGhost = g;
    this.requestRender();
  }

  setIconGhost(g: IconGhost | null): void {
    if (g === null && this.iconGhost === null) return;
    this.iconGhost = g;
    this.requestRender();
  }

  setFigureGhost(at: Vec | null): void {
    if (at === null && this.figureGhost === null) return;
    this.figureGhost = at;
    this.requestRender();
  }

  setTriggerGhost(g: TriggerGhost | null): void {
    if (g === null && this.triggerGhost === null) return;
    this.triggerGhost = g;
    this.requestRender();
  }

  setZoneGhost(box: Rect | null): void {
    if (box === null && this.zoneGhost === null) return;
    this.zoneGhost = box;
    this.requestRender();
  }

  setWireDraft(d: WireDraft | null): void {
    if (d === null && this.wireDraft === null) return;
    this.wireDraft = d;
    this.requestRender();
  }

  editText(note: Note, isNew: boolean): void {
    this.openText(noteJob(this.editor, note, isNew, () => this.measureText()), isNew);
  }

  editCallout(callout: CalloutElement, isNew: boolean): void {
    const roomId = this.editor.levelRoomId;
    if (roomId === null) return;
    const typed = (e: CalloutElement) => {
      if (e === this.calloutTyping) return;
      this.calloutTyping = e;
      this.requestRender();
    };
    this.openText(calloutJob(this.editor, roomId, callout, isNew, () => this.measureText(), typed), isNew);
  }

  /** Opens the text box. Once something new has its text, the tool that made it is put down. */
  private openText(job: TextJob, isNew: boolean): void {
    this.text.open({
      ...job,
      done: (text) => {
        job.done(text);
        if (isNew && (this.tool.id === 'text' || this.tool.id === 'callout')) this.setTool('select');
      },
    });
    this.requestRender();
  }

  /** H: show or hide markup, wires, trigger areas and camera zones in levels. What is hidden cannot be picked. */
  toggleMarkup(): void {
    const on = !this.prefs.get().showMarkup;
    const { editor } = this;
    if (editor.levelRoomId === null) {
      // On the map there is only the way the character went.
      if (!this.play.trails) return;
      this.prefs.set({ showMarkup: on });
      editor.say(on ? 'Showing the way you went, and markup in levels (H)' : 'The way you went is hidden, and so is markup in levels (H)');
      editor.dispatch(null);
      return;
    }
    if (!on) {
      this.cancelGesture();
      if (MARKUP_TOOLS.has(this.tool.id)) this.setTool('select');
      editor.setElementSelection([...editor.elementSelection].filter((id) => !this.isMarkupId(id)));
    }
    this.prefs.set({ showMarkup: on });
    editor.say(on ? 'Showing markup, wires and zones (H)' : 'Markup, wires and zones hidden (H)');
    editor.dispatch(null);
  }

  private isMarkupId(id: string): boolean {
    const e = this.editor.levelIndex.element(id);
    return e !== undefined && isOverlay(e);
  }

  /** U: show or hide trace photos in levels. */
  togglePhotos(): void {
    const on = !this.prefs.get().showPhotos;
    const { editor } = this;
    if (!on) {
      this.cancelGesture();
      editor.setElementSelection([...editor.elementSelection].filter((id) => !this.isPhotoId(id)));
    }
    this.prefs.set({ showPhotos: on });
    editor.say(on ? 'Showing trace photos (U)' : 'Trace photos hidden (U)');
    editor.dispatch(null);
  }

  private isPhotoId(id: string): boolean {
    const e = this.editor.levelIndex.element(id);
    return e !== undefined && isTrace(e);
  }

  /** Markup is never worked on while hidden: picking one of its tools, or selecting some (by pasting it, say), shows it. The same goes for photos. */
  private keepMarkupShown(): void {
    // Looked at once for each selection: this runs at every step of a drag, which can move thousands of pieces.
    const { elementSelection } = this.editor;
    if (elementSelection !== this.lookedAt) {
      const photo = [...elementSelection].some((id) => this.isPhotoId(id));
      if (photo && !this.prefs.get().showPhotos) this.prefs.set({ showPhotos: true });
      // A photo is lined up with the Select tool, so adding or adjusting one while drawing puts the pencil down, once a stroke being drawn is finished.
      const drawing = photo && this.tool.id !== 'select';
      if (!drawing || !this.tool.active) this.lookedAt = elementSelection;
      if (drawing && !this.tool.active) this.setTool('select');
    }
    if (this.prefs.get().showMarkup || this.editor.levelRoomId === null) return;
    const { editor } = this;
    if (MARKUP_TOOLS.has(this.tool.id) || [...editor.elementSelection].some((id) => this.isMarkupId(id))) this.prefs.set({ showMarkup: true });
  }

  /** N: show or hide the levels next door round an open one. */
  /** Whether markup is shown, and trails with it. */
  showsMarkup(): boolean {
    return this.prefs.get().showMarkup;
  }

  toggleNeighbours(): void {
    const on = !this.prefs.get().showNeighbours;
    const { editor } = this;
    this.prefs.set({ showNeighbours: on });
    const none = on && editor.levelRoomId !== null && joinedRooms(editor.index, editor.levelRoomId).length === 0;
    editor.say(none ? 'Showing neighbours (N): no door leads from this room to another yet' : on ? 'Showing neighbours (N): double-click one to open it' : 'Neighbours hidden (N)');
    editor.dispatch(null);
  }

  neighbourAt(world: Vec): Room | null {
    const open = this.levelRoom();
    if (!open || !this.prefs.get().showNeighbours || inRoom(open, world)) return null;
    return joinedRooms(this.editor.index, open.id).find((r) => inRoom(r, world)) ?? null;
  }

  /** L: show every requirement tether, or only those of the selection. */
  toggleTethers(): void {
    const on = !this.prefs.get().showTethers;
    this.prefs.set({ showTethers: on });
    this.editor.say(on ? 'Showing all tethers (L)' : 'Showing tethers of the selection only (L)');
    this.editor.dispatch(null);
  }

  /** Shift+L: show or hide the levels inside rooms on the world map. */
  toggleLevels(): void {
    const on = !this.prefs.get().showLevels;
    this.prefs.set({ showLevels: on });
    this.editor.say(on ? 'Showing levels on the map (Shift+L)' : 'Levels hidden on the map (Shift+L)');
    this.editor.dispatch(null);
  }

  /** M: show or hide the minimap. */
  toggleMinimap(): void {
    const on = !this.prefs.get().minimap;
    this.prefs.set({ minimap: on });
    this.editor.say(on ? 'Minimap shown (M)' : 'Minimap hidden (M)');
    this.editor.dispatch(null);
  }

  /** Whether a note's text is being typed on the map. */
  get editingText(): boolean {
    return this.text.editingId !== null;
  }

  /** Parts of shown rooms around the view, minus what is being dragged. Cached for the gesture while the view is still. */
  private snapTargets(exclude: SnapExclude): Rect[] {
    const c = this.targetCache;
    if (c && c.exclude === exclude && c.camera === this.camera) return c.rects;
    const view = this.visibleRect();
    const area = { x: view.x - view.width / 2, y: view.y - view.height / 2, width: view.width * 2, height: view.height * 2 };
    const rects: Rect[] = [];
    for (const room of this.editor.index.roomsIn(area)) {
      if (exclude.rooms?.has(room.id)) continue;
      for (const part of room.parts) {
        if (exclude.parts?.has(part.id)) continue;
        const b = partBounds(part);
        if (b) rects.push(b);
      }
    }
    this.targetCache = { exclude, camera: this.camera, rects };
    return rects;
  }

  toScreenRect(r: Rect): Rect {
    const p = worldToScreen(this.camera, r);
    return { x: p.x, y: p.y, width: r.width * this.camera.zoom, height: r.height * this.camera.zoom };
  }

  setFrameHot(hot: boolean): void {
    if (hot !== this.frameHot) {
      this.frameHot = hot;
      this.requestRender();
    }
  }

  // --------------------------------------------------------- public API --

  get info(): ViewInfo {
    const grid = this.editor.displayDoc.settings.grid;
    const snapActive = this.levelRoom() ? !drawsFree(this, this.modHeld) : isSnapActive(grid, this.modHeld);
    let pointer: Vec | null = null;
    if (this.pointerScreen) pointer = this.snap(screenToWorld(this.camera, this.pointerScreen), this.modHeld);
    return { camera: this.camera, pointer, snapActive, tool: this.tool.id };
  }

  get toolId(): ToolId {
    return this.tool.id;
  }

  /** Switches tool, abandoning any gesture in progress. */
  setTool(id: ToolId): void {
    if (this.tool.id === id) return;
    const tools: Partial<Record<ToolId, Tool>> = this.levelRoom() ? this.levelTools : this.mapTools;
    const next = tools[id];
    if (!next) return;
    // Picking another tool is another way to be done with a photo.
    if (id !== 'select') this.editor.setElementSelection([...this.editor.elementSelection].filter((e) => !this.isPhotoId(e)));
    this.useTool(next);
  }

  /** The map and a level each have their own tools: a level starts with Select, and leaving it brings the map's tool back. */
  private switchTools(inLevel: boolean, wasInLevel: boolean): void {
    if (inLevel === wasInLevel) return;
    if (inLevel) this.mapTool = this.tool.id as MapToolId;
    this.useTool(inLevel ? this.levelTools.select : this.mapTools[this.mapTool]);
  }

  /** Redraws the gesture in progress after a key changed what it makes. */
  refreshGesture(): void {
    if (this.tool.active && this.lastPointer) this.tool.move(this.lastPointer, this);
  }

  private isLevelTool(): boolean {
    return (Object.values(this.levelTools) as Tool[]).includes(this.tool);
  }

  private useTool(tool: Tool): void {
    this.cancelGesture();
    this.tool.leave?.(this);
    this.tool = tool;
    this.keepMarkupShown();
    this.updateCursor();
    this.requestRender();
  }

  /** Size of the map area in screen pixels. */
  get size(): { width: number; height: number } {
    return { width: this.width, height: this.height };
  }

  /** The map rectangle currently on screen. */
  visibleRect(): Rect {
    return visibleWorldRect(this.camera, { width: this.width, height: this.height });
  }

  subscribe(l: () => void): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }

  setCamera(cam: Camera): void {
    this.camera = cam;
    this.requestRender();
  }

  /** Shows a map rectangle, zooming in no further than `maxZoom`. */
  fitToRect(r: Rect, maxZoom = 2): void {
    this.setCamera(fitRect(r, { width: this.width, height: this.height }, 64, maxZoom));
  }

  /**
   * Zoom to selection: the selected parts while editing parts, else the
   * selected rooms, else the rooms of the region picked in the outliner.
   * Returns false if there is nothing to show.
   */
  fitToSelection(): boolean {
    const { editor } = this;
    const ctx = editor.context;
    let boxes: (Rect | null)[] = [];
    const frame = this.levelFrame();
    if (frame) {
      boxes = [...editor.elementSelection].map((id) => editor.levelIndex.boundsOf(id) ?? null).map((b) => b && toWorldRect(frame, b));
    } else if (ctx.kind === 'parts') {
      const room = editor.index.room(ctx.roomId);
      const parts = room?.parts.filter((p) => editor.partSelection.has(p.id)) ?? [];
      boxes = (parts.length ? parts : (room?.parts ?? [])).map(partBounds);
    } else if (editor.selection.size > 0) {
      boxes = [...editor.selection].map((id) => editor.index.rooms.boundsOf(id) ?? editor.index.item(id)?.bounds ?? editor.index.doors.boundsOf(id) ?? null);
    } else if (editor.selectedRegionId) {
      const info = editor.index.regionLayout().get(editor.selectedRegionId);
      boxes = info ? [info.bounds] : [];
    }
    const target = unionRects(boxes.filter((b): b is Rect => b !== null));
    if (!target) {
      editor.say('Nothing selected to zoom to');
      editor.dispatch(null);
      return false;
    }
    this.fitToRect(target);
    return true;
  }

  /** Fits the map to the window: the fixed map size if set, otherwise all rooms, icons and notes, otherwise the screen frame. */
  fitToContent(): void {
    if (this.levelRoom()) {
      this.fitLevel();
      return;
    }
    const doc = this.editor.displayDoc;
    const sheet = this.editor.activeSheet;
    const index = this.editor.index;
    const roomsBox = unionRects(
      [...sheet.rooms.map(roomBounds), ...[...sheet.icons, ...sheet.notes].map((x) => index.item(x.id)?.bounds ?? null)].filter((b): b is Rect => b !== null),
    );
    const target: Rect = sheet.mapBounds ?? roomsBox ?? screenFrameRect(sheet, doc.settings.grid.cellSize);
    this.setCamera(fitRect(target, { width: this.width, height: this.height }));
  }

  /** Fits the open level to the window, with space for the labels at its openings. */
  fitLevel(): void {
    const room = this.levelRoom();
    const bounds = room && roomBounds(room);
    if (!bounds) return;
    const maxZoom = LEVEL_MAX_TILE_PX / tileSize(this.editor.displayDoc.settings);
    this.setCamera(fitRect(bounds, { width: this.width, height: this.height }, LEVEL_PADDING, maxZoom));
    this.levelFit = this.camera;
  }

  /** The map point under a page position, or null if it is not over the map. */
  clientToWorld(clientX: number, clientY: number): Vec | null {
    const r = this.canvas.getBoundingClientRect();
    if (clientX < r.left || clientX >= r.right || clientY < r.top || clientY >= r.bottom) return null;
    return screenToWorld(this.camera, { x: clientX - r.left, y: clientY - r.top });
  }

  zoomAtCentre(factor: number): void {
    this.setCamera(zoomAt(this.camera, { x: this.width / 2, y: this.height / 2 }, factor));
  }

  /** Esc: abandon the current gesture without recording anything. */
  cancelGesture(): void {
    if (this.tool.active) this.tool.cancel(this);
    this.guides = null;
    this.marquee = null;
    this.ink = null;
    this.toolPointerId = null;
    this.pan = null;
    this.updateCursor();
  }

  /** Drawing time per frame in ms over the last frames (used by performance tests). */
  renderStats(): { frames: number; p50: number; p95: number; max: number } {
    return summarise(this.renderTimes, this.renderCount);
  }

  /** Time spent handling each pointer-move or wheel event, in ms (tool previews, index updates). */
  inputStats(): { frames: number; p50: number; p95: number; max: number } {
    return summarise(this.inputTimes, this.inputCount);
  }

  resetRenderStats(): void {
    this.renderCount = 0;
    this.inputCount = 0;
  }

  requestRender(): void {
    if (this.frameRequested) return;
    this.frameRequested = true;
    requestAnimationFrame(() => {
      this.frameRequested = false;
      this.render();
    });
  }

  destroy(): void {
    this.jumps.stop();
    this.play.destroy();
    this.text.destroy();
    for (const c of this.cleanup) c();
    this.cleanup = [];
  }

  // ------------------------------------------------------------ render --

  /** Shows or hides the character panel: once for editing levels and once for playing, so playing leaves the editor as it was. */
  toggleCharacter(): void {
    const { characterInLevel, characterInPlay } = this.prefs.get();
    this.prefs.set(this.play.active ? { characterInPlay: !characterInPlay } : { characterInLevel: !characterInLevel });
  }

  /** Draws at once, for play mode, which has a frame loop of its own. */
  drawNow(): void {
    this.render();
  }

  private render(): void {
    if (this.width === 0 || this.height === 0) return;
    const t0 = performance.now();
    if (this.play.active) {
      this.jumps.pause();
      this.play.draw(this.ctx, this.size, this.dpr);
      this.finishFrame(t0);
      return;
    }
    const doc = this.editor.displayDoc;
    const grid = doc.settings.grid;
    const measureText = this.measureText();
    const showMarker =
      this.pointerScreen !== null && this.info.snapActive && !this.pan && !this.spaceHeld;
    const snapMarker = showMarker ? this.snap(screenToWorld(this.camera, this.pointerScreen!), this.modHeld) : null;
    const level = this.levelRoom();
    const trails = this.showsMarkup() ? this.play.trails : null;
    this.jumps.look(level !== null && this.prefs.get().showMarkup, this.arcDrawn());
    if (level) {
      const nextDoor = this.prefs.get().showNeighbours ? this.neighbours.of(this.editor.index, this.editor.activeSheet, doc.settings, level.id, measureText) : [];
      const handles = this.tool.id === 'select' && !this.tool.active ? this.handleTarget() : null;
      this.lastRender = renderLevel(this.ctx, {
        room: level,
        index: this.editor.index,
        grid,
        tile: tileSize(doc.settings),
        tilesPerCell: clampTilesPerCell(doc.settings.scale.tilesPerCell),
        origin: levelOrigin(level),
        theme: getTheme(doc.settings.themeId),
        camera: this.camera,
        width: this.width,
        height: this.height,
        dpr: this.dpr,
        requirements: new Map(doc.requirements.map((r) => [r.id, r])),
        showRoomNames: doc.settings.showRoomNames,
        snapMarker: this.levelMarker(snapMarker),
        hoverTile: this.hoverTile(),
        marquee: this.marquee,
        ink: this.ink,
        inkRoute: this.inkRoute ? getTheme(doc.settings.themeId).level.markup.routes[this.editor.routeKind] : null,
        eraser: this.eraserAt(),
        measure: this.measure ?? this.arcMeasure(),
        terrain: this.editor.levelIndex,
        elementSelection: this.editor.elementSelection,
        elementHandles: handles?.kind === 'element' ? handles : null,
        shapePoints: this.shapePoints(),
        selectedBeat: this.editor.selectedBeat?.beat.id ?? null,
        calloutTyping: this.calloutTyping,
        jumpCheck: (e) => this.jumps.shown(e),
        contents: this.editor.levelContents,
        player: playerHeight(doc.settings),
        itemGhost: this.tool.id === 'item' ? this.iconGhost : null,
        figureGhost: this.tool.id === 'figure' ? this.figureGhost : null,
        triggerGhost: this.tool.id === 'logic' ? this.triggerGhost : null,
        wireDraft: this.wireDraft,
        zoneGhost: this.tool.id === 'camera' ? this.zoneGhost : null,
        screen: cameraSize(doc.settings),
        photos: this.prefs.get().showPhotos ? (id) => this.photos.get(doc.pictures, id) : null,
        neighbours: nextDoor,
      });
      const { reach } = this.jumps;
      const over: TrailScene = { camera: this.camera, theme: getTheme(doc.settings.themeId), tile: tileSize(doc.settings), origin: levelOrigin(level) };
      if (reach) drawReach(this.ctx, over, reach);
      if (trails) {
        for (const { room } of nextDoor) drawTrails(this.ctx, { ...over, tile: trails.tile, origin: levelOrigin(room) }, trails.rooms.get(room.id) ?? [], NEXT_DOOR);
        drawTrails(this.ctx, { ...over, tile: trails.tile }, trails.rooms.get(level.id) ?? []);
      }
      this.text.layout();
      this.finishFrame(t0);
      return;
    }
    this.lastRender = renderScene(this.ctx, {
      sheet: this.editor.activeSheet,
      grid,
      gamePixelsPerCell: doc.settings.scale.gamePixelsPerCell,
      theme: getTheme(doc.settings.themeId),
      camera: this.camera,
      width: this.width,
      height: this.height,
      dpr: this.dpr,
      snapMarker,
      frameHot: this.frameHot,
      index: this.editor.index,
      selection: this.editor.selection,
      partSelection: this.editor.partSelection,
      context: this.editor.context,
      showRoomNames: doc.settings.showRoomNames,
      blocked: this.blocked,
      handles: this.tool.id === 'select' ? (this.handleTarget()?.bounds ?? null) : null,
      handleCorners: (() => {
        const t = this.handleTarget();
        return t?.kind === 'item' && t.square;
      })(),
      measure: this.measure,
      guides: this.guides,
      marquee: this.marquee,
      cellSize: grid.cellSize,
      requirements: new Map(doc.requirements.map((r) => [r.id, r])),
      doorGhost: this.doorGhost,
      iconGhost: this.tool.id === 'icon' ? this.iconGhost : null,
      tethers: this.prefs.get().showTethers ? 'all' : 'selected',
      levelTile: this.prefs.get().showLevels ? tileSize(doc.settings) : null,
      editingNote: this.text.editingId,
      measureText,
    });
    if (trails) this.mapTrails.draw(this.ctx, { camera: this.camera, theme: getTheme(doc.settings.themeId), ...this.size }, trails, this.editor.activeSheet, this.editor.index);
    else this.mapTrails.clear();
    this.text.layout();
    this.finishFrame(t0);
  }

  /** The points of the selected shape, for the Select tool; the dots that add one are hidden while dragging. */
  private shapePoints(): TerrainScene['shapePoints'] {
    const shape = this.tool.id === 'select' ? this.editor.selectedPointed : null;
    return shape && { shape, selected: this.editor.pointSelection, dots: !this.tool.active };
  }

  /** The jump arc that is being drawn now, which is the last thing in the level until it is let go. */
  private arcDrawn(): ArcElement | null {
    if (this.tool.id !== 'arc' || !this.tool.active) return null;
    const last = this.editor.levelContents.at(-1);
    return last && isArc(last) && this.editor.hasPreview ? last : null;
  }

  /** How far and high the selected jump is. */
  private arcMeasure(): { rect: Rect; text: string } | null {
    const arc = this.editor.selectedPointed;
    const f = this.levelFrame();
    return f && arc?.type === 'arc' ? { rect: toWorldRect(f, markupBounds(arc)), text: arcText(arc, f.tile) } : null;
  }

  /** The round eraser under the pointer, in map units. */
  private eraserAt(): (Vec & { radius: number }) | null {
    const f = this.levelFrame();
    if (!f || !this.pointerScreen || this.pan || this.spaceHeld || this.tool.id !== 'eraser' || !drawsFree(this, this.modHeld)) return null;
    return { ...screenToWorld(this.camera, this.pointerScreen), radius: (this.editor.eraserSize * f.tile) / 2 };
  }

  /** The tile under the pointer, for the tools that work on tiles. */
  private hoverTile(): Rect | null {
    const f = this.levelFrame();
    if (!f || !this.pointerScreen || this.pan || this.spaceHeld || (this.tool.id !== 'block' && this.tool.id !== 'eraser') || drawsFree(this, this.modHeld)) return null;
    const t = tileAt(f, screenToWorld(this.camera, this.pointerScreen));
    return toWorldRect(f, boxOf(f, t, t));
  }

  /** On tiles, slopes and platforms start at a crossing of tile lines; Select shows the marker as on the map. */
  private levelMarker(marker: Vec | null): Vec | null {
    const { id } = this.tool;
    if (id === 'select') return marker;
    const f = this.levelFrame();
    if (!f || !this.pointerScreen || this.pan || this.spaceHeld || (id !== 'slope' && id !== 'platform' && id !== 'arc') || drawsFree(this, this.modHeld)) return null;
    const p = snapCorner(f, screenToWorld(this.camera, this.pointerScreen));
    return { x: p.x + f.origin.x, y: p.y + f.origin.y };
  }

  private finishFrame(t0: number): void {
    this.renderTimes[this.renderCount % STATS_SIZE] = performance.now() - t0;
    this.renderCount++;
    for (const l of this.listeners) l();
  }

  /**
   * Each sheet keeps its own camera for the session. A sheet shown for the
   * first time is centred on its screen frame, or fitted to what is on it;
   * a newly opened project is fitted to its content. A level is fitted each
   * time it is opened, and leaving it brings the map back as it was.
   */
  private followSheet(): void {
    const { editor } = this;
    if (editor.generation !== this.shownGeneration) {
      this.shownGeneration = editor.generation;
      this.cameras.clear();
      this.shown = { sheetId: editor.activeSheetId, levelRoomId: editor.levelRoomId };
      this.cancelGesture();
      this.switchTools(editor.levelRoomId !== null, this.isLevelTool());
      this.text.destroy();
      if (this.width > 0) this.startCamera();
      return;
    }
    const was = this.shown;
    if (editor.activeSheetId === was.sheetId && editor.levelRoomId === was.levelRoomId) return;
    if (was.levelRoomId === null && editor.displayDoc.sheets.some((s) => s.id === was.sheetId)) this.cameras.set(was.sheetId, this.camera);
    this.shown = { sheetId: editor.activeSheetId, levelRoomId: editor.levelRoomId };
    this.cancelGesture();
    this.tool.leave?.(this);
    this.switchTools(editor.levelRoomId !== null, was.levelRoomId !== null);
    queueMicrotask(() => this.text.commit());
    this.levelFit = null;
    if (editor.levelRoomId !== null) {
      // From one level to the one next door, the view stays where it is.
      if (was.levelRoomId === null || was.sheetId !== editor.activeSheetId) this.fitLevel();
      return;
    }
    this.neighbours.clear();
    const saved = this.cameras.get(editor.activeSheetId);
    if (saved) this.camera = saved;
    else if (this.width > 0) this.startCamera();
  }

  /** The first view of a sheet: fitted to its content, or centred on its screen frame at 100%. */
  private startCamera(): void {
    const sheet = this.editor.activeSheet;
    if (sheet.rooms.length || sheet.icons.length || sheet.notes.length || sheet.mapBounds) {
      this.fitToContent();
      return;
    }
    const frame = screenFrameRect(sheet, this.editor.displayDoc.settings.grid.cellSize);
    this.camera = centreOn({ x: frame.x + frame.width / 2, y: frame.y + frame.height / 2 }, { width: this.width, height: this.height }, 1);
  }

  private resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    this.dpr = window.devicePixelRatio || 1;
    this.width = rect.width;
    this.height = rect.height;
    this.canvas.width = Math.round(rect.width * this.dpr);
    this.canvas.height = Math.round(rect.height * this.dpr);
    if (!this.initialised && this.width > 0) {
      this.initialised = true;
      this.startCamera();
    }
    // Opening a level hides the side panels, which makes the canvas larger: fit it again.
    // So does playing one, but then the view is only waiting for play to stop.
    if (this.levelFit && this.camera === this.levelFit && !this.play.active) this.fitLevel();
    this.render();
  }

  // ------------------------------------------------------------- input --

  private attach(): void {
    const c = this.canvas;
    const on = <K extends keyof HTMLElementEventMap>(
      el: HTMLElement | Window,
      type: K,
      fn: (e: HTMLElementEventMap[K]) => void,
      opts?: AddEventListenerOptions,
    ) => {
      el.addEventListener(type, fn as EventListener, opts);
      this.cleanup.push(() => el.removeEventListener(type, fn as EventListener, opts));
    };

    const ro = new ResizeObserver(() => this.resize());
    ro.observe(c);
    this.cleanup.push(() => ro.disconnect());
    const unsubEditor = this.editor.subscribe(() => {
      this.play.check();
      this.followSheet();
      this.keepMarkupShown();
      this.requestRender();
    });
    this.cleanup.push(unsubEditor);
    const markup = () => (this.editor.levelIndex.markup = this.prefs.get().showMarkup);
    markup();
    this.cleanup.push(
      this.prefs.subscribe(() => {
        markup();
        this.requestRender();
      }),
    );

    on(c, 'pointerdown', (e) => this.onPointerDown(e));
    on(c, 'pointermove', (e) => this.onPointerMove(e));
    on(c, 'pointerup', (e) => this.onPointerUp(e));
    on(c, 'pointercancel', () => this.cancelGesture());
    on(c, 'pointerleave', () => {
      if (!this.pan && !this.tool.active) {
        this.pointerScreen = null;
        this.setFrameHot(false);
        this.tool.leave?.(this);
        this.requestRender();
      }
    });
    on(c, 'wheel', (e) => this.onWheel(e), { passive: false });
    on(c, 'contextmenu', (e) => e.preventDefault());
    // Stop middle-click autoscroll.
    on(c, 'mousedown', (e) => {
      if (e.button === 1) e.preventDefault();
    });

    on(window, 'keydown', (e) => this.onKey(e, true));
    on(window, 'keyup', (e) => this.onKey(e, false));
    on(window, 'blur', () => {
      this.spaceHeld = false;
      this.modHeld = false;
      this.cancelGesture();
    });
  }

  private toolPointer(e: PointerEvent | MouseEvent): ToolPointer {
    const screen = this.localPoint(e);
    return {
      screen,
      world: screenToWorld(this.camera, screen),
      mod: isModKey(e),
      shift: e.shiftKey,
      alt: e.altKey,
    };
  }

  /** Chrome hands over one move a frame; the points it passed in between keep a quick stroke round. */
  private trail(e: PointerEvent): Vec[] {
    const r = this.canvas.getBoundingClientRect();
    const at = [...e.getCoalescedEvents().slice(0, -1), e];
    return at.map((q) => screenToWorld(this.camera, { x: q.clientX - r.left, y: q.clientY - r.top }));
  }

  private localPoint(e: MouseEvent): Vec {
    const r = this.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  private onPointerDown(e: PointerEvent): void {
    this.canvas.focus({ preventScroll: true });
    this.modHeld = isModKey(e);
    const screen = this.localPoint(e);
    if (this.play.active) {
      if (e.button === 0) this.play.click(screen);
      return;
    }
    this.pointerScreen = screen;
    if (e.button === 1 || (e.button === 0 && this.spaceHeld)) {
      e.preventDefault();
      this.pan = { pointerId: e.pointerId, last: screen };
      this.canvas.setPointerCapture(e.pointerId);
      this.updateCursor();
      return;
    }
    if (e.button !== 0) return;
    this.lastPointer = this.toolPointer(e);
    if (this.tool.down(this.lastPointer, this)) {
      this.toolPointerId = e.pointerId;
      this.canvas.setPointerCapture(e.pointerId);
    }
    this.requestRender();
  }

  private onPointerMove(e: PointerEvent): void {
    const t0 = performance.now();
    this.handlePointerMove(e);
    this.recordInput(t0);
  }

  private recordInput(t0: number): void {
    this.inputTimes[this.inputCount % STATS_SIZE] = performance.now() - t0;
    this.inputCount++;
  }

  private handlePointerMove(e: PointerEvent): void {
    if (this.play.active) return;
    const screen = this.localPoint(e);
    this.pointerScreen = screen;
    this.modHeld = isModKey(e);
    if (this.pan && e.pointerId === this.pan.pointerId) {
      this.camera = panBy(this.camera, screen.x - this.pan.last.x, screen.y - this.pan.last.y);
      this.pan.last = screen;
    } else if (this.toolPointerId === e.pointerId) {
      this.lastPointer = { ...this.toolPointer(e), trail: this.trail(e) };
      this.tool.move(this.lastPointer, this);
    } else {
      this.updateCursor();
    }
    this.requestRender();
  }

  private onPointerUp(e: PointerEvent): void {
    if (this.pan && e.pointerId === this.pan.pointerId) {
      this.pan = null;
    } else if (this.toolPointerId === e.pointerId) {
      this.toolPointerId = null;
      this.tool.up(this.toolPointer(e), this);
    }
    if (this.canvas.hasPointerCapture(e.pointerId)) this.canvas.releasePointerCapture(e.pointerId);
    this.updateCursor();
    this.requestRender();
  }

  private onWheel(e: WheelEvent): void {
    const t0 = performance.now();
    this.handleWheel(e);
    this.recordInput(t0);
  }

  private handleWheel(e: WheelEvent): void {
    e.preventDefault(); // stops browser page zoom on pinch
    if (this.play.active) return;
    const now = performance.now();
    let action: WheelAction;
    if (e.ctrlKey) {
      action = 'zoom'; // pinch
    } else if (this.lastWheel && now - this.lastWheel.time < WHEEL_GESTURE_MS) {
      action = this.lastWheel.action; // one gesture keeps one meaning
    } else {
      const legacy = (e as WheelEvent & { wheelDeltaY?: number }).wheelDeltaY;
      action = classifyWheel(
        { deltaX: e.deltaX, deltaY: e.deltaY, deltaMode: e.deltaMode, ctrlKey: false, metaKey: e.metaKey, wheelDeltaY: legacy },
        this.prefs.get().wheelMode,
        IS_MAC,
      );
    }
    if (!e.ctrlKey) this.lastWheel = { time: now, action };

    const { dx, dy } = wheelPixels(e, this.height);
    const at = this.localPoint(e);
    if (action === 'zoom') {
      this.camera = zoomAt(this.camera, at, zoomFactor(dy, e.ctrlKey));
    } else {
      this.camera = panBy(this.camera, -dx, -dy);
    }
    this.pointerScreen = at;
    this.requestRender();
  }

  private onKey(e: KeyboardEvent, down: boolean): void {
    if (this.play.active) return;
    // Modifier state after this event (pressing Cmd sets metaKey; releasing clears it).
    const mod = isModKey(e);
    if (mod !== this.modHeld) {
      this.modHeld = mod;
      this.requestRender();
    }
    if (e.code === 'Space' && !isTypingTarget(e.target)) {
      e.preventDefault(); // no page scroll, no button activation
      if (this.spaceHeld !== down) {
        this.spaceHeld = down;
        this.updateCursor();
        this.requestRender();
      }
    }
  }

  private updateCursor(): void {
    let cursor = 'default';
    if (this.pan) cursor = 'grabbing';
    else if (this.spaceHeld) cursor = 'grab';
    else if (this.tool.active) cursor = this.isLevelTool() && this.tool.id !== 'select' ? 'crosshair' : 'move';
    else if (this.pointerScreen) {
      const screen = this.pointerScreen;
      cursor = this.tool.hoverCursor(
        { screen, world: screenToWorld(this.camera, screen), mod: this.modHeld, shift: false, alt: false },
        this,
      );
    }
    this.canvas.style.cursor = cursor;
  }

}

function summarise(buf: Float64Array, count: number): { frames: number; p50: number; p95: number; max: number } {
  const n = Math.min(count, STATS_SIZE);
  const times = Array.from(buf.subarray(0, n)).sort((a, b) => a - b);
  const at = (q: number) => (n ? times[Math.min(n - 1, Math.floor(q * n))]! : 0);
  return { frames: count, p50: at(0.5), p95: at(0.95), max: n ? times[n - 1]! : 0 };
}

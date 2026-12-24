import type { EditContext } from '../editor/editor';
import type { SheetIndex } from '../editor/sheetIndex';
import type { Gap, Guide } from '../geometry/smartSnap';
import type { GridSettings, Rect, Requirement, Sheet, Vec } from '../model/types';
import { drawDoorGhost, drawDoors, type DoorGhost } from './doors';
import { drawIconGhost, drawIcons, drawItemSelection, drawNotes, drawTethers, type IconGhost, type ItemLayer } from './items';
import type { MeasureText } from '../model/items';
import type { Theme } from '../themes/theme';
import { visibleWorldRect, worldToScreen, type Camera } from '../view/camera';
import { gridLevels, lineRange, MIN_DOT_PX, MIN_LINE_PX, type GridLevel } from './gridLevels';
import {
  drawBlocked,
  drawMeasure,
  drawOverlaps,
  drawPartEditing,
  drawRegionLabels,
  drawRoomNames,
  drawRooms,
  drawSelection,
  drawWalls,
  type RoomLayer,
} from './rooms';
import { beginGroup, endGroup } from './paths';

/**
 * Everything the renderer needs. The renderer only reads: it never changes
 * the document or the view.
 */
export interface Scene {
  sheet: Sheet;
  grid: GridSettings;
  gamePixelsPerCell: number | null;
  theme: Theme;
  camera: Camera;
  width: number;
  height: number;
  dpr: number;
  /** Snapped pointer position to mark, if snapping is active and the pointer is over the canvas. */
  snapMarker: Vec | null;
  frameHot: boolean;
  index: SheetIndex;
  selection: ReadonlySet<string>;
  partSelection: ReadonlySet<string>;
  context: EditContext;
  showRoomNames: boolean;
  blocked: ReadonlySet<string>;
  /** Bounds to draw resize handles around (one resizable room selected). */
  handles: Rect | null;
  handleCorners: boolean;
  /** Size label during a draw or resize. */
  measure: { rect: Rect; text: string } | null;
  /** Smart guides and gap distances during a drag. */
  guides: { lines: Guide[]; gaps: Gap[] } | null;
  /** Selection box being dragged, in map units. */
  marquee: Rect | null;
  /** Map units per cell, for distance labels. */
  cellSize: number;
  requirements: ReadonlyMap<string, Requirement>;
  /** The Door tool's preview, if the pointer is over a wall. */
  doorGhost: DoorGhost | null;
  /** The Icon tool's preview. */
  iconGhost: IconGhost | null;
  /** Requirement tethers: all of them, or only those of selected doors and icons. */
  tethers: 'all' | 'selected';
  /** Show the level inside each room: the size of a level tile in map units, or null or left out for plain rooms. */
  levelTile?: number | null;
  /** A note being edited in place (drawn by the text box instead). */
  editingNote: string | null;
  /** Measures label text in the theme's note font. */
  measureText: MeasureText;
  /** Fill the background colour (false leaves it transparent, for PNG export). Default true. */
  background?: boolean;
  /**
   * Draw editing aids: overlap marks, map-size shading, the screen frame,
   * selection, handles, guides and previews. Exports leave them out. Default true.
   */
  aids?: boolean;
  /** Draw region titles (off for small previews, where they would crowd the picture). Default true. */
  regionNames?: boolean;
}

/** Counts from the last frame, for tests and the status bar. */
export interface RenderResult {
  roomsDrawn: number;
  overlapAreasDrawn: number;
  regionLabelsDrawn: number;
  roomNamesDrawn: number;
  doorsDrawn: number;
  iconsDrawn: number;
  notesDrawn: number;
  tethersDrawn: number;
  wallsDrawn: number;
  /** Pieces of terrain drawn (in a level). */
  terrainDrawn?: number;
  /** Rooms whose level was drawn inside them (on the map). */
  levelsDrawn?: number;
}

export function renderScene(ctx: CanvasRenderingContext2D, s: Scene): RenderResult {
  const aids = s.aids !== false;
  ctx.setTransform(s.dpr, 0, 0, s.dpr, 0, 0);
  ctx.globalAlpha = 1;
  if (s.background === false) ctx.clearRect(0, 0, s.width, s.height);
  else {
    beginGroup(ctx, 'background', 'Background');
    ctx.fillStyle = s.theme.canvas.background;
    ctx.fillRect(0, 0, s.width, s.height);
    endGroup(ctx);
  }

  const view = visibleWorldRect(s.camera, { width: s.width, height: s.height });
  const bounds = s.sheet.mapBounds;
  const gridArea = bounds ? intersect(view, bounds) : view;

  if (s.grid.visible && gridArea) {
    beginGroup(ctx, 'grid', 'Grid');
    drawGrid(ctx, s, gridArea);
    endGroup(ctx);
  }

  const layer: RoomLayer = {
    index: s.index,
    view,
    camera: s.camera,
    dpr: s.dpr,
    theme: s.theme,
    selection: s.selection,
    partSelection: s.partSelection,
    context: s.context,
    blocked: s.blocked,
    handles: s.handles,
    handleCorners: s.handleCorners,
    width: s.width,
    height: s.height,
    showRoomNames: s.showRoomNames,
    cellSize: s.cellSize,
    levelTile: s.levelTile,
  };
  beginGroup(ctx, 'rooms', 'Rooms');
  const { rooms: visible, levelsDrawn } = drawRooms(ctx, layer);
  endGroup(ctx);
  beginGroup(ctx, 'walls', 'Walls');
  const wallsDrawn = drawWalls(ctx, layer);
  endGroup(ctx);
  const overlapAreasDrawn = aids ? drawOverlaps(ctx, layer, visible) : 0;
  if (aids) drawBlocked(ctx, layer);
  beginGroup(ctx, 'doors', 'Doors');
  const doorsDrawn = drawDoors(ctx, { index: s.index, view, camera: s.camera, theme: s.theme, requirements: s.requirements, selection: s.selection });
  endGroup(ctx);
  const items: ItemLayer = {
    index: s.index,
    view,
    camera: s.camera,
    theme: s.theme,
    requirements: s.requirements,
    selection: s.selection,
    hidden: s.editingNote,
    measure: s.measureText,
  };
  // Names under icons: an icon put on a room's name stays readable.
  beginGroup(ctx, 'room-names', 'Room names');
  const roomNamesDrawn = drawRoomNames(ctx, layer, visible);
  endGroup(ctx);
  beginGroup(ctx, 'region-names', 'Region names');
  const regionLabelsDrawn = s.regionNames === false ? 0 : drawRegionLabels(ctx, layer);
  endGroup(ctx);
  beginGroup(ctx, 'tethers', 'Tethers');
  const tethersDrawn = drawTethers(ctx, items, s.tethers);
  endGroup(ctx);
  const m = 40 / s.camera.zoom;
  const inView = s.index.itemsIn({ x: view.x - m, y: view.y - m, width: view.width + m * 2, height: view.height + m * 2 });
  beginGroup(ctx, 'icons', 'Icons');
  const iconsDrawn = drawIcons(ctx, items, inView);
  endGroup(ctx);
  beginGroup(ctx, 'text', 'Text and notes');
  const notesDrawn = drawNotes(ctx, items, inView);
  endGroup(ctx);

  const result = { roomsDrawn: visible.length, overlapAreasDrawn, regionLabelsDrawn, roomNamesDrawn, doorsDrawn, iconsDrawn, notesDrawn, tethersDrawn, wallsDrawn, levelsDrawn };
  if (!aids) return result;
  if (bounds) drawMapBounds(ctx, s, bounds);
  if (s.sheet.screenFrame.visible) drawScreenFrame(ctx, s);
  drawPartEditing(ctx, layer);
  drawSelection(ctx, layer);
  drawItemSelection(ctx, items);
  if (s.doorGhost) drawDoorGhost(ctx, s.doorGhost, s.camera, s.theme);
  if (s.iconGhost) drawIconGhost(ctx, s.iconGhost, s.camera, s.theme);
  if (s.guides) drawGuides(ctx, s, s.guides.lines, s.guides.gaps);
  if (s.marquee) drawMarquee(ctx, s, s.marquee);
  if (s.measure) drawMeasure(ctx, s.measure.rect, s.measure.text, layer);
  if (s.snapMarker) drawSnapMarker(ctx, s, s.snapMarker);
  return result;
}

// -------------------------------------------------------------------- grid --

/** What drawing a grid needs (a level draws one of its own, in tiles). */
export type GridScene = Pick<Scene, 'grid' | 'theme' | 'camera' | 'dpr'>;

export function drawGrid(ctx: CanvasRenderingContext2D, s: GridScene, area: Rect): void {
  const { grid, theme, camera } = s;
  const opacity = grid.opacity ?? theme.grid.opacity;
  const color = grid.color ?? theme.grid.color;
  if (opacity <= 0) return;
  const dots = grid.style === 'dots';
  const levels = gridLevels(grid.cellSize, grid.majorEvery, camera.zoom, dots ? MIN_DOT_PX : MIN_LINE_PX);

  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  for (const level of levels) {
    const alpha = Math.min(1, opacity * level.strength * (level.major ? theme.grid.majorBoost : 1));
    if (alpha <= 0.002) continue;
    ctx.globalAlpha = alpha;
    if (dots) drawDotLevel(ctx, s, area, level);
    else drawLineLevel(ctx, s, area, level);
  }
  ctx.globalAlpha = 1;
}

/** Snaps a screen coordinate to the device pixel grid so 1px lines stay crisp. */
function crisp(v: number, dpr: number, lineWidth: number): number {
  const devWidth = Math.round(lineWidth * dpr);
  const offset = devWidth % 2 === 1 ? 0.5 : 0;
  return (Math.round(v * dpr - offset) + offset) / dpr;
}

function drawLineLevel(ctx: CanvasRenderingContext2D, s: GridScene, area: Rect, level: GridLevel): void {
  const { camera, dpr } = s;
  const lw = level.major ? 1 : 1 / dpr;
  const sp = level.spacing;
  const top = (area.y - camera.y) * camera.zoom;
  const bottom = (area.y + area.height - camera.y) * camera.zoom;
  const left = (area.x - camera.x) * camera.zoom;
  const right = (area.x + area.width - camera.x) * camera.zoom;

  ctx.lineWidth = lw;
  ctx.beginPath();
  const [x0, x1] = lineRange(area.x, area.x + area.width, sp);
  for (let i = x0; i <= x1; i++) {
    if (level.skipEvery && i % level.skipEvery === 0) continue;
    const x = crisp((i * sp - camera.x) * camera.zoom, dpr, lw);
    ctx.moveTo(x, top);
    ctx.lineTo(x, bottom);
  }
  const [y0, y1] = lineRange(area.y, area.y + area.height, sp);
  for (let j = y0; j <= y1; j++) {
    if (level.skipEvery && j % level.skipEvery === 0) continue;
    const y = crisp((j * sp - camera.y) * camera.zoom, dpr, lw);
    ctx.moveTo(left, y);
    ctx.lineTo(right, y);
  }
  ctx.stroke();
}

function drawDotLevel(ctx: CanvasRenderingContext2D, s: GridScene, area: Rect, level: GridLevel): void {
  const { camera, dpr } = s;
  const size = (level.major ? 2.5 : 1.5) * Math.max(1, dpr / 2);
  const half = size / 2;
  const sp = level.spacing;
  const [x0, x1] = lineRange(area.x, area.x + area.width, sp);
  const [y0, y1] = lineRange(area.y, area.y + area.height, sp);
  ctx.beginPath();
  for (let j = y0; j <= y1; j++) {
    const y = Math.round(((j * sp - camera.y) * camera.zoom - half) * dpr) / dpr;
    const rowSkip = level.skipEvery !== null && j % level.skipEvery === 0;
    for (let i = x0; i <= x1; i++) {
      if (rowSkip && i % level.skipEvery! === 0) continue;
      const x = Math.round(((i * sp - camera.x) * camera.zoom - half) * dpr) / dpr;
      ctx.rect(x, y, size, size);
    }
  }
  ctx.fill();
}

// -------------------------------------------------------------- map bounds --

function drawMapBounds(ctx: CanvasRenderingContext2D, s: Scene, b: Rect): void {
  const a = worldToScreen(s.camera, b);
  const w = b.width * s.camera.zoom;
  const h = b.height * s.camera.zoom;
  // Darken everything outside the map.
  ctx.fillStyle = s.theme.mapBounds.outside;
  ctx.beginPath();
  ctx.rect(0, 0, s.width, s.height);
  ctx.rect(a.x, a.y, w, h);
  ctx.fill('evenodd');
  ctx.strokeStyle = s.theme.mapBounds.border;
  ctx.lineWidth = 1;
  ctx.strokeRect(crisp(a.x, s.dpr, 1), crisp(a.y, s.dpr, 1), Math.round(w), Math.round(h));
}

// ------------------------------------------------------------ screen frame --

export const FRAME_TAB_HEIGHT = 18;

export function screenFrameRect(sheet: Sheet, cellSize: number): Rect {
  const f = sheet.screenFrame;
  return { x: f.x, y: f.y, width: f.widthCells * cellSize, height: f.heightCells * cellSize };
}

export function screenFrameLabel(sheet: Sheet, gamePixelsPerCell: number | null): string {
  const f = sheet.screenFrame;
  let label = `Screen ${f.widthCells} × ${f.heightCells}`;
  if (gamePixelsPerCell) label += ` · ${f.widthCells * gamePixelsPerCell} × ${f.heightCells * gamePixelsPerCell} px`;
  return label;
}

const LABEL_FONT = '600 11px system-ui, -apple-system, "Segoe UI", sans-serif';

/** Screen-space rectangle of the frame's label tab (used for hit-testing too). */
export function frameTabRect(ctx: CanvasRenderingContext2D | null, frameScreen: Rect, label: string): Rect {
  let width = label.length * 6.4 + 12;
  if (ctx) {
    ctx.font = LABEL_FONT;
    width = ctx.measureText(label).width + 12;
  }
  return { x: frameScreen.x, y: frameScreen.y - FRAME_TAB_HEIGHT, width, height: FRAME_TAB_HEIGHT };
}

function drawScreenFrame(ctx: CanvasRenderingContext2D, s: Scene): void {
  const r = screenFrameRect(s.sheet, s.grid.cellSize);
  const p = worldToScreen(s.camera, r);
  const w = r.width * s.camera.zoom;
  const h = r.height * s.camera.zoom;
  const { color, labelColor, fill } = s.theme.screenFrame;

  ctx.fillStyle = fill;
  ctx.fillRect(p.x, p.y, w, h);
  ctx.strokeStyle = color;
  ctx.lineWidth = s.frameHot ? 2 : 1.5;
  ctx.setLineDash([6, 4]);
  ctx.strokeRect(p.x, p.y, w, h);
  ctx.setLineDash([]);

  const label = screenFrameLabel(s.sheet, s.gamePixelsPerCell);
  const tab = frameTabRect(ctx, { x: p.x, y: p.y, width: w, height: h }, label);
  ctx.globalAlpha = s.frameHot ? 1 : 0.85;
  ctx.fillStyle = color;
  ctx.fillRect(tab.x, tab.y, tab.width, tab.height);
  ctx.globalAlpha = 1;
  ctx.fillStyle = labelColor;
  ctx.textBaseline = 'middle';
  ctx.fillText(label, tab.x + 6, tab.y + tab.height / 2 + 0.5);
}

// ------------------------------------------------------- guides and marquee --

function drawGuides(ctx: CanvasRenderingContext2D, s: Scene, lines: Guide[], gaps: Gap[]): void {
  const { camera, dpr, theme } = s;
  const sx = (x: number) => crisp((x - camera.x) * camera.zoom, dpr, 1);
  const sy = (y: number) => crisp((y - camera.y) * camera.zoom, dpr, 1);
  ctx.strokeStyle = theme.guides.color;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (const g of lines) {
    if (g.axis === 'x') {
      ctx.moveTo(sx(g.at), sy(g.from) - 8);
      ctx.lineTo(sx(g.at), sy(g.to) + 8);
    } else {
      ctx.moveTo(sx(g.from) - 8, sy(g.at));
      ctx.lineTo(sx(g.to) + 8, sy(g.at));
    }
  }
  ctx.stroke();

  ctx.font = '600 10.5px system-ui, -apple-system, "Segoe UI", sans-serif';
  ctx.textBaseline = 'middle';
  for (const g of gaps) {
    const value = Math.round(((g.to - g.from) / s.cellSize) * 100) / 100;
    const a = g.axis === 'x' ? { x: sx(g.from), y: sy(g.at) } : { x: sx(g.at), y: sy(g.from) };
    const b = g.axis === 'x' ? { x: sx(g.to), y: sy(g.at) } : { x: sx(g.at), y: sy(g.to) };
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    if (length < 6) continue;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    // End ticks.
    const tx = g.axis === 'x' ? 0 : 4;
    const ty = g.axis === 'x' ? 4 : 0;
    ctx.moveTo(a.x - tx, a.y - ty);
    ctx.lineTo(a.x + tx, a.y + ty);
    ctx.moveTo(b.x - tx, b.y - ty);
    ctx.lineTo(b.x + tx, b.y + ty);
    ctx.stroke();
    if (length < 24) continue;
    const text = String(value);
    const w = ctx.measureText(text).width + 8;
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    ctx.fillStyle = theme.guides.color;
    ctx.beginPath();
    ctx.roundRect(mx - w / 2, my - 8, w, 16, 3);
    ctx.fill();
    ctx.fillStyle = theme.guides.text;
    ctx.textAlign = 'center';
    ctx.fillText(text, mx, my + 0.5);
    ctx.textAlign = 'start';
  }
}

export function drawMarquee(ctx: CanvasRenderingContext2D, s: Pick<Scene, 'theme' | 'camera' | 'dpr'>, r: Rect): void {
  const p = worldToScreen(s.camera, r);
  const w = r.width * s.camera.zoom;
  const h = r.height * s.camera.zoom;
  ctx.fillStyle = s.theme.marquee.fill;
  ctx.fillRect(p.x, p.y, w, h);
  ctx.strokeStyle = s.theme.marquee.stroke;
  ctx.lineWidth = 1;
  ctx.strokeRect(crisp(p.x, s.dpr, 1), crisp(p.y, s.dpr, 1), Math.round(w), Math.round(h));
}

// ------------------------------------------------------------- snap marker --

export function drawSnapMarker(ctx: CanvasRenderingContext2D, s: Pick<Scene, 'theme' | 'camera' | 'dpr'>, world: Vec): void {
  const p = worldToScreen(s.camera, world);
  const x = crisp(p.x, s.dpr, 1);
  const y = crisp(p.y, s.dpr, 1);
  ctx.strokeStyle = s.theme.cursor.color;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x - 6, y);
  ctx.lineTo(x + 6, y);
  ctx.moveTo(x, y - 6);
  ctx.lineTo(x, y + 6);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(p.x, p.y, 2.5, 0, Math.PI * 2);
  ctx.fillStyle = s.theme.cursor.color;
  ctx.fill();
}

// ---------------------------------------------------------------- helpers --

export function intersect(a: Rect, b: Rect): Rect | null {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const r = Math.min(a.x + a.width, b.x + b.width);
  const bt = Math.min(a.y + a.height, b.y + b.height);
  return r > x && bt > y ? { x, y, width: r - x, height: bt - y } : null;
}

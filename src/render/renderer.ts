import type { EditContext } from '../editor/editor';
import type { SheetIndex } from '../editor/sheetIndex';
import type { GridSettings, Rect, Sheet, Vec } from '../model/types';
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
  type RoomLayer,
} from './rooms';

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
  /** Size label during a draw or resize. */
  measure: { rect: Rect; text: string } | null;
}

/** Counts from the last frame, for tests and the status bar. */
export interface RenderResult {
  roomsDrawn: number;
  overlapAreasDrawn: number;
  regionLabelsDrawn: number;
  roomNamesDrawn: number;
}

export function renderScene(ctx: CanvasRenderingContext2D, s: Scene): RenderResult {
  ctx.setTransform(s.dpr, 0, 0, s.dpr, 0, 0);
  ctx.globalAlpha = 1;
  ctx.fillStyle = s.theme.canvas.background;
  ctx.fillRect(0, 0, s.width, s.height);

  const view = visibleWorldRect(s.camera, { width: s.width, height: s.height });
  const bounds = s.sheet.mapBounds;
  const gridArea = bounds ? intersect(view, bounds) : view;

  if (s.grid.visible && gridArea) drawGrid(ctx, s, gridArea);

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
    width: s.width,
    height: s.height,
    showRoomNames: s.showRoomNames,
  };
  const visible = drawRooms(ctx, layer);
  const overlapAreasDrawn = drawOverlaps(ctx, layer, visible);
  drawBlocked(ctx, layer);
  const roomNamesDrawn = drawRoomNames(ctx, layer, visible);
  const regionLabelsDrawn = drawRegionLabels(ctx, layer);

  if (bounds) drawMapBounds(ctx, s, bounds);
  if (s.sheet.screenFrame.visible) drawScreenFrame(ctx, s);
  drawPartEditing(ctx, layer);
  drawSelection(ctx, layer);
  if (s.measure) drawMeasure(ctx, s.measure.rect, s.measure.text, layer);
  if (s.snapMarker) drawSnapMarker(ctx, s, s.snapMarker);
  return { roomsDrawn: visible.length, overlapAreasDrawn, regionLabelsDrawn, roomNamesDrawn };
}

// -------------------------------------------------------------------- grid --

function drawGrid(ctx: CanvasRenderingContext2D, s: Scene, area: Rect): void {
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

function drawLineLevel(ctx: CanvasRenderingContext2D, s: Scene, area: Rect, level: GridLevel): void {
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

function drawDotLevel(ctx: CanvasRenderingContext2D, s: Scene, area: Rect, level: GridLevel): void {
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

// ------------------------------------------------------------- snap marker --

function drawSnapMarker(ctx: CanvasRenderingContext2D, s: Scene, world: Vec): void {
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

function intersect(a: Rect, b: Rect): Rect | null {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const r = Math.min(a.x + a.width, b.x + b.width);
  const bt = Math.min(a.y + a.height, b.y + b.height);
  return r > x && bt > y ? { x, y, width: r - x, height: bt - y } : null;
}

import { copySource } from '../editor/actions';
import type { Editor } from '../editor/editor';
import { contentBounds } from '../editor/presets';
import { SheetIndex } from '../editor/sheetIndex';
import type { MeasureText } from '../model/items';
import { tileSize } from '../model/levels';
import type { Project, Rect, Sheet } from '../model/types';
import { createTextMeasure } from '../render/items';
import { renderScene, type Scene } from '../render/renderer';
import { getTheme } from '../themes';
import type { Camera } from '../view/camera';
import { SvgContext } from './svgContext';

/**
 * PNG and SVG export. Both are drawn by the map renderer itself (SVG through
 * a recording context), so an export looks exactly like the map on screen
 * in the chosen theme, minus the editing aids: selection, handles, overlap
 * marks, map-size shading, the screen frame and tool previews.
 */

export type ExportFormat = 'png' | 'svg';
/** The whole map (its fixed size if set, else everything on the sheet), the selection, or what is on screen. */
export type ExportArea = 'map' | 'selection' | 'view';
export type ExportScale = 1 | 2 | 4;

export interface ExportOptions {
  format: ExportFormat;
  area: ExportArea;
  themeId: string;
  grid: boolean;
  /** PNG only: pixels per screen pixel. */
  scale: ExportScale;
  /** PNG only: leave the background out. */
  transparent: boolean;
  /** What a picture of an open level shows besides what is built in it. */
  level?: LevelShows;
}

export interface LevelShows {
  /** Jumps, routes, callouts, wires and trigger areas. */
  markup: boolean;
  zones: boolean;
  /** The rooms around it, with the levels next door. */
  neighbours: boolean;
}

/**
 * Chrome will not make a canvas larger than about 16,384 pixels a side, and
 * very large canvases can fail for lack of memory, so PNG exports are kept
 * within these.
 */
export const MAX_SIDE = 16384;
export const MAX_PIXELS = 16384 * 8192;

/** What the map shows, as switched on screen. */
export interface MapShows {
  tethers: 'all' | 'selected';
  /** The level inside each room. */
  levels: boolean;
}

/** What the person is looking at, for "current view" exports. */
export interface ViewState {
  camera: Camera;
  width: number;
  height: number;
}

/** What part of the map an image covers, and how big it is. */
export interface ImagePlan {
  /** Map rectangle exported. */
  rect: Rect;
  /** Screen pixels per map unit (1 = 100%). */
  zoom: number;
  /** Image size in screen pixels (the SVG's size). */
  width: number;
  height: number;
  /** Pixels per screen pixel in the PNG (the chosen scale, lowered if needed to fit). */
  scale: number;
  /** PNG size in pixels. */
  pixelWidth: number;
  pixelHeight: number;
  /** True when the chosen PNG scale was lowered to stay within Chrome's limits. */
  reduced: boolean;
}

export interface ExportPlan extends ImagePlan {
  sheet: Sheet;
}

export type PlanResult = { ok: true; plan: ExportPlan } | { ok: false; error: string };

/**
 * Works out what an export covers and how big it is. Whole map and selection
 * exports are drawn at 100% zoom with one grid cell of margin; a view export
 * is exactly what is on screen.
 */
export function planExport(doc: Project, sheet: Sheet, opts: ExportOptions, extra: { selectionSheet: Sheet | null; view: ViewState | null; measure?: MeasureText }): PlanResult {
  const cell = doc.settings.grid.cellSize;
  let target = sheet;
  let rect: Rect | null = null;
  let zoom = 1;
  if (opts.area === 'view') {
    const v = extra.view;
    if (!v || v.width <= 0 || v.height <= 0) return { ok: false, error: 'The map view is not open' };
    zoom = v.camera.zoom;
    rect = { x: v.camera.x, y: v.camera.y, width: v.width / zoom, height: v.height / zoom };
  } else if (opts.area === 'selection') {
    if (!extra.selectionSheet) return { ok: false, error: 'Select rooms, icons or notes to export' };
    target = extra.selectionSheet;
    rect = pad(visibleContent(target, extra.measure), cell);
    if (!rect) return { ok: false, error: 'Select rooms, icons or notes to export' };
  } else {
    rect = sheet.mapBounds ?? pad(visibleContent(sheet, extra.measure), cell);
    if (!rect) return { ok: false, error: 'There is nothing on this sheet to export yet' };
  }
  return { ok: true, plan: { sheet: target, ...sizeImage(rect, zoom, opts) } };
}

/** The size of an image of part of the map, within what Chrome can make. */
export function sizeImage(rect: Rect, zoom: number, opts: Pick<ExportOptions, 'format' | 'scale'>): ImagePlan {
  const width = Math.max(1, Math.round(rect.width * zoom));
  const height = Math.max(1, Math.round(rect.height * zoom));
  let scale: number = opts.format === 'png' ? opts.scale : 1;
  let reduced = false;
  if (opts.format === 'png') {
    const fit = Math.min(1, MAX_SIDE / (width * scale), MAX_SIDE / (height * scale), Math.sqrt(MAX_PIXELS / (width * scale * height * scale)));
    if (fit < 1) {
      // Lowered a little more than needed, so rounding never goes over.
      scale = Math.floor(scale * fit * 1000) / 1000;
      reduced = true;
    }
  }
  return { rect, zoom, width, height, scale, pixelWidth: Math.max(1, Math.round(width * scale)), pixelHeight: Math.max(1, Math.round(height * scale)), reduced };
}

/** Everything on shown layers: rooms, icons and notes (doors sit on room walls). */
function visibleContent(sheet: Sheet, measure?: MeasureText): Rect | null {
  const shown = new Set(sheet.layers.filter((l) => l.visible).map((l) => l.id));
  const roomShown = new Map(sheet.rooms.map((r) => [r.id, shown.has(r.layerId)]));
  const itemShown = (x: { layerId: string; roomId: string | null }) => shown.has(x.layerId) && (x.roomId === null || roomShown.get(x.roomId) !== false);
  return contentBounds(
    sheet.rooms.filter((r) => shown.has(r.layerId)),
    sheet.icons.filter(itemShown),
    sheet.notes.filter(itemShown),
    measure,
  );
}

function pad(r: Rect | null, m: number): Rect | null {
  return r && { x: r.x - m, y: r.y - m, width: r.width + m * 2, height: r.height + m * 2 };
}

/**
 * The selection as a sheet of its own: the selected rooms with their doors,
 * and the icons and notes in them or selected on their own. Null if nothing
 * that can be exported is selected.
 */
export function selectionSheet(editor: Editor): Sheet | null {
  const src = copySource(editor);
  if (src.rooms.length === 0 && src.icons.length === 0 && src.notes.length === 0) return null;
  return { ...editor.activeSheet, rooms: src.rooms, doors: src.doors, icons: src.icons, notes: src.notes };
}

/** The renderer's scene for an export: no selection, no previews, no editing aids. */
export function exportScene(doc: Project, plan: ExportPlan, opts: ExportOptions, show: MapShows): Scene {
  const theme = getTheme(opts.themeId);
  const measure = createTextMeasure(theme.note.font);
  const index = new SheetIndex();
  index.setTextMeasure(measure);
  index.sync(plan.sheet);
  const grid = doc.settings.grid;
  return {
    sheet: plan.sheet,
    grid: { ...grid, visible: opts.grid },
    gamePixelsPerCell: doc.settings.scale.gamePixelsPerCell,
    theme,
    camera: { x: plan.rect.x, y: plan.rect.y, zoom: plan.zoom },
    width: plan.width,
    height: plan.height,
    dpr: opts.format === 'png' ? plan.scale : 1,
    snapMarker: null,
    frameHot: false,
    index,
    selection: new Set(),
    partSelection: new Set(),
    context: { kind: 'map' },
    showRoomNames: doc.settings.showRoomNames,
    blocked: new Set(),
    handles: null,
    handleCorners: false,
    measure: null,
    guides: null,
    marquee: null,
    cellSize: grid.cellSize,
    requirements: new Map(doc.requirements.map((r) => [r.id, r])),
    doorGhost: null,
    iconGhost: null,
    tethers: show.tethers,
    levelTile: show.levels ? tileSize(doc.settings) : null,
    editingNote: null,
    measureText: measure,
    background: !(opts.format === 'png' && opts.transparent),
    aids: false,
  };
}

type Draw = (ctx: CanvasRenderingContext2D) => void;

/** The SVG document for an export. */
export function renderSvg(doc: Project, plan: ExportPlan, opts: ExportOptions, show: MapShows, title = ''): string {
  return svgOf(plan, title, (ctx) => renderScene(ctx, exportScene(doc, plan, opts, show)));
}

/** The PNG for an export. Throws if the browser cannot make a canvas that size. */
export function renderPng(doc: Project, plan: ExportPlan, opts: ExportOptions, show: MapShows): Promise<Blob> {
  return pngOf(plan, opts, (ctx) => renderScene(ctx, exportScene(doc, plan, opts, show)));
}

export function svgOf(plan: ImagePlan, title: string, draw: Draw): string {
  const ctx = new SvgContext(plan.width, plan.height, title);
  draw(ctx as unknown as CanvasRenderingContext2D);
  return ctx.toString();
}

/**
 * Drawn here, then made into a file by a worker: in the page itself Chrome
 * only does that when nothing else is going on, and can stall for seconds.
 */
export async function pngOf(plan: ImagePlan, opts: Pick<ExportOptions, 'transparent'>, draw: Draw): Promise<Blob> {
  const canvas = new OffscreenCanvas(plan.pixelWidth, plan.pixelHeight);
  const ctx = canvas.getContext('2d', { alpha: opts.transparent });
  if (ctx) draw(ctx as unknown as CanvasRenderingContext2D);
  const blob = ctx && (await encodePng(canvas.transferToImageBitmap()));
  if (!blob) throw new Error('The image is too large for this browser; try a smaller scale');
  return blob;
}

function encodePng(picture: ImageBitmap): Promise<Blob | null> {
  const worker = new Worker(new URL('./pngWorker.ts', import.meta.url), { type: 'module' });
  return new Promise<Blob | null>((resolve) => {
    worker.onmessage = (e: MessageEvent<Blob | null>) => resolve(e.data);
    worker.onerror = () => resolve(null);
    worker.postMessage(picture, [picture]);
  }).finally(() => worker.terminate());
}

/** "Deep Hollow – Upper Caverns" (just the project's name when it has one sheet). */
export function exportName(doc: Project, sheet: Sheet): string {
  return doc.sheets.length > 1 ? `${doc.name} – ${sheet.name}` : doc.name;
}

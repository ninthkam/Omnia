import { contentBounds, presetBounds } from '../editor/presets';
import { SheetIndex } from '../editor/sheetIndex';
import { LevelIndex } from '../editor/levelIndex';
import { levelPresetBounds } from '../editor/levelPresets';
import { inflateRect } from '../geometry/rect';
import { cameraSize, playerHeight, tileSize } from '../model/levels';
import { createSheet, DEFAULT_GRID, DEFAULT_SCREEN_FRAME } from '../model/project';
import { createRoom } from '../model/rooms';
import type { Layer, LevelPreset, Preset, ProjectSettings, Rect, Requirement, Room, Sheet } from '../model/types';
import type { Theme } from '../themes/theme';
import { fitRect } from '../view/camera';
import { createTextMeasure } from './items';
import { renderLevel } from './level';
import { renderScene } from './renderer';

export const THUMB_WIDTH = 132;
export const THUMB_HEIGHT = 84;

/**
 * Preset thumbnails are drawn from the preset's own data with the map
 * renderer, so they always match the theme. Each preset (presets never
 * change in place) is drawn once per theme and kept as an image URL.
 */
const cache = new WeakMap<Preset | LevelPreset, Map<string, string>>();

function cached(preset: Preset | LevelPreset, key: string, draw: () => string): string {
  let byKey = cache.get(preset);
  if (!byKey) cache.set(preset, (byKey = new Map()));
  let url = byKey.get(key);
  if (url === undefined) byKey.set(key, (url = draw()));
  return url;
}

export function presetThumbnail(preset: Preset, theme: Theme): string {
  return cached(preset, theme.id, () => drawThumbnail(preset, theme));
}

/** The same for a level preset. The size of tiles and of the player are the world's, so a change to those draws it again. */
export function levelPresetThumbnail(preset: LevelPreset, theme: Theme, settings: ProjectSettings): string {
  const { tilesPerCell, playerHeight: tall } = settings.scale;
  return cached(preset, `${theme.id} ${tilesPerCell} ${tall}`, () => drawLevelThumbnail(preset, theme, settings));
}

/** Drawn as the middle of a level in a room so large that its walls are out of the picture. */
function drawLevelThumbnail(preset: LevelPreset, theme: Theme, settings: ProjectSettings): string {
  const player = playerHeight(settings);
  const bounds = levelPresetBounds(preset, player);
  const surface = createSurface(THUMB_WIDTH, THUMB_HEIGHT);
  if (!bounds || !surface) return '';
  const { ctx, dpr } = surface;
  const [width, height] = [THUMB_WIDTH, THUMB_HEIGHT];
  const tile = tileSize(settings);
  // A lone lever or figure is shown with some space round it.
  const roomy = inflateRect(bounds, tile / 2);
  const camera = fitRect(roomy, { width, height }, 6, 4);
  const far = Math.max(width, height) / camera.zoom;
  const sheet = createSheet();
  const room: Room = { ...createRoom(inflateRect(roomy, far * 2), sheet.layers[0]!.id, ''), level: { x: 0, y: 0, elements: preset.elements } };
  const measure = createTextMeasure(theme.note.font);
  const index = new SheetIndex();
  index.setTextMeasure(measure);
  index.sync({ ...sheet, rooms: [room] });
  const none: ReadonlySet<string> = new Set();
  renderLevel(ctx, {
    room,
    index,
    grid: { ...DEFAULT_GRID, visible: false },
    tile,
    tilesPerCell: settings.scale.tilesPerCell,
    origin: { x: 0, y: 0 },
    theme,
    camera,
    width,
    height,
    dpr,
    requirements: new Map(preset.requirements.map((r) => [r.id, r])),
    showRoomNames: false,
    snapMarker: null,
    hoverTile: null,
    marquee: null,
    ink: null,
    inkRoute: null,
    eraser: null,
    measure: null,
    contents: preset.elements,
    player,
    itemGhost: null,
    figureGhost: null,
    triggerGhost: null,
    wireDraft: null,
    zoneGhost: null,
    screen: cameraSize(settings),
    photos: null,
    terrain: new LevelIndex().sync(preset.elements, player, measure),
    elementSelection: none,
    elementHandles: null,
    shapePoints: null,
    selectedBeat: null,
    calloutTyping: null,
  });
  return surface.canvas.toDataURL();
}

function createSurface(width: number, height: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; dpr: number } | null {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const canvas = document.createElement('canvas');
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  const ctx = canvas.getContext('2d');
  return ctx && { canvas, ctx, dpr };
}

/** A sheet holding only the preset's contents, with every layer they use shown. */
export function presetSheet(preset: Preset): Sheet {
  const layerIds = new Set([...preset.rooms, ...preset.doors, ...preset.icons, ...preset.notes].map((x) => x.layerId));
  const layers: Layer[] = [...layerIds].map((id) => ({ id, name: '', visible: true, locked: false, opacity: 1 }));
  return {
    id: `preset:${preset.id}`,
    name: preset.name,
    mapBounds: null,
    screenFrame: { ...DEFAULT_SCREEN_FRAME, visible: false },
    layers,
    groups: preset.groups,
    regions: preset.regions,
    rooms: preset.rooms,
    doors: preset.doors,
    icons: preset.icons,
    notes: preset.notes,
  };
}

function drawThumbnail(preset: Preset, theme: Theme): string {
  const measure = createTextMeasure(theme.note.font);
  const bounds = presetBounds(preset, measure);
  if (!bounds) return '';
  return drawSheet(presetSheet(preset), preset.requirements, theme, bounds, THUMB_WIDTH, THUMB_HEIGHT, { padding: 8, maxZoom: 2, names: false });
}

/**
 * A picture of a whole sheet (the start menu's Continue card), fitted to
 * what is on it, with room names left out. Empty string if there is nothing.
 */
export function sheetThumbnail(sheet: Sheet, requirements: readonly Requirement[], theme: Theme, width: number, height: number): string {
  const measure = createTextMeasure(theme.note.font);
  const bounds = contentBounds(sheet.rooms, sheet.icons, sheet.notes, measure);
  if (!bounds) return '';
  return drawSheet(sheet, requirements, theme, bounds, width, height, { padding: 12, maxZoom: 1, names: false });
}

function drawSheet(
  sheet: Sheet,
  requirements: readonly Requirement[],
  theme: Theme,
  bounds: Rect,
  width: number,
  height: number,
  opts: { padding: number; maxZoom: number; names: boolean },
): string {
  const surface = createSurface(width, height);
  if (!surface) return '';
  const { canvas, ctx, dpr } = surface;
  const measure = createTextMeasure(theme.note.font);
  const index = new SheetIndex();
  index.setTextMeasure(measure);
  index.sync(sheet);
  renderScene(ctx, {
    sheet,
    grid: { ...DEFAULT_GRID, visible: false },
    gamePixelsPerCell: null,
    theme,
    camera: fitRect(bounds, { width, height }, opts.padding, opts.maxZoom),
    width,
    height,
    dpr,
    snapMarker: null,
    frameHot: false,
    index,
    selection: new Set(),
    partSelection: new Set(),
    context: { kind: 'map' },
    showRoomNames: opts.names,
    blocked: new Set(),
    handles: null,
    handleCorners: false,
    measure: null,
    guides: null,
    marquee: null,
    cellSize: DEFAULT_GRID.cellSize,
    requirements: new Map(requirements.map((r) => [r.id, r])),
    doorGhost: null,
    iconGhost: null,
    tethers: 'selected',
    editingNote: null,
    measureText: measure,
    aids: false,
    regionNames: opts.names,
  });
  return canvas.toDataURL();
}

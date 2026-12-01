import { contentBounds, presetBounds } from '../editor/presets';
import { SheetIndex } from '../editor/sheetIndex';
import { DEFAULT_GRID, DEFAULT_SCREEN_FRAME } from '../model/project';
import type { Layer, Preset, Rect, Requirement, Sheet } from '../model/types';
import type { Theme } from '../themes/theme';
import { fitRect } from '../view/camera';
import { createTextMeasure } from './items';
import { renderScene } from './renderer';

export const THUMB_WIDTH = 132;
export const THUMB_HEIGHT = 84;

/**
 * Preset thumbnails are drawn from the preset's own data with the map
 * renderer, so they always match the theme. Each preset (presets never
 * change in place) is drawn once per theme and kept as an image URL.
 */
const cache = new WeakMap<Preset, Map<string, string>>();

export function presetThumbnail(preset: Preset, theme: Theme): string {
  let byTheme = cache.get(preset);
  if (!byTheme) cache.set(preset, (byTheme = new Map()));
  let url = byTheme.get(theme.id);
  if (url === undefined) {
    url = drawThumbnail(preset, theme);
    byTheme.set(theme.id, url);
  }
  return url;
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
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const canvas = document.createElement('canvas');
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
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

import { createCharacter, FIRST_CHARACTER } from './characters';
import { newId } from './ids';
import { CURRENT_SCHEMA_VERSION } from './schema';
import type { GridSettings, Layer, Project, ProjectSettings, ScaleSettings, ScreenFrame, Sheet } from './types';

export const DEFAULT_GRID: GridSettings = {
  visible: true,
  cellSize: 32,
  majorEvery: 4,
  style: 'lines',
  color: null,
  opacity: null,
  mode: 'snap',
  snapDivision: 1,
};

export const DEFAULT_SCALE: ScaleSettings = {
  gamePixelsPerCell: null,
  tilesPerCell: 4,
  playerHeight: 2,
  cameraWidth: 32,
  cameraHeight: 18,
};

export const DEFAULT_SETTINGS: ProjectSettings = {
  // Classic Draft (src/themes); the model holds only the id.
  themeId: 'classic-draft',
  grid: DEFAULT_GRID,
  scale: DEFAULT_SCALE,
  overlapPolicy: 'flag',
  showRoomNames: true,
  doorResize: 'stay',
};

export const DEFAULT_SCREEN_FRAME: ScreenFrame = {
  visible: true,
  x: 0,
  y: 0,
  widthCells: 16,
  heightCells: 9,
};

export const DEFAULT_LAYER_NAMES = ['Reference', 'Rooms', 'Doors', 'Icons', 'Annotations'] as const;

export function createLayer(name: string): Layer {
  return { id: newId(), name, visible: true, locked: false, opacity: 1 };
}

export function createSheet(name = 'World'): Sheet {
  return {
    id: newId(),
    name,
    mapBounds: null,
    screenFrame: { ...DEFAULT_SCREEN_FRAME },
    layers: DEFAULT_LAYER_NAMES.map(createLayer),
    groups: [],
    regions: [],
    rooms: [],
    doors: [],
    icons: [],
    notes: [],
  };
}

export function createProject(name = 'Untitled world'): Project {
  return {
    format: 'omnia-project',
    schemaVersion: CURRENT_SCHEMA_VERSION,
    id: newId(),
    name,
    settings: { ...DEFAULT_SETTINGS, grid: { ...DEFAULT_GRID }, scale: { ...DEFAULT_SCALE } },
    requirements: [],
    characters: [createCharacter(FIRST_CHARACTER)],
    play: { characterId: FIRST_CHARACTER, lacks: [] },
    presets: [],
    levelPresets: [],
    pictures: [],
    sheets: [createSheet()],
  };
}

export function findSheet(doc: Project, sheetId: string): Sheet {
  const sheet = doc.sheets.find((s) => s.id === sheetId);
  if (!sheet) throw new Error(`Sheet not found: ${sheetId}`);
  return sheet;
}

/** The layer new items of a kind go on: the layer with that default name, else the active layer. */
export function layerFor(sheet: Sheet, name: (typeof DEFAULT_LAYER_NAMES)[number], activeLayerId: string): string {
  return (sheet.layers.find((l) => l.name === name) ?? sheet.layers.find((l) => l.id === activeLayerId) ?? sheet.layers[0]!).id;
}

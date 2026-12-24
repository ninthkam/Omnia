import { clampCamera, clampPlayerHeight, clampTilesPerCell } from '../model/levels';
import { findSheet } from '../model/project';
import type { GridSettings, Project, ProjectSettings, ScaleSettings, ScreenFrame, Sheet } from '../model/types';
import type { Command, Lens } from './command';
import { patchCommand } from './patch';

// ------------------------------------------------------------------ lenses --

export const gridLens: Lens<GridSettings> = {
  get: (d) => d.settings.grid,
  set: (d, grid) => ({ ...d, settings: { ...d.settings, grid } }),
};

export const settingsLens: Lens<ProjectSettings> = {
  get: (d) => d.settings,
  set: (d, settings) => ({ ...d, settings }),
};

export const scaleLens: Lens<ScaleSettings> = {
  get: (d) => d.settings.scale,
  set: (d, scale) => ({ ...d, settings: { ...d.settings, scale } }),
};

export function sheetLens(sheetId: string): Lens<Sheet> {
  return {
    get: (d) => findSheet(d, sheetId),
    set: (d, sheet) => ({ ...d, sheets: d.sheets.map((s) => (s.id === sheetId ? sheet : s)) }),
  };
}

export function screenFrameLens(sheetId: string): Lens<ScreenFrame> {
  const sheet = sheetLens(sheetId);
  return {
    get: (d) => sheet.get(d).screenFrame,
    set: (d, screenFrame) => sheet.set(d, { ...sheet.get(d), screenFrame }),
  };
}

// ---------------------------------------------------------------- commands --

const GRID_LABELS: Partial<Record<keyof GridSettings, string>> = {
  visible: 'Show or hide grid',
  cellSize: 'Change cell size',
  majorEvery: 'Change major line spacing',
  style: 'Change grid style',
  color: 'Change grid colour',
  opacity: 'Change grid opacity',
  mode: 'Toggle snap to grid',
  snapDivision: 'Change snap increment',
};

function labelFor<T>(labels: Partial<Record<keyof T, string>>, patch: Partial<T>, fallback: string): string {
  const keys = Object.keys(patch) as (keyof T)[];
  return keys.length === 1 ? (labels[keys[0]!] ?? fallback) : fallback;
}

export function setGrid(doc: Project, patch: Partial<GridSettings>): Command | null {
  return patchCommand(labelFor(GRID_LABELS, patch, 'Change grid settings'), gridLens, doc, patch);
}

export function setOverlapPolicy(doc: Project, overlapPolicy: ProjectSettings['overlapPolicy']): Command | null {
  return patchCommand(
    overlapPolicy === 'block' ? 'Block overlaps' : 'Flag overlaps',
    settingsLens,
    doc,
    { overlapPolicy },
  );
}

export function setDoorResize(doc: Project, doorResize: ProjectSettings['doorResize']): Command | null {
  return patchCommand('Change how doors follow resizes', settingsLens, doc, { doorResize });
}

export function setShowRoomNames(doc: Project, showRoomNames: boolean): Command | null {
  return patchCommand('Show or hide room names', settingsLens, doc, { showRoomNames });
}

/** Restyles the whole project; the map data is unchanged. */
export function setTheme(doc: Project, themeId: string): Command | null {
  return patchCommand('Change theme', settingsLens, doc, { themeId });
}

export function setScale(doc: Project, patch: Partial<ScaleSettings>): Command | null {
  return patchCommand('tilesPerCell' in patch ? 'Change level tile size' : 'Change game pixel scale', scaleLens, doc, patch);
}

/** Level tiles along one map cell. Levels are re-gridded; nothing drawn in them moves. */
export function setTilesPerCell(doc: Project, tiles: number): Command | null {
  return setScale(doc, { tilesPerCell: clampTilesPerCell(tiles) });
}

/** How tall the player figure is, in tiles, in every level. */
export function setPlayerHeight(doc: Project, tiles: number): Command | null {
  return patchCommand('Change player height', scaleLens, doc, { playerHeight: clampPlayerHeight(tiles) });
}

/** How much of a level one camera view shows, in tiles, in every level. */
export function setCameraSize(doc: Project, size: Partial<Pick<ScaleSettings, 'cameraWidth' | 'cameraHeight'>>): Command | null {
  const { cameraWidth, cameraHeight } = { ...doc.settings.scale, ...size };
  return patchCommand('Change camera size', scaleLens, doc, { cameraWidth: clampCamera(cameraWidth, 32), cameraHeight: clampCamera(cameraHeight, 18) });
}

export function setSheetProps(
  doc: Project,
  sheetId: string,
  patch: Partial<Pick<Sheet, 'name' | 'mapBounds'>>,
): Command | null {
  const label = 'mapBounds' in patch ? 'Change map size' : 'Rename sheet';
  return patchCommand(label, sheetLens(sheetId), doc, patch);
}

export function setScreenFrame(doc: Project, sheetId: string, patch: Partial<ScreenFrame>): Command | null {
  const keys = Object.keys(patch);
  const label = keys.every((k) => k === 'x' || k === 'y')
    ? 'Move screen frame'
    : keys.length === 1 && keys[0] === 'visible'
      ? 'Show or hide screen frame'
      : 'Change screen frame';
  return patchCommand(label, screenFrameLens(sheetId), doc, patch);
}

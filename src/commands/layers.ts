import { createLayer, findSheet } from '../model/project';
import type { Layer, Project, Sheet } from '../model/types';
import { compound, type Command } from './command';
import { patchCommand } from './patch';
import { removeRooms, setSheetList } from './rooms';
import { sheetLens } from './settings';

/**
 * Layer commands. A sheet's layers are stored bottom to top: the last layer
 * is drawn on top. Every change here is undoable, including showing, hiding
 * and locking.
 */

/** "Layer 1", "Layer 2", ... skipping names already used. */
export function nextLayerName(layers: readonly Layer[]): string {
  const used = new Set(layers.map((l) => l.name));
  for (let i = 1; ; i++) if (!used.has(`Layer ${i}`)) return `Layer ${i}`;
}

/** Adds a layer at `index` (bottom = 0); by default on top. */
export function addLayer(doc: Project, sheetId: string, layer: Layer = createLayer(nextLayerName(findSheet(doc, sheetId).layers)), index?: number): Command | null {
  const layers = [...findSheet(doc, sheetId).layers];
  layers.splice(index ?? layers.length, 0, layer);
  return setSheetList(doc, sheetId, 'layers', layers, 'Add layer');
}

export function updateLayer(
  doc: Project,
  sheetId: string,
  id: string,
  patch: Partial<Omit<Layer, 'id'>>,
  label = layerLabel(patch),
): Command | null {
  const layers = findSheet(doc, sheetId).layers;
  const layer = layers.find((l) => l.id === id);
  if (!layer) return null;
  const next = { ...layer, ...patch };
  if ((Object.keys(patch) as (keyof Layer)[]).every((k) => layer[k] === next[k])) return null;
  return setSheetList(doc, sheetId, 'layers', layers.map((l) => (l.id === id ? next : l)), label);
}

function layerLabel(patch: Partial<Layer>): string {
  if ('visible' in patch) return patch.visible ? 'Show layer' : 'Hide layer';
  if ('locked' in patch) return patch.locked ? 'Lock layer' : 'Unlock layer';
  if ('opacity' in patch) return 'Layer opacity';
  if ('name' in patch) return 'Rename layer';
  return 'Change layer';
}

/** Moves a layer to a new position (bottom = 0). */
export function moveLayer(doc: Project, sheetId: string, id: string, toIndex: number): Command | null {
  const layers = [...findSheet(doc, sheetId).layers];
  const from = layers.findIndex((l) => l.id === id);
  if (from < 0) return null;
  const to = Math.max(0, Math.min(layers.length - 1, toIndex));
  if (to === from) return null;
  const [layer] = layers.splice(from, 1);
  layers.splice(to, 0, layer!);
  return setSheetList(doc, sheetId, 'layers', layers, 'Reorder layers');
}

/** Number of items (rooms, doors, icons, notes) on a layer. */
export function layerItemCount(sheet: Sheet, id: string): number {
  return (
    sheet.rooms.filter((r) => r.layerId === id).length +
    sheet.doors.filter((d) => d.layerId === id).length +
    sheet.icons.filter((i) => i.layerId === id).length +
    sheet.notes.filter((n) => n.layerId === id).length
  );
}

/** Deletes a layer and every item on it. The last layer cannot be deleted. */
export function deleteLayer(doc: Project, sheetId: string, id: string): Command | null {
  const sheet = findSheet(doc, sheetId);
  if (sheet.layers.length <= 1 || !sheet.layers.some((l) => l.id === id)) return null;
  const parts: Command[] = [];
  const rooms = sheet.rooms.filter((r) => r.layerId === id).map((r) => r.id);
  const removeRoomsCmd = rooms.length ? removeRooms(doc, sheetId, rooms) : null;
  if (removeRoomsCmd) parts.push(removeRoomsCmd);
  const after = removeRoomsCmd ? removeRoomsCmd.apply(doc) : doc;
  const rest = findSheet(after, sheetId);
  const sheetPatch = patchCommand('Delete layer', sheetLens(sheetId), after, {
    layers: rest.layers.filter((l) => l.id !== id),
    doors: rest.doors.filter((d) => d.layerId !== id),
    icons: rest.icons.filter((i) => i.layerId !== id),
    notes: rest.notes.filter((n) => n.layerId !== id),
  });
  if (sheetPatch) parts.push(sheetPatch);
  return compound('Delete layer', parts);
}

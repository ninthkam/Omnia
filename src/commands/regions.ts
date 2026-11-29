import { newId } from '../model/ids';
import { descendantIds } from '../model/regions';
import type { Project, Region } from '../model/types';
import { compound, type Command } from './command';
import { setRoomProps, setSheetList } from './rooms';
import { sheetLens } from './settings';

/** Region commands. Regions nest through parentId; colour is inherited downwards. */

export function createRegion(name: string, color: string | null, parentId: string | null = null): Region {
  return { id: newId(), name, parentId, color };
}

/** Adds a region, optionally putting rooms into it, as one undo step. */
export function addRegion(doc: Project, sheetId: string, region: Region, roomIds: string[] = []): Command | null {
  const sheet = sheetLens(sheetId).get(doc);
  const add = setSheetList(doc, sheetId, 'regions', [...sheet.regions, region], 'New region')!;
  if (roomIds.length === 0) return add;
  const assign = setRoomProps(add.apply(doc), sheetId, roomIds, { regionId: region.id }, 'New region');
  return assign ? compound('New region', [add, assign]) : add;
}

/** Renames, recolours or moves a region. Refuses to nest a region inside itself. */
export function updateRegion(
  doc: Project,
  sheetId: string,
  id: string,
  patch: Partial<Pick<Region, 'name' | 'color' | 'parentId'>>,
): Command | null {
  const sheet = sheetLens(sheetId).get(doc);
  if (patch.parentId && descendantIds(sheet.regions, id).has(patch.parentId)) return null;
  const label =
    'parentId' in patch ? 'Move region' : 'color' in patch ? 'Change region colour' : 'Rename region';
  const next = sheet.regions.map((r) => (r.id === id ? { ...r, ...patch } : r));
  return setSheetList(doc, sheetId, 'regions', next, label);
}

/**
 * Deletes a region. Its child regions move up to its parent, and its rooms
 * are left without a region (they keep their own colour, if any).
 */
export function deleteRegion(doc: Project, sheetId: string, id: string): Command | null {
  const sheet = sheetLens(sheetId).get(doc);
  const region = sheet.regions.find((r) => r.id === id);
  if (!region) return null;
  const regions = sheet.regions
    .filter((r) => r.id !== id)
    .map((r) => (r.parentId === id ? { ...r, parentId: region.parentId } : r));
  const list = setSheetList(doc, sheetId, 'regions', regions, 'Delete region')!;
  const roomIds = sheet.rooms.filter((r) => r.regionId === id).map((r) => r.id);
  const unassign = roomIds.length ? setRoomProps(doc, sheetId, roomIds, { regionId: null }, 'Delete region') : null;
  return unassign ? compound('Delete region', [unassign, list]) : list;
}

import { newId } from '../model/ids';
import { cloneLevel, relinkLevel } from '../model/levels';
import { createSheet } from '../model/project';
import type { Project, Sheet } from '../model/types';
import type { Command, Lens } from './command';
import { patchCommand } from './patch';

/** Map sheet commands: add, delete, reorder and duplicate. Renaming is `setSheetProps`. */

const sheetsLens: Lens<Project> = { get: (d) => d, set: (_d, v) => v };

function setSheets(doc: Project, sheets: Sheet[], label: string): Command | null {
  return patchCommand(label, sheetsLens, doc, { sheets });
}

/** "Sheet 2", "Sheet 3", ... (the first unused number). */
export function nextSheetName(doc: Project): string {
  const used = new Set(doc.sheets.map((s) => s.name));
  for (let i = doc.sheets.length + 1; ; i++) if (!used.has(`Sheet ${i}`)) return `Sheet ${i}`;
}

/** Adds a sheet (a new empty one by default) after `afterId`, or at the end. */
export function addSheet(doc: Project, sheet: Sheet = createSheet(nextSheetName(doc)), afterId: string | null = null, label = 'New sheet'): Command | null {
  const at = afterId ? doc.sheets.findIndex((s) => s.id === afterId) + 1 : doc.sheets.length;
  const sheets = [...doc.sheets];
  sheets.splice(at > 0 ? at : sheets.length, 0, sheet);
  return setSheets(doc, sheets, label);
}

/** Deletes a sheet. The last sheet cannot be deleted. */
export function deleteSheet(doc: Project, id: string): Command | null {
  if (doc.sheets.length <= 1 || !doc.sheets.some((s) => s.id === id)) return null;
  return setSheets(doc, doc.sheets.filter((s) => s.id !== id), 'Delete sheet');
}

/** Moves a sheet to a new position in the tab order. */
export function moveSheet(doc: Project, id: string, toIndex: number): Command | null {
  const from = doc.sheets.findIndex((s) => s.id === id);
  if (from < 0) return null;
  const sheets = [...doc.sheets];
  const [sheet] = sheets.splice(from, 1);
  sheets.splice(Math.max(0, Math.min(toIndex, sheets.length)), 0, sheet!);
  return setSheets(doc, sheets, 'Reorder sheets');
}

/** A copy of a sheet placed after it, with new ids for everything on it. */
export function duplicateSheet(doc: Project, id: string): { command: Command; sheetId: string } | null {
  const sheet = doc.sheets.find((s) => s.id === id);
  if (!sheet) return null;
  const used = new Set(doc.sheets.map((s) => s.name));
  let name = `${sheet.name} copy`;
  for (let i = 2; used.has(name); i++) name = `${sheet.name} copy ${i}`;
  const copy = { ...reIdSheet(sheet), name };
  const command = addSheet(doc, copy, id, 'Duplicate sheet');
  return command ? { command, sheetId: copy.id } : null;
}

/**
 * The same sheet with a new id for every item, and every reference between
 * items (layer, region, group, room, part, door connection) updated to match.
 * Fields this build does not know are kept.
 */
export function reIdSheet(sheet: Sheet): Sheet {
  const ids = new Map<string, string>();
  const fresh = (old: string) => {
    let id = ids.get(old);
    if (!id) ids.set(old, (id = newId()));
    return id;
  };
  const ref = (old: string | null) => (old === null ? null : (ids.get(old) ?? old));
  const layers = sheet.layers.map((l) => ({ ...l, id: fresh(l.id) }));
  const groups = sheet.groups.map((g) => ({ ...g, id: fresh(g.id) }));
  sheet.regions.forEach((r) => fresh(r.id));
  const regions = sheet.regions.map((r) => ({ ...r, id: ids.get(r.id)!, parentId: ref(r.parentId) }));
  sheet.rooms.forEach((r) => fresh(r.id));
  const cloned = sheet.rooms.map((r) => ({
    ...r,
    id: ids.get(r.id)!,
    layerId: ref(r.layerId)!,
    regionId: ref(r.regionId),
    groupId: ref(r.groupId),
    parts: r.parts.map((p) => ({ ...p, id: fresh(p.id) })),
    level: cloneLevel(r.level, ids),
  }));
  const doors = sheet.doors.map((d) => ({
    ...d,
    id: fresh(d.id),
    layerId: ref(d.layerId)!,
    roomId: ref(d.roomId)!,
    partId: ref(d.partId)!,
    toRoomId: ref(d.toRoomId),
  }));
  const icons = sheet.icons.map((i) => ({ ...i, id: fresh(i.id), layerId: ref(i.layerId)!, roomId: ref(i.roomId) }));
  const rooms = cloned.map((r) => ({ ...r, level: relinkLevel(r.level, ids) }));
  const notes = sheet.notes.map((n) => ({ ...n, id: fresh(n.id), layerId: ref(n.layerId)!, roomId: ref(n.roomId) }));
  return { ...sheet, id: newId(), layers, groups, regions, rooms, doors, icons, notes };
}

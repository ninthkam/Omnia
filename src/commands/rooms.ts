import type { Group, Layer, Project, Region, Room, Sheet } from '../model/types';
import { translateRoom } from '../model/rooms';
import { compound, type Command } from './command';
import { patchCommand } from './patch';
import { sheetLens } from './settings';

/**
 * Room commands. Rooms are kept in an array whose order is the drawing order
 * (later rooms are drawn on top), so removal remembers where each room was.
 */

function updateSheet(doc: Project, sheetId: string, fn: (s: Sheet) => Sheet): Project {
  const lens = sheetLens(sheetId);
  return lens.set(doc, fn(lens.get(doc)));
}

export function addRooms(sheetId: string, rooms: Room[], label = rooms.length === 1 ? 'Draw room' : 'Add rooms'): Command | null {
  if (rooms.length === 0) return null;
  const ids = new Set(rooms.map((r) => r.id));
  return {
    label,
    apply: (d) => updateSheet(d, sheetId, (s) => ({ ...s, rooms: [...s.rooms, ...rooms] })),
    revert: (d) => updateSheet(d, sheetId, (s) => ({ ...s, rooms: s.rooms.filter((r) => !ids.has(r.id)) })),
  };
}

/** Removes rooms; any group left with no rooms is removed too, in the same undo step. */
export function removeRooms(doc: Project, sheetId: string, ids: Iterable<string>, label = 'Delete'): Command | null {
  const idSet = new Set(ids);
  const sheet = sheetLens(sheetId).get(doc);
  const removed: { index: number; room: Room }[] = [];
  sheet.rooms.forEach((room, index) => {
    if (idSet.has(room.id)) removed.push({ index, room });
  });
  if (removed.length === 0) return null;
  const core: Command = {
    label,
    apply: (d) => updateSheet(d, sheetId, (s) => ({ ...s, rooms: s.rooms.filter((r) => !idSet.has(r.id)) })),
    revert: (d) =>
      updateSheet(d, sheetId, (s) => {
        const rooms = [...s.rooms];
        for (const { index, room } of removed) rooms.splice(index, 0, room); // ascending order
        return { ...s, rooms };
      }),
  };
  const touchedGroups = new Set(removed.map((r) => r.room.groupId).filter((g): g is string => g !== null));
  const emptied = [...touchedGroups].filter((g) => !sheet.rooms.some((r) => r.groupId === g && !idSet.has(r.id)));
  if (emptied.length === 0) return core;
  const cleanup = setSheetList(doc, sheetId, 'groups', sheet.groups.filter((g) => !emptied.includes(g.id)), label);
  return cleanup ? compound(label, [core, cleanup]) : core;
}

/**
 * Replaces one of a sheet's small lists (regions, groups or layers) as a whole,
 * remembering the previous list for undo.
 */
export function setSheetList<K extends 'regions' | 'groups' | 'layers'>(
  doc: Project,
  sheetId: string,
  key: K,
  next: K extends 'regions' ? Region[] : K extends 'groups' ? Group[] : Layer[],
  label: string,
): Command | null {
  return patchCommand(label, sheetLens(sheetId), doc, { [key]: next } as Partial<Sheet>);
}

/** Sets the same properties on several rooms (name, colour, region, group, tags, notes, layer). */
export function setRoomProps(
  doc: Project,
  sheetId: string,
  ids: Iterable<string>,
  patch: Partial<Pick<Room, 'name' | 'color' | 'regionId' | 'groupId' | 'tags' | 'notes' | 'layerId'>>,
  label: string,
): Command | null {
  const idSet = new Set(ids);
  const next = sheetLens(sheetId)
    .get(doc)
    .rooms.filter((r) => idSet.has(r.id))
    .map((r) => {
      const changed = Object.entries(patch).some(([k, v]) => JSON.stringify(r[k as keyof Room]) !== JSON.stringify(v));
      return changed ? { ...r, ...patch } : r;
    });
  return replaceRooms(doc, sheetId, next, label);
}

/**
 * Replaces rooms by id with new versions, remembering the old ones. Moves,
 * resizes and inspector edits are all expressed this way.
 */
export function replaceRooms(doc: Project, sheetId: string, next: Room[], label: string): Command | null {
  const sheet = sheetLens(sheetId).get(doc);
  const byId = new Map(sheet.rooms.map((r) => [r.id, r]));
  const before: Room[] = [];
  const after: Room[] = [];
  for (const r of next) {
    const old = byId.get(r.id);
    if (old && old !== r) {
      before.push(old);
      after.push(r);
    }
  }
  if (after.length === 0) return null;
  const swap = (rooms: Room[]) => {
    const m = new Map(rooms.map((r) => [r.id, r]));
    return (d: Project) => updateSheet(d, sheetId, (s) => ({ ...s, rooms: s.rooms.map((r) => m.get(r.id) ?? r) }));
  };
  return { label, apply: swap(after), revert: swap(before) };
}

export function moveRooms(doc: Project, sheetId: string, ids: Iterable<string>, dx: number, dy: number, label = 'Move'): Command | null {
  if (dx === 0 && dy === 0) return null;
  const idSet = new Set(ids);
  const sheet = sheetLens(sheetId).get(doc);
  const moved = sheet.rooms.filter((r) => idSet.has(r.id)).map((r) => translateRoom(r, dx, dy));
  return replaceRooms(doc, sheetId, moved, label);
}

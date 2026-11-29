import { addGroups } from '../commands/groups';
import { addRooms } from '../commands/rooms';
import { compound, type Command } from '../commands/command';
import { newId } from '../model/ids';
import { cloneRooms } from '../model/rooms';
import type { Group, Project, Room, Sheet } from '../model/types';

/**
 * Copies of rooms for pasting, duplicating and Alt+dragging. Copies always get
 * new ids. A group is copied too when all of its rooms are copied; a room
 * copied without the rest of its group comes out ungrouped. References this
 * sheet does not have (layer, region) are replaced.
 */
export interface Copies {
  rooms: Room[];
  groups: Group[];
}

/** Groups whose rooms are all among `roomIds`. */
export function wholeGroups(sheet: Sheet, roomIds: Iterable<string>): Group[] {
  const ids = new Set(roomIds);
  return sheet.groups.filter((g) => {
    const members = sheet.rooms.filter((r) => r.groupId === g.id);
    return members.length > 0 && members.every((r) => ids.has(r.id));
  });
}

export function makeCopies(sheet: Sheet, source: readonly Room[], groups: readonly Group[], dx: number, dy: number, activeLayerId: string): Copies {
  const groupMap = new Map(groups.map((g) => [g.id, { ...g, id: newId() }]));
  const layers = new Set(sheet.layers.map((l) => l.id));
  const regions = new Set(sheet.regions.map((r) => r.id));
  const rooms = cloneRooms(source, dx, dy).map((r) => ({
    ...r,
    layerId: layers.has(r.layerId) ? r.layerId : activeLayerId,
    regionId: r.regionId && regions.has(r.regionId) ? r.regionId : null,
    groupId: r.groupId ? (groupMap.get(r.groupId)?.id ?? null) : null,
  }));
  const usedGroups = new Set(rooms.map((r) => r.groupId));
  return { rooms, groups: [...groupMap.values()].filter((g) => usedGroups.has(g.id)) };
}

export function addCopies(doc: Project, sheetId: string, copies: Copies, label: string): Command | null {
  const rooms = addRooms(sheetId, copies.rooms, label);
  if (!rooms) return null;
  const groups = addGroups(doc, sheetId, copies.groups);
  return groups ? compound(label, [groups, rooms]) : rooms;
}

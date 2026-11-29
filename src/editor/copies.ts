import { addDoors } from '../commands/doors';
import { addGroups } from '../commands/groups';
import { addRooms } from '../commands/rooms';
import { compound, type Command } from '../commands/command';
import { newId } from '../model/ids';
import { cloneRooms } from '../model/rooms';
import type { Door, Group, Project, Room, Sheet } from '../model/types';

/**
 * Copies of rooms for pasting, duplicating and Alt+dragging. Copies always get
 * new ids. A group is copied too when all of its rooms are copied; a room
 * copied without the rest of its group comes out ungrouped. References this
 * sheet does not have (layer, region) are replaced. Doors on the copied
 * rooms are copied with them (their connections are worked out again).
 */
export interface Copies {
  rooms: Room[];
  groups: Group[];
  doors: Door[];
}

/** Doors on the walls of these rooms. */
export function doorsOfRooms(sheet: Sheet, roomIds: Iterable<string>): Door[] {
  const ids = new Set(roomIds);
  return sheet.doors.filter((d) => ids.has(d.roomId));
}

/** Groups whose rooms are all among `roomIds`. */
export function wholeGroups(sheet: Sheet, roomIds: Iterable<string>): Group[] {
  const ids = new Set(roomIds);
  return sheet.groups.filter((g) => {
    const members = sheet.rooms.filter((r) => r.groupId === g.id);
    return members.length > 0 && members.every((r) => ids.has(r.id));
  });
}

export function makeCopies(
  sheet: Sheet,
  source: readonly Room[],
  groups: readonly Group[],
  dx: number,
  dy: number,
  activeLayerId: string,
  sourceDoors: readonly Door[] = [],
): Copies {
  const groupMap = new Map(groups.map((g) => [g.id, { ...g, id: newId() }]));
  const layers = new Set(sheet.layers.map((l) => l.id));
  const regions = new Set(sheet.regions.map((r) => r.id));
  const cloned = cloneRooms(source, dx, dy);
  // Old part id -> new part id and new room id, so copied doors stay on the copied walls.
  const partMap = new Map<string, { partId: string; roomId: string }>();
  source.forEach((room, i) => room.parts.forEach((p, j) => partMap.set(p.id, { partId: cloned[i]!.parts[j]!.id, roomId: cloned[i]!.id })));
  const doorLayer = sheet.layers.find((l) => l.name === 'Doors')?.id ?? activeLayerId;
  const doors: Door[] = [];
  for (const d of sourceDoors) {
    const to = partMap.get(d.partId);
    if (!to) continue;
    doors.push({ ...d, id: newId(), ...to, toRoomId: null, layerId: layers.has(d.layerId) ? d.layerId : doorLayer });
  }
  const rooms = cloned.map((r) => ({
    ...r,
    layerId: layers.has(r.layerId) ? r.layerId : activeLayerId,
    regionId: r.regionId && regions.has(r.regionId) ? r.regionId : null,
    groupId: r.groupId ? (groupMap.get(r.groupId)?.id ?? null) : null,
  }));
  const usedGroups = new Set(rooms.map((r) => r.groupId));
  return { rooms, groups: [...groupMap.values()].filter((g) => usedGroups.has(g.id)), doors };
}

export function addCopies(doc: Project, sheetId: string, copies: Copies, label: string): Command | null {
  const rooms = addRooms(sheetId, copies.rooms, label);
  if (!rooms) return null;
  const parts: Command[] = [];
  const groups = addGroups(doc, sheetId, copies.groups);
  if (groups) parts.push(groups);
  parts.push(rooms);
  if (copies.doors.length) {
    const withRooms = parts.reduce((d, c) => c.apply(d), doc);
    const doors = addDoors(withRooms, sheetId, copies.doors, label);
    if (doors) parts.push(doors);
  }
  return parts.length === 1 ? rooms : compound(label, parts);
}

import { addDoors } from '../commands/doors';
import { addIcons, addNotes } from '../commands/items';
import { addGroups } from '../commands/groups';
import { addRooms } from '../commands/rooms';
import { compound, type Command } from '../commands/command';
import { newId } from '../model/ids';
import { shiftItem, withoutPlace } from '../model/items';
import { relinkLevel } from '../model/levels';
import { cloneRooms, translateRoom } from '../model/rooms';
import type { Door, Group, Icon, Note, Project, Room, Sheet } from '../model/types';

/**
 * Copies of rooms for pasting, duplicating and Alt+dragging. Copies always get
 * new ids. A group is copied too when all of its rooms are copied; a room
 * copied without the rest of its group comes out ungrouped. References this
 * sheet does not have (layer, region) are replaced. Doors on the copied
 * rooms are copied with them (their connections are worked out again), and
 * so are the icons and notes in them. Icons and notes can also be copied on
 * their own; a copy lands loose and attaches to the room it is put in.
 */
export interface Copies {
  rooms: Room[];
  groups: Group[];
  doors: Door[];
  icons: Icon[];
  notes: Note[];
}

/** Icons and notes to copy: those in the copied rooms, plus any selected on their own. */
export function itemsToCopy(sheet: Sheet, roomIds: Iterable<string>, itemIds: Iterable<string> = []): { icons: Icon[]; notes: Note[] } {
  const rooms = new Set(roomIds);
  const items = new Set(itemIds);
  const take = (x: Icon | Note) => items.has(x.id) || (x.roomId !== null && rooms.has(x.roomId));
  return { icons: sheet.icons.filter(take), notes: sheet.notes.filter(take) };
}

/** The same copies moved by (dx, dy). */
export function shiftCopies(c: Copies, dx: number, dy: number): Copies {
  if (dx === 0 && dy === 0) return c;
  return {
    ...c,
    rooms: c.rooms.map((r) => translateRoom(r, dx, dy)),
    icons: c.icons.map((i) => shiftItem(i, dx, dy)),
    notes: c.notes.map((n) => ({ ...n, x: n.x + dx, y: n.y + dy })),
  };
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
  sourceItems: { icons: readonly Icon[]; notes: readonly Note[] } = { icons: [], notes: [] },
): Copies {
  const groupMap = new Map(groups.map((g) => [g.id, { ...g, id: newId() }]));
  const layers = new Set(sheet.layers.map((l) => l.id));
  const regions = new Set(sheet.regions.map((r) => r.id));
  // Old id -> new id of everything a wire may join: what is in the levels, doors and icons.
  const ids = new Map<string, string>();
  const fresh = (old: string) => {
    const id = newId();
    ids.set(old, id);
    return id;
  };
  const cloned = cloneRooms(source, dx, dy, ids);
  // Old part id -> new part id and new room id, so copied doors stay on the copied walls.
  const partMap = new Map<string, { partId: string; roomId: string }>();
  source.forEach((room, i) => room.parts.forEach((p, j) => partMap.set(p.id, { partId: cloned[i]!.parts[j]!.id, roomId: cloned[i]!.id })));
  const doorLayer = sheet.layers.find((l) => l.name === 'Doors')?.id ?? activeLayerId;
  const doors: Door[] = [];
  for (const d of sourceDoors) {
    const to = partMap.get(d.partId);
    if (!to) continue;
    doors.push({ ...d, id: fresh(d.id), ...to, toRoomId: null, layerId: layers.has(d.layerId) ? d.layerId : doorLayer });
  }
  const placed = cloned.map((r) => ({
    ...r,
    layerId: layers.has(r.layerId) ? r.layerId : activeLayerId,
    regionId: r.regionId && regions.has(r.regionId) ? r.regionId : null,
    groupId: r.groupId ? (groupMap.get(r.groupId)?.id ?? null) : null,
  }));
  const usedGroups = new Set(placed.map((r) => r.groupId));
  // Copied items stay in their copied room; items whose room is not copied land loose (and attach where they land).
  const roomMap = new Map(source.map((r, i) => [r.id, cloned[i]!.id]));
  const itemLayer = (layerId: string, name: string) =>
    layers.has(layerId) ? layerId : (sheet.layers.find((l) => l.name === name)?.id ?? activeLayerId);
  const icons = sourceItems.icons.map((i) => ({
    ...shiftItem(i.roomId && roomMap.has(i.roomId) ? i : withoutPlace(i), dx, dy),
    id: fresh(i.id),
    roomId: i.roomId ? (roomMap.get(i.roomId) ?? null) : null,
    layerId: itemLayer(i.layerId, 'Icons'),
  }));
  const notes = sourceItems.notes.map((n) => ({
    ...n,
    id: newId(),
    x: n.x + dx,
    y: n.y + dy,
    roomId: n.roomId ? (roomMap.get(n.roomId) ?? null) : null,
    layerId: itemLayer(n.layerId, 'Annotations'),
  }));
  const rooms = placed.map((r) => ({ ...r, level: relinkLevel(r.level, ids) }));
  return { rooms, groups: [...groupMap.values()].filter((g) => usedGroups.has(g.id)), doors, icons, notes };
}

export function addCopies(doc: Project, sheetId: string, copies: Copies, label: string): Command | null {
  const parts: Command[] = [];
  let at = doc;
  const add = (c: Command | null) => {
    if (!c) return;
    parts.push(c);
    at = c.apply(at);
  };
  if (copies.rooms.length) {
    add(addGroups(at, sheetId, copies.groups));
    add(addRooms(sheetId, copies.rooms, label));
    if (copies.doors.length) add(addDoors(at, sheetId, copies.doors, label));
  }
  add(addIcons(at, sheetId, copies.icons, label));
  add(addNotes(at, sheetId, copies.notes, label));
  return parts.length === 0 ? null : parts.length === 1 ? parts[0]! : compound(label, parts);
}

/** Every id in a set of copies that is selected after placing them. */
export function copyIds(c: Copies): string[] {
  return [...c.rooms.map((r) => r.id), ...c.icons.map((i) => i.id), ...c.notes.map((n) => n.id)];
}

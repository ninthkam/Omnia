import { newId } from '../model/ids';
import { nextRoomName, translatePart } from '../model/rooms';
import { splitLevel } from '../geometry/levelTerrain';
import { playerHeight } from '../model/levels';
import { translateElement } from '../model/terrain';
import type { Level, Part, Project, Rect, Room } from '../model/types';
import { compound, type Command } from './command';
import { withElements } from './levels';
import { addRooms, removeRooms, replaceRooms } from './rooms';
import { sheetLens } from './settings';

/**
 * Commands on a room's parts. A room is a list of parts that fuse into one
 * outline; every part here is a rectangle (`type: "rect"`).
 */

function roomOf(doc: Project, sheetId: string, roomId: string): Room | undefined {
  return sheetLens(sheetId).get(doc).rooms.find((r) => r.id === roomId);
}

export function addPart(doc: Project, sheetId: string, roomId: string, rect: Rect, partId: string = newId()): Command | null {
  const room = roomOf(doc, sheetId, roomId);
  if (!room) return null;
  const part: Part = { id: partId, type: 'rect', ...rect };
  return replaceRooms(doc, sheetId, [{ ...room, parts: [...room.parts, part] }], 'Add part');
}

export function moveParts(doc: Project, sheetId: string, roomId: string, partIds: Iterable<string>, dx: number, dy: number): Command | null {
  const room = roomOf(doc, sheetId, roomId);
  if (!room || (dx === 0 && dy === 0)) return null;
  const ids = new Set(partIds);
  const parts = room.parts.map((p) => (ids.has(p.id) ? translatePart(p, dx, dy) : p));
  return replaceRooms(doc, sheetId, [{ ...room, parts }], ids.size === 1 ? 'Move part' : 'Move parts');
}

export function setPartRect(doc: Project, sheetId: string, roomId: string, partId: string, rect: Rect): Command | null {
  const room = roomOf(doc, sheetId, roomId);
  if (!room) return null;
  const parts = room.parts.map((p) => (p.id === partId && p.type === 'rect' ? { ...p, ...rect } : p));
  return replaceRooms(doc, sheetId, [{ ...room, parts }], 'Resize part');
}

/** Removes parts; removing every part removes the room. */
export function removeParts(doc: Project, sheetId: string, roomId: string, partIds: Iterable<string>): Command | null {
  const room = roomOf(doc, sheetId, roomId);
  if (!room) return null;
  const ids = new Set(partIds);
  const parts = room.parts.filter((p) => !ids.has(p.id));
  if (parts.length === room.parts.length) return null;
  if (parts.length === 0) return removeRooms(doc, sheetId, [roomId], 'Delete part');
  return replaceRooms(doc, sheetId, [{ ...room, parts }], ids.size === 1 ? 'Delete part' : 'Delete parts');
}

/**
 * Merges rooms into one. The room drawn first (lowest in drawing order) keeps
 * its id, name, colour, region, group, tags and notes; the other rooms' parts
 * join it in drawing order and those rooms are removed. Their levels are
 * combined, with everything staying where it is on the map.
 */
export function mergeRooms(doc: Project, sheetId: string, ids: Iterable<string>): { command: Command; survivorId: string } | null {
  const idSet = new Set(ids);
  const rooms = sheetLens(sheetId).get(doc).rooms.filter((r) => idSet.has(r.id));
  if (rooms.length < 2) return null;
  const [survivor, ...others] = rooms as [Room, ...Room[]];
  const merged: Room = { ...survivor, parts: rooms.flatMap((r) => r.parts), level: mergeLevels(rooms) };
  const replace = replaceRooms(doc, sheetId, [merged], 'Merge rooms')!;
  const remove = removeRooms(doc, sheetId, others.map((r) => r.id), 'Merge rooms')!;
  return { command: compound('Merge rooms', [replace, remove]), survivorId: survivor.id };
}

/** One level holding everything in the rooms' levels, measured from the first one's origin. */
function mergeLevels(rooms: readonly Room[]): Level | null {
  const levels = rooms.map((r) => r.level).filter((l): l is Level => l !== null);
  const [first] = levels;
  if (!first || levels.length === 1) return first ?? null;
  return { ...first, elements: levels.flatMap((l) => l.elements.map((e) => translateElement(e, l.x - first.x, l.y - first.y))) };
}

/**
 * Pulls parts out of a room into a new room (drawn on top) with the same
 * layer, region, group and colour. Parts keep their ids, and what is drawn in
 * them in the level goes along. Detaching every part does nothing: they
 * already form a room.
 */
export function detachParts(
  doc: Project,
  sheetId: string,
  roomId: string,
  partIds: Iterable<string>,
): { command: Command; newRoomId: string } | null {
  const room = roomOf(doc, sheetId, roomId);
  if (!room) return null;
  const ids = new Set(partIds);
  const moving = room.parts.filter((p) => ids.has(p.id));
  const staying = room.parts.filter((p) => !ids.has(p.id));
  if (moving.length === 0 || staying.length === 0) return null;
  const split = room.level && splitLevel(room.level, moving, playerHeight(doc.settings));
  const newRoom: Room = {
    ...room,
    id: newId(),
    name: nextRoomName(sheetLens(sheetId).get(doc)),
    tags: [],
    notes: '',
    parts: moving,
    level: split && split.moves.length > 0 ? { x: room.level!.x, y: room.level!.y, elements: split.moves } : null,
  };
  const replace = replaceRooms(doc, sheetId, [{ ...room, parts: staying, level: split && split.moves.length > 0 ? withElements(room.level!, split.stays) : room.level }], 'Detach part')!;
  return { command: compound('Detach part', [replace, addRooms(sheetId, [newRoom], 'Detach part')!]), newRoomId: newRoom.id };
}

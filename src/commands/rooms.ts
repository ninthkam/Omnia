import type { Project, Room, Sheet } from '../model/types';
import { translateRoom } from '../model/rooms';
import type { Command } from './command';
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

export function removeRooms(doc: Project, sheetId: string, ids: Iterable<string>, label = 'Delete'): Command | null {
  const idSet = new Set(ids);
  const sheet = sheetLens(sheetId).get(doc);
  const removed: { index: number; room: Room }[] = [];
  sheet.rooms.forEach((room, index) => {
    if (idSet.has(room.id)) removed.push({ index, room });
  });
  if (removed.length === 0) return null;
  return {
    label,
    apply: (d) => updateSheet(d, sheetId, (s) => ({ ...s, rooms: s.rooms.filter((r) => !idSet.has(r.id)) })),
    revert: (d) =>
      updateSheet(d, sheetId, (s) => {
        const rooms = [...s.rooms];
        for (const { index, room } of removed) rooms.splice(index, 0, room); // ascending order
        return { ...s, rooms };
      }),
  };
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

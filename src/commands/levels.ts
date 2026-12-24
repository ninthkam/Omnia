import { eraseElements, outsideElements } from '../geometry/levelTerrain';
import { levelOrigin } from '../model/levels';
import { flipShape, isShape, translateElement } from '../model/terrain';
import type { Level, LevelElement, Project, Rect, Room } from '../model/types';
import type { Command } from './command';
import { replaceRooms } from './rooms';
import { sheetLens } from './settings';

/** Commands on what is drawn in a room's level. Positions are measured from the level's origin. */

/** A level with these contents; one with nothing in it (and nothing a later build added) is no level at all. */
export function withElements(level: Level, elements: LevelElement[]): Level | null {
  const plain = Object.keys(level).every((k) => k === 'x' || k === 'y' || k === 'elements');
  return elements.length === 0 && plain ? null : { ...level, elements };
}

function edit(doc: Project, sheetId: string, roomId: string, label: string, fn: (elements: readonly LevelElement[], room: Room) => readonly LevelElement[]): Command | null {
  const room = sheetLens(sheetId)
    .get(doc)
    .rooms.find((r) => r.id === roomId);
  if (!room) return null;
  const level: Level = room.level ?? { ...levelOrigin(room), elements: [] };
  const next = fn(level.elements, room);
  if (next === level.elements || (next.length === 0 && !room.level)) return null;
  return replaceRooms(doc, sheetId, [{ ...room, level: withElements(level, [...next]) }], label);
}

/** Changes some elements in place; null from `fn` removes one. */
function editSome(doc: Project, sheetId: string, roomId: string, label: string, fn: (e: LevelElement) => LevelElement | null): Command | null {
  return edit(doc, sheetId, roomId, label, (elements) => {
    const next = elements.map(fn);
    return next.every((e, i) => e === elements[i]) ? elements : next.filter((e): e is LevelElement => e !== null);
  });
}

export function addElements(doc: Project, sheetId: string, roomId: string, added: readonly LevelElement[], label: string): Command | null {
  if (added.length === 0) return null;
  return edit(doc, sheetId, roomId, label, (elements) => [...elements, ...added]);
}

export function removeElements(doc: Project, sheetId: string, roomId: string, ids: ReadonlySet<string>, label = 'Delete'): Command | null {
  return editSome(doc, sheetId, roomId, label, (e) => (ids.has(e.id) ? null : e));
}

export function moveElements(doc: Project, sheetId: string, roomId: string, ids: ReadonlySet<string>, dx: number, dy: number, label = 'Move'): Command | null {
  return editSome(doc, sheetId, roomId, label, (e) => (ids.has(e.id) ? translateElement(e, dx, dy) : e));
}

export function replaceElement(doc: Project, sheetId: string, roomId: string, next: LevelElement, label: string): Command | null {
  return editSome(doc, sheetId, roomId, label, (e) => (e.id === next.id ? next : e));
}

/** Turns shapes half round, so sloped floors become sloped ceilings and back; anything else in `ids` is left alone. */
export function flipShapes(doc: Project, sheetId: string, roomId: string, ids: ReadonlySet<string>): Command | null {
  return editSome(doc, sheetId, roomId, 'Flip', (e) => (ids.has(e.id) && isShape(e) ? flipShape(e) : e));
}

/** Cuts boxes out of the terrain. Pieces that could not be cut are left whole and named in `failed`. */
export function eraseTerrain(doc: Project, sheetId: string, roomId: string, cuts: readonly Rect[], failed?: Set<string>): Command | null {
  return edit(doc, sheetId, roomId, 'Erase', (elements) => eraseElements(elements, cuts, failed));
}

/** Replaces everything in a level, as worked out by a longer gesture. Nothing happens if it is the same list. */
export function setElements(doc: Project, sheetId: string, roomId: string, next: readonly LevelElement[], label: string): Command | null {
  return edit(doc, sheetId, roomId, label, () => next);
}

/** Ids of everything in a level that is partly or wholly outside its room. */
export function outsideIds(room: Room): string[] {
  return outsideElements(room).map((e) => e.id);
}

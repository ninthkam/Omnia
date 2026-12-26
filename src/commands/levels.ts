import { eraseElements, outsideElements } from '../geometry/levelTerrain';
import { iconFromItem, isOnMap, levelContents, type MapItem } from '../model/levelContents';
import { levelOrigin, tileSize } from '../model/levels';
import { flipMoving, isMoving } from '../model/moving';
import { flipWay, isCrusher, isStillObstacle, isWind, type StillObstacle } from '../model/obstacles';
import { flipMarkup, isMarkup } from '../model/markup';
import { isTrigger, isWire, withTriggerKind } from '../model/logic';
import { isZone } from '../model/zones';
import { layerFor } from '../model/project';
import { withFlow, withFlowSpeed, withSurface, type GroundKind } from '../model/surfaces';
import { flipShape, isItem, isShape, translateElement } from '../model/terrain';
import type { Icon, ItemElement, Level, LevelElement, MarkupElement, MovingElement, Project, Rect, Room, Sheet, Side, TriggerKind, ZoneElement } from '../model/types';
import { compound, type Command } from './command';
import { createIcon } from './items';
import { patchCommand } from './patch';
import { replaceRooms } from './rooms';
import { sheetLens } from './settings';

/** Commands on what is drawn in a room's level. Positions are measured from the level's origin. */

/** A level with these contents; one with nothing in it (and nothing a later build added) is no level at all. */
export function withElements(level: Level, elements: LevelElement[]): Level | null {
  const plain = Object.keys(level).every((k) => k === 'x' || k === 'y' || k === 'elements');
  return elements.length === 0 && plain ? null : { ...level, elements };
}

/**
 * Changes what is in a level. `fn` gets everything in it, the room's map
 * icons as well (see levelContents), and what it returns is written back:
 * items marked `onMap` to the icons, the rest to the level.
 */
function edit(doc: Project, sheetId: string, roomId: string, label: string, fn: (contents: readonly LevelElement[], room: Room) => readonly LevelElement[]): Command | null {
  const sheet = sheetLens(sheetId).get(doc);
  const room = sheet.rooms.find((r) => r.id === roomId);
  if (!room) return null;
  const level: Level = room.level ?? { ...levelOrigin(room), elements: [] };
  const contents = levelContents(room, sheet, tileSize(doc.settings));
  const next = fn(contents, room);
  if (next === contents) return null;
  const elements = next.filter((e) => !isOnMap(e));
  const same = elements.length === level.elements.length && elements.every((e, i) => e === level.elements[i]);
  const icons = same && !next.some(isOnMap) && contents === level.elements ? null : settleIcons(doc, sheet, room, level, contents, next);
  const parts = [
    same ? null : replaceRooms(doc, sheetId, [{ ...room, level: withElements(level, elements) }], label),
    icons && patchCommand(label, sheetLens(sheetId), doc, { icons }),
  ].filter((c): c is Command => c !== null);
  return parts.length === 2 ? compound(label, parts) : (parts[0] ?? null);
}

/** The sheet's icons after the items of a level changed: moved, edited, removed, or new. Null if they are as they were. */
function settleIcons(doc: Project, sheet: Sheet, room: Room, level: Level, contents: readonly LevelElement[], next: readonly LevelElement[]): Icon[] | null {
  const before = new Map(contents.filter(isOnMap).map((e) => [e.id, e]));
  const after = new Map(next.filter(isOnMap).map((e) => [e.id, e]));
  let changed = false;
  const icons = sheet.icons.flatMap((icon) => {
    const was = before.get(icon.id);
    if (!was) return [icon];
    const now = after.get(icon.id);
    if (now === was) return [icon];
    changed = true;
    return now ? [iconFromItem(icon, was, now, level)] : [];
  });
  const cell = doc.settings.grid.cellSize;
  for (const e of after.values()) {
    if (before.has(e.id)) continue;
    changed = true;
    const { type: _t, onMap: _m, locked: _l, x, y, size, color = null, requirementId, ...rest } = e;
    const at = { x: x + level.x, y: y + level.y };
    icons.push(createIcon({ ...rest, ...(requirementId && { requirementId }), color, ...at, size: cell, layerId: layerFor(sheet, 'Icons', room.layerId), roomId: room.id, inLevel: { ...at, size } }));
  }
  return changed ? icons : null;
}

/** Changes some elements in place; null from `fn` removes one. */
export function editSome(doc: Project, sheetId: string, roomId: string, label: string, fn: (e: LevelElement) => LevelElement | null): Command | null {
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

/** Turns shapes half round, so sloped floors become sloped ceilings and back, and moving things, wind, crushers, jumps and routes the other way round; anything else in `ids` is left alone. */
export function flipShapes(doc: Project, sheetId: string, roomId: string, ids: ReadonlySet<string>): Command | null {
  return editSome(doc, sheetId, roomId, 'Flip', (e) => (!ids.has(e.id) ? e : isShape(e) ? flipShape(e) : isMoving(e) ? flipMoving(e) : isWind(e) || isCrusher(e) ? flipWay(e) : isMarkup(e) ? flipMarkup(e) : e));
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
export function outsideIds(room: Room, contents?: readonly LevelElement[], player?: number): string[] {
  return outsideElements(room, contents, player).map((e) => e.id);
}

/** Changes the moving things among `ids`. `fn` returns the same one to leave it as it is. */
export function updateMoving(doc: Project, sheetId: string, roomId: string, ids: ReadonlySet<string>, fn: (e: MovingElement) => MovingElement, label: string): Command | null {
  return editSome(doc, sheetId, roomId, label, (e) => (ids.has(e.id) && isMoving(e) ? fn(e) : e));
}

/** Changes the obstacles without a path among `ids`. `fn` returns the same one to leave it as it is. */
export function updateObstacles(doc: Project, sheetId: string, roomId: string, ids: ReadonlySet<string>, fn: (e: StillObstacle) => StillObstacle, label: string): Command | null {
  return editSome(doc, sheetId, roomId, label, (e) => (ids.has(e.id) && isStillObstacle(e) ? fn(e) : e));
}

/** Changes the markup among `ids`. `fn` returns the same one to leave it as it is. */
export function updateMarkup(doc: Project, sheetId: string, roomId: string, ids: ReadonlySet<string>, fn: (e: MarkupElement) => MarkupElement, label: string): Command | null {
  return editSome(doc, sheetId, roomId, label, (e) => (ids.has(e.id) && isMarkup(e) ? fn(e) : e));
}

/** Makes triggers another kind. Their wires stay. */
export function setTriggerKind(doc: Project, sheetId: string, roomId: string, ids: ReadonlySet<string>, kind: TriggerKind): Command | null {
  const tile = tileSize(doc.settings);
  return editSome(doc, sheetId, roomId, 'Change trigger', (e) => (ids.has(e.id) && isTrigger(e) ? withTriggerKind(e, kind, tile) : e));
}

/** Changes the camera zones among `ids`. */
export function updateZones(doc: Project, sheetId: string, roomId: string, ids: ReadonlySet<string>, patch: Partial<Pick<ZoneElement, 'kind' | 'name'>>, label: string): Command | null {
  const same = (e: ZoneElement) => (patch.kind ?? e.kind) === e.kind && (patch.name ?? e.name) === e.name;
  return editSome(doc, sheetId, roomId, label, (e) => (ids.has(e.id) && isZone(e) && !same(e) ? { ...e, ...patch } : e));
}

/** Says when, or how, a wire sets off what it leads to. */
export function setWireText(doc: Project, sheetId: string, roomId: string, id: string, text: string): Command | null {
  return editSome(doc, sheetId, roomId, 'Edit wire', (e) => (e.id === id && isWire(e) && e.text !== text ? { ...e, text } : e));
}

/** Makes ground (and platforms, where they can be it) another type. */
export function setSurface(doc: Project, sheetId: string, roomId: string, ids: ReadonlySet<string>, kind: GroundKind): Command | null {
  return editSome(doc, sheetId, roomId, 'Change ground type', (e) => (ids.has(e.id) ? withSurface(e, kind) : e));
}

/** Gives water a current, or none. */
export function setFlow(doc: Project, sheetId: string, roomId: string, ids: ReadonlySet<string>, flow: Side | null): Command | null {
  return editSome(doc, sheetId, roomId, 'Change current', (e) => (ids.has(e.id) ? withFlow(e, flow) : e));
}

/** Makes currents this strong, in tiles a second. */
export function setFlowSpeed(doc: Project, sheetId: string, roomId: string, ids: ReadonlySet<string>, speed: number): Command | null {
  return editSome(doc, sheetId, roomId, 'Change current strength', (e) => (ids.has(e.id) ? withFlowSpeed(e, speed) : e));
}

/** Sets the same fields on several items. */
export function updateLevelItems(doc: Project, sheetId: string, roomId: string, ids: ReadonlySet<string>, patch: Partial<Omit<ItemElement, 'id' | 'type'>>, label: string): Command | null {
  const keys = Object.keys(patch) as (keyof typeof patch)[];
  return editSome(doc, sheetId, roomId, label, (e) => (ids.has(e.id) && isItem(e) && keys.some((k) => e[k] !== patch[k]) ? { ...e, ...patch } : e));
}

/**
 * Shows items on the world map as well, or only in the level. An item shown
 * on the map becomes one of the sheet's icons, starting where it is in the
 * level; one that is not loses its place on the map.
 */
export function setOnMap(doc: Project, sheetId: string, roomId: string, ids: ReadonlySet<string>, on: boolean): Command | null {
  return editSome(doc, sheetId, roomId, on ? 'Show on the map' : 'Only in the level', (e) => {
    if (!ids.has(e.id) || !isItem(e) || isOnMap(e) === on) return e;
    const { onMap: _, ...item } = e as MapItem;
    return on ? { ...item, onMap: true } : item;
  });
}

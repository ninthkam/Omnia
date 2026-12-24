import { isWire, relinkWires } from './logic';
import { copyElement } from './markup';
import { roomBounds } from './rooms';
import type { Level, ProjectSettings, Room, Vec } from './types';

/** Plain helpers over level data (no drawing). A level is the side view inside one room. */

export const MIN_TILES_PER_CELL = 1;
export const MAX_TILES_PER_CELL = 16;

/** A whole number of tiles per map cell, within the allowed range. */
export function clampTilesPerCell(n: number): number {
  if (!Number.isFinite(n)) return MIN_TILES_PER_CELL;
  return Math.max(MIN_TILES_PER_CELL, Math.min(MAX_TILES_PER_CELL, Math.round(n)));
}

export const MIN_PLAYER_HEIGHT = 0.5;
export const MAX_PLAYER_HEIGHT = 16;

/** The player's height in tiles, within the allowed range. */
export function clampPlayerHeight(n: number): number {
  return Number.isFinite(n) ? Math.max(MIN_PLAYER_HEIGHT, Math.min(MAX_PLAYER_HEIGHT, n)) : 2;
}

/** The player's height in map units. */
export function playerHeight(settings: Pick<ProjectSettings, 'grid' | 'scale'>): number {
  return tileSize(settings) * clampPlayerHeight(settings.scale.playerHeight);
}

export const MIN_CAMERA = 4;
export const MAX_CAMERA = 256;

/** A side of the camera view in whole tiles, within the allowed range. */
export function clampCamera(n: number, otherwise: number): number {
  return Number.isFinite(n) ? Math.max(MIN_CAMERA, Math.min(MAX_CAMERA, Math.round(n))) : otherwise;
}

/** How much of a level one camera view shows, in map units. */
export function cameraSize(settings: Pick<ProjectSettings, 'grid' | 'scale'>): { width: number; height: number } {
  const tile = tileSize(settings);
  return { width: tile * clampCamera(settings.scale.cameraWidth, 32), height: tile * clampCamera(settings.scale.cameraHeight, 18) };
}

/** Size of one level tile, in map units. */
export function tileSize(settings: Pick<ProjectSettings, 'grid' | 'scale'>): number {
  return settings.grid.cellSize / clampTilesPerCell(settings.scale.tilesPerCell);
}

/**
 * The map point a room's level is measured from: its tile grid starts here.
 * A level with contents has its own, which moves with the room and stays put
 * when the room is resized; an empty one uses the room's top-left corner.
 */
export function levelOrigin(room: Room): Vec {
  if (room.level) return { x: room.level.x, y: room.level.y };
  const b = roomBounds(room);
  return b ? { x: b.x, y: b.y } : { x: 0, y: 0 };
}

export function translateLevel(level: Level, dx: number, dy: number): Level {
  return { ...level, x: level.x + dx, y: level.y + dy };
}

/**
 * An independent copy of a level: everything in it gets a new id, which is
 * noted in `ids` by the old one. Wires may lead to icons and doors, so they
 * still name their old ends until `relinkLevel` is given all the new ids.
 */
export function cloneLevel(level: Level | null, ids: Map<string, string>): Level | null {
  if (!level) return null;
  const elements = level.elements.map(copyElement);
  elements.forEach((e, i) => ids.set(level.elements[i]!.id, e.id));
  return { ...level, elements };
}

/** The last step of copying a level: wires join the copies of what they joined. One whose ends were not both copied is left out. */
export function relinkLevel(level: Level | null, ids: ReadonlyMap<string, string>): Level | null {
  return level && level.elements.some(isWire) ? { ...level, elements: relinkWires(level.elements, ids) } : level;
}

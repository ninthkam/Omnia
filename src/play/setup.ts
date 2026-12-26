import type { Opening } from '../geometry/openings';
import { roomBounds } from '../model/rooms';
import { isFigure, isTerrain } from '../model/terrain';
import { outsideElements } from '../geometry/levelTerrain';
import { cameraSize, levelOrigin, playerHeight, tileSize } from '../model/levels';
import { isZone, zoneKind } from '../model/zones';
import type { LevelElement, Project, Room, Vec } from '../model/types';
import { bodyOf, type Body } from './body';
import { buildWorld, type PlayWorld } from './playWorld';
import { exitsOf } from './exits';
import { kitOf } from './profile';
import { nearestFit, standingFit } from './spawn';
import type { PlaySetup } from './session';

/** What of a level is there while it is played: ground is cut off at the walls, and anything else left outside the room is not there at all. */
export function inPlay(room: Room, contents: readonly LevelElement[], player: number): LevelElement[] {
  const outside = new Set(outsideElements(room, contents, player));
  return contents.filter((e) => isTerrain(e) || !outside.has(e));
}

/** Reads a level and works out everything playing it needs. Nothing is changed. Null if the character fits nowhere in it. */
export function setUpPlay(room: Room, contents: readonly LevelElement[], doc: Project, openings: readonly Opening[], selected: ReadonlySet<string> = new Set()): PlaySetup | null {
  const { settings } = doc;
  const tile = tileSize(settings);
  const origin = levelOrigin(room);
  if (!roomBounds(room)) return null;
  const doors = openings.filter((o) => o.onWall).map((o) => o.door.id);
  const world = buildWorld(room, inPlay(room, contents, playerHeight(settings)), tile, origin, doors, new Set(doc.requirements.filter((r) => r.kind === 'key').map((r) => r.id)));
  const height = playerHeight(settings) / tile;
  const start = startOf(world, bodyOf(height), contents, openings, selected, tile, origin);
  if (!start) return null;
  const screen = cameraSize(settings);
  return {
    world,
    kit: kitOf(doc),
    exits: exitsOf(openings, tile, origin),
    height,
    start,
    screen: { width: screen.width / tile, height: screen.height / tile },
    zones: contents.filter(isZone).map((z) => ({ kind: zoneKind(z), x: z.x / tile, y: z.y / tile, width: z.width / tile, height: z.height / tile })),
  };
}

/** How far the start may be above the ground and still be put on it, in tiles: a figure drawn a little off the floor stands on it. */
const NEAR_GROUND = 0.5;

/** The selected player figure, else the first one, else just inside a door (one in a side wall first, from the left), else the middle of the room. */
function startOf(world: PlayWorld, body: Body, contents: readonly LevelElement[], openings: readonly Opening[], selected: ReadonlySet<string>, tile: number, origin: Vec): Vec | null {
  const figures = contents.filter(isFigure);
  const figure = figures.find((f) => selected.has(f.id)) ?? figures[0];
  if (figure) return standingFit(world, body, { x: figure.x / tile, y: figure.y / tile }, NEAR_GROUND);
  const side = (o: Opening) => (o.side === 'e' || o.side === 'w' ? 0 : 1);
  const doors = openings.filter((o) => o.onWall).sort((a, b) => side(a) - side(b) || a.seg.a.x - b.seg.a.x || a.seg.a.y - b.seg.a.y);
  const door = doors[0];
  if (door) {
    const { a, b } = door.seg;
    const [x, y] = [((a.x + b.x) / 2 - origin.x) / tile, (Math.max(a.y, b.y) - origin.y) / tile];
    const step = body.radius + 0.1;
    const inside = { e: { x: x - step, y }, w: { x: x + step, y }, n: { x, y: y + body.height }, s: { x, y } }[door.side];
    return standingFit(world, body, inside);
  }
  const { bounds: r } = world;
  const middle = nearestFit(world, body, { x: (r.x0 + r.x1) / 2, y: (r.y0 + r.y1) / 2 });
  return middle && standingFit(world, body, middle);
}

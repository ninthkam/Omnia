import { aimPoint, bodyBox, isDrone, isLaunchPad, isLoop, isMover, isRoller, isTrapDoor, speedOf, type PathElement } from '../model/moving';
import { isCrusher, middleBox, STEP, wayOf } from '../model/obstacles';
import type { CrusherElement, LevelElement, MoverElement, Vec } from '../model/types';
import type { Body } from './body';
import type { Edge, Ledge } from './playWorld';

/**
 * The moving things of a level while it is played: movers, rolling objects,
 * patrol drones, trap doors and launch pads. Where something is depends only on how far it
 * has gone, so a run is always the same. The blocks of crushers are here too, but
 * hunters.ts moves them. Measured in tiles and seconds.
 */

/** A path to travel, measured along its legs. */
interface Track {
  points: readonly Vec[];
  /** How far along each point is. */
  at: readonly number[];
  long: number;
  /** What happens at the end: back the same way, or on from the start (a loop has a leg to it). */
  end: 'back' | 'on';
}

interface Traveller {
  readonly id: string;
  readonly track: Track;
  readonly speed: number;
  /** Off while it waits for a trigger: it stays where it is. */
  on: boolean;
  /** How far it has gone. */
  gone: number;
  /** Where its middle is, and how far that moved in the last tick. */
  x: number;
  y: number;
  dx: number;
  dy: number;
}

/** A platform or block. Its edges, or its ledge, go where it goes. */
export interface Mover extends Traveller {
  readonly kind: 'mover';
  readonly width: number;
  readonly height: number;
  readonly edges: readonly Edge[];
  readonly ledge: Ledge | null;
  /** For the block of a crusher, all that it could ever pass over; null for anything that follows a path. */
  readonly strip: { x0: number; y0: number; x1: number; y1: number } | null;
}

/** A ball or a patrol drone. Touching it is the end. */
export interface Roller extends Traveller {
  readonly kind: 'roller' | 'drone';
  readonly radius: number;
  /** How far it has turned, in radians. */
  turn: number;
}

/** A thin door that holds from both sides until it is stood on. */
export interface TrapDoor {
  readonly id: string;
  readonly kind: 'trapDoor';
  readonly x0: number;
  readonly x1: number;
  readonly y: number;
  /** Opened by a trigger instead of by standing on it. */
  wired: boolean;
  /** Whether a trigger holds it open. */
  held: boolean;
  open: boolean;
  /** How long ago it opened. */
  age: number;
}

/** Where a launch pad throws whoever steps on it: their feet get to the tip of its arrow. */
export interface Pad {
  readonly id: string;
  /** Off while it waits for a trigger. */
  on: boolean;
  readonly x0: number;
  readonly x1: number;
  readonly top: number;
  readonly foot: number;
  readonly tip: Vec;
}

export interface Travel {
  movers: readonly Mover[];
  rollers: readonly Roller[];
  doors: readonly TrapDoor[];
  pads: readonly Pad[];
  /** Those near enough to the character to matter now. */
  nearMovers: readonly Mover[];
  nearRollers: readonly Roller[];
  /** Trap doors that are not shut. */
  open: Set<TrapDoor>;
  /** All but the pads, which never change, for drawing them. */
  byId: ReadonlyMap<string, Mover | Roller | TrapDoor>;
}

/** How long a trap door stays open, and how long it takes to swing. */
export const DOOR_OPEN = 2;
const SWING = 0.16;
/** Only what is this near the character can touch it before it is looked at again. */
const NEAR = 8;

/** `tile` is the size of a tile in map units. */
export function travelOf(elements: readonly LevelElement[], tile: number): Travel {
  const movers = [...elements.filter(isMover).map((e) => newMover(e, tile)), ...elements.filter(isCrusher).map((e) => crusherBlock(e, tile))];
  const rollers = elements.filter((e) => isRoller(e) || isDrone(e)).map((e): Roller => ({ ...newTraveller(e, tile), kind: e.type, radius: e.size / tile / 2, turn: 0 }));
  const doors = elements.filter(isTrapDoor).map((e): TrapDoor => ({ id: e.id, kind: 'trapDoor', x0: e.x / tile, x1: (e.x + e.width) / tile, y: e.y / tile, wired: false, held: false, open: false, age: 0 }));
  const pads = elements.filter(isLaunchPad).map((e): Pad => {
    const box = bodyBox(e);
    const tip = aimPoint(e);
    return { id: e.id, on: true, x0: e.x / tile, x1: (e.x + e.width) / tile, top: box.y / tile, foot: e.y / tile, tip: { x: tip.x / tile, y: tip.y / tile } };
  });
  const byId = new Map([...movers, ...rollers, ...doors].map((e) => [e.id, e]));
  return { movers, rollers, doors, pads, nearMovers: movers, nearRollers: rollers, open: new Set(), byId };
}

function newTraveller(e: PathElement, tile: number): Traveller {
  const points = e.path.map((p) => ({ x: p.x / tile, y: p.y / tile }));
  const loop = isLoop(e);
  if (loop) points.push(points[0]!);
  const at = [0];
  for (let i = 1; i < points.length; i++) at.push(at[i - 1]! + Math.hypot(points[i]!.x - points[i - 1]!.x, points[i]!.y - points[i - 1]!.y));
  return { id: e.id, track: { points, at, long: at.at(-1)!, end: loop || e.type === 'roller' ? 'on' : 'back' }, speed: speedOf(e), on: true, gone: 0, ...points[0]!, dx: 0, dy: 0 };
}

function newMover(e: MoverElement, tile: number): Mover {
  return moverOf(newTraveller(e, tile), e.width / tile, e.height / tile, null);
}

function crusherBlock(e: CrusherElement, tile: number): Mover {
  const at = { x: e.x / tile, y: e.y / tile };
  const b = middleBox(e);
  const way = STEP[wayOf(e)];
  const far = (v: number, w: number, end: 1 | -1) => (w === end ? end * Infinity : v / tile);
  const strip = { x0: far(b.x, way.x, -1), y0: far(b.y, way.y, -1), x1: far(b.x + b.width, way.x, 1), y1: far(b.y + b.height, way.y, 1) };
  return moverOf({ id: e.id, track: { points: [at], at: [0], long: 0, end: 'back' }, speed: 0, on: true, gone: 0, ...at, dx: 0, dy: 0 }, e.size / tile, e.size / tile, strip);
}

function moverOf(t: Traveller, width: number, height: number, strip: Mover['strip']): Mover {
  const edges: Edge[] = [];
  const ledge: Ledge | null = height > 0 ? null : { x0: 0, x1: 0, y: 0, piece: null };
  const m: Mover = { ...t, kind: 'mover', width, height, edges, ledge, strip };
  if (ledge) ledge.piece = m;
  else for (const [nx, ny] of [[0, -1], [1, 0], [0, 1], [-1, 0]] as const) edges.push({ ax: 0, ay: 0, bx: 0, by: 0, nx, ny, piece: m });
  settle(m);
  return m;
}

/** Puts a mover's edges where it is now, or where it was some share of the last tick ago. */
export function settle(m: Mover, ago = 0): void {
  const [x, y] = [m.x - m.dx * ago, m.y - m.dy * ago];
  const [x0, x1, y0, y1] = [x - m.width / 2, x + m.width / 2, y - m.height / 2, y + m.height / 2];
  if (m.ledge) [m.ledge.x0, m.ledge.x1, m.ledge.y] = [x0, x1, y];
  const [top, right, foot, left] = m.edges;
  if (!top || !right || !foot || !left) return;
  [top.ax, top.ay, top.bx, top.by] = [x0, y0, x1, y0];
  [right.ax, right.ay, right.bx, right.by] = [x1, y0, x1, y1];
  [foot.ax, foot.ay, foot.bx, foot.by] = [x1, y1, x0, y1];
  [left.ax, left.ay, left.bx, left.by] = [x0, y1, x0, y0];
}

/** Moves on by some way. */
function go(t: Traveller, far: number): void {
  const { points, at, long, end } = t.track;
  if (!t.on || long < 1e-6) {
    t.dx = t.dy = 0;
    return;
  }
  const before = t.gone % long;
  t.gone += far;
  let along = t.gone % (end === 'back' ? long * 2 : long);
  if (along > long) along = long * 2 - along;
  let i = 1;
  while (i < at.length - 1 && at[i]! < along) i++;
  const [a, b] = [points[i - 1]!, points[i]!];
  const leg = at[i]! - at[i - 1]!;
  const share = leg > 0 ? (along - at[i - 1]!) / leg : 0;
  const [x, y] = [a.x + (b.x - a.x) * share, a.y + (b.y - a.y) * share];
  // A ball that starts again does not fly back there.
  const again = end === 'on' && far > 0 && along < before && Math.hypot(points[0]!.x - points.at(-1)!.x, points[0]!.y - points.at(-1)!.y) > 1e-6;
  [t.dx, t.dy] = again ? [0, 0] : [x - t.x, y - t.y];
  [t.x, t.y] = [x, y];
}

const isNear = (t: Traveller, w: number, h: number, at: Vec) => Math.abs(t.x - at.x) < w / 2 + NEAR && Math.abs(t.y - at.y) < h / 2 + NEAR;

/** One tick of everything that moves. `at` is where the character's feet are. */
export function stepTravel(t: Travel, dt: number, at: Vec, body: Body): void {
  for (const m of t.movers) {
    if (m.strip) continue;
    go(m, m.speed * dt);
    settle(m);
  }
  for (const r of t.rollers) {
    go(r, r.speed * dt);
    r.turn += (Math.hypot(r.dx, r.dy) / Math.max(r.radius, 1e-6)) * (r.dx < 0 ? -1 : 1);
  }
  if (t.movers.length > 0) t.nearMovers = t.movers.filter((m) => isNear(m, m.width, m.height, at));
  if (t.rollers.length > 0) t.nearRollers = t.rollers.filter((r) => isNear(r, r.radius * 2, r.radius * 2, at));
  for (const d of t.open) {
    d.age += dt;
    if (d.held) d.age = Math.min(d.age, DOOR_OPEN - SWING);
    if (d.held || d.age < DOOR_OPEN - SWING) continue;
    // It does not close on anyone.
    if (at.x > d.x0 - body.radius && at.x < d.x1 + body.radius && at.y > d.y + 1e-3 && at.y - body.height < d.y) d.age = DOOR_OPEN - SWING;
    else if (d.age >= DOOR_OPEN - 1e-9) {
      d.open = false;
      t.open.delete(d);
    }
  }
}

export function openDoor(t: Travel, door: TrapDoor): void {
  door.open = true;
  door.age = 0;
  t.open.add(door);
}

/** A trigger opens a trap door and holds it open, or lets it close. On its way it turns round where it is. */
export function switchDoor(t: Travel, door: TrapDoor, on: boolean): void {
  if (door.held === on) return;
  door.held = on;
  const swung = Math.min(door.age, SWING, DOOR_OPEN - door.age);
  if (!on) door.age = DOOR_OPEN - swung;
  else if (door.open) door.age = swung;
  else openDoor(t, door);
}

/** How far open a trap door is, from 0 to 1. */
export const swingOf = (d: TrapDoor): number => (d.open ? Math.max(0, Math.min(1, d.age / SWING, (DOOR_OPEN - d.age) / SWING)) : 0);

/** Everything back to where it starts. */
export function resetTravel(t: Travel): void {
  for (const m of [...t.movers, ...t.rollers]) {
    [m.gone, m.dx, m.dy] = [0, 0, 0];
    [m.x, m.y] = [m.track.points[0]!.x, m.track.points[0]!.y];
    if (m.kind === 'mover') settle(m);
    else m.turn = 0;
  }
  for (const d of t.open) d.open = d.held = false;
  t.open.clear();
  [t.nearMovers, t.nearRollers] = [t.movers, t.rollers];
}

/** Remembers where movers and rolling objects are. What it returns puts them back there after a reset. Trap doors are left to what holds them open, and drones and crushers start again; so do rolling objects if `anew` is set. */
export function keepTravel(t: Travel, anew = false): () => void {
  const was = [...t.movers.filter((m) => !m.strip), ...t.rollers.filter((r) => r.kind === 'roller' && !anew)].map((m) => [m, m.gone, m.x, m.y, m.kind === 'mover' ? 0 : m.turn] as const);
  return () => {
    for (const [m, gone, x, y, turn] of was) {
      [m.gone, m.x, m.y] = [gone, x, y];
      if (m.kind === 'mover') settle(m);
      else m.turn = turn;
    }
  };
}

/** Where a thing is drawn: its middle in tiles, how far it has turned, and how far open it is (0 to 1). */
export interface Shown {
  x: number;
  y: number;
  turn: number;
  open: number;
}

/** A thing as it is some share of the way from the last tick to this one, or null if it does not move. */
export function shownAt(t: Travel, id: string, share: number): Shown | null {
  const e = t.byId.get(id);
  if (!e) return null;
  if (e.kind === 'trapDoor') return { x: e.x0, y: e.y, turn: 0, open: swingOf(e) };
  const ago = 1 - share;
  return { x: e.x - e.dx * ago, y: e.y - e.dy * ago, turn: e.kind === 'mover' ? 0 : e.turn, open: 0 };
}

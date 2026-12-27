import type { Body } from './body';
import type { Character } from './character';
import type { Gate } from './doorways';
import type { PlayWorld } from './playWorld';
import { resetHazards, stepHazards } from './hazards';
import { resetHunters, stepHunters } from './hunters';
import { keepItems, resetItems, stepItems, type Touch } from './items';
import { keepSignals, resetSignals, stateOf, stepSignals } from './signals';
import { keepTravel, openDoor, resetTravel, stepTravel, type Mover, type TrapDoor } from './travel';

/**
 * Ground that does something when it is touched: breakable, crumbling and
 * bumper pieces. They are kept apart from the fused ground, so one can go
 * without anything being worked out again. With what moves (travel.ts) this is
 * all of a level that changes while it is played; the document never does. Times are in seconds.
 */

export type PieceKind = 'breakable' | 'crumbling' | 'bumper';

export interface Piece {
  /** The element it was drawn as. */
  readonly id: string;
  readonly kind: PieceKind;
  /** Broken or fallen: it is not there any more. */
  gone: boolean;
  /** Time until crumbling ground falls; null until it is stood on. */
  left: number | null;
  /** How long ago it began to shake, or went. */
  age: number;
}

/** Anything but plain ground that the character can meet. */
export type Touched = Piece | Mover | TrapDoor | Gate;

export const newPiece = (id: string, kind: PieceKind): Piece => ({ id, kind, gone: false, left: null, age: 0 });

/** How long crumbling ground lasts under a character of ordinary weight. */
export const CRUMBLE = 0.5;

/** Something breaks, at once. */
export function smash(world: PlayWorld, piece: Piece): void {
  piece.gone = true;
  piece.age = 0;
  world.changed.add(piece);
}

/** Something is stood on. Trap doors drop open, and crumbling ground minds the first time. */
export function tread(world: PlayWorld, piece: Touched | null, weight: number): void {
  if (piece?.kind === 'trapDoor') return piece.wired ? undefined : openDoor(world.travel, piece);
  if (piece?.kind !== 'crumbling' || piece.left !== null) return;
  piece.left = CRUMBLE / weight;
  piece.age = 0;
  world.changed.add(piece);
}

/** One tick of the level itself, before the character's. Returns the items that were just touched. */
export function stepWorld(world: PlayWorld, dt: number, at: Character, body: Body): readonly Touch[] {
  const touched = stepItems(world.items, at, body, (id) => stateOf(world.signals, id) === 'waits');
  stepSignals(world.signals, at, body);
  stepHazards(world.hazards, at, body);
  stepHunters(world, dt, at, body);
  stepTravel(world.travel, dt, at, body);
  world.solid.moving = world.travel.nearMovers;
  for (const piece of world.changed) {
    piece.age += dt;
    if (piece.gone || piece.left === null) continue;
    piece.left -= dt;
    // A hair of slack, so it lasts the same number of ticks however they add up.
    if (piece.left <= 1e-9) smash(world, piece);
  }
  return touched;
}

/** Puts the level back as it was at the start. */
export function resetWorld(world: PlayWorld): void {
  for (const piece of world.changed) [piece.gone, piece.left, piece.age] = [false, null, 0];
  world.changed.clear();
  resetItems(world.items);
  resetHazards(world.hazards);
  resetHunters(world.hunters);
  resetSignals(world.signals);
  resetTravel(world.travel);
  world.solid.moving = world.travel.nearMovers;
}

/** Long enough ago that nothing is seen of it any more. */
const LONG_GONE = 60;

/**
 * Remembers the level as it is now, for a save point. What it returns puts it
 * back like that. Ground that was only shaking is whole again, and trap doors
 * that nothing holds open are shut, so nobody comes back to a floor on its way out.
 * Obstacles start afresh, so nobody comes back to a drone on top of them.
 */
export function keepWorld(world: PlayWorld): () => void {
  return keep(world, (p) => p.gone, false);
}

/**
 * Makes a level ready for the character to come back to. What was done in it
 * stays, but ground that crumbled is whole again, and rolling objects start
 * again like obstacles do, so nobody comes back to a way that is gone or to a
 * boulder at the door.
 */
export function refreshWorld(world: PlayWorld): void {
  keep(world, (p) => p.gone && p.kind === 'breakable', true)();
}

function keep(world: PlayWorld, stays: (p: Piece) => boolean, anew: boolean): () => void {
  const gone = [...world.changed].filter(stays);
  const back = [keepItems(world.items), keepSignals(world.signals), keepTravel(world.travel, anew)];
  return () => {
    resetWorld(world);
    for (const piece of gone) breakBefore(world, piece);
    for (const put of back) put();
  };
}

/** Something was broken some time ago. */
export function breakBefore(world: PlayWorld, piece: Piece): void {
  smash(world, piece);
  piece.age = LONG_GONE;
}

import type { PlayWorld } from './playWorld';

/**
 * Ground that does something when it is touched: breakable, crumbling and
 * bumper pieces. They are kept apart from the fused ground, so one can go
 * without anything being worked out again. This is all of a level that
 * changes while it is played; the document never does. Times are in seconds.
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

export const newPiece = (id: string, kind: PieceKind): Piece => ({ id, kind, gone: false, left: null, age: 0 });

/** How long crumbling ground lasts under a character of ordinary weight. */
export const CRUMBLE = 0.5;

/** Something breaks, at once. */
export function smash(world: PlayWorld, piece: Piece): void {
  piece.gone = true;
  piece.age = 0;
  world.changed.add(piece);
}

/** Something is stood on. Only crumbling ground minds, and only the first time. */
export function tread(world: PlayWorld, piece: Piece | null, weight: number): void {
  if (piece?.kind !== 'crumbling' || piece.left !== null) return;
  piece.left = CRUMBLE / weight;
  piece.age = 0;
  world.changed.add(piece);
}

/** One tick of the level itself. */
export function stepWorld(world: PlayWorld, dt: number): void {
  for (const piece of world.changed) {
    piece.age += dt;
    if (piece.gone || piece.left === null) continue;
    piece.left -= dt;
    // A hair of slack, so it lasts the same number of ticks however they add up.
    if (piece.left <= 1e-9) smash(world, piece);
  }
}

/** Puts the level back as it was at the start. */
export function resetWorld(world: PlayWorld): void {
  for (const piece of world.changed) [piece.gone, piece.left, piece.age] = [false, null, 0];
  world.changed.clear();
}

import { bodyOf, deepest, type Body } from '../../../src/play/body';
import { characterAt, NO_CONTROLS, stepCharacter, TICK, type Character, type Controls } from '../../../src/play/character';
import { stepWorld } from '../../../src/play/pieces';
import { buildWorld, type PlayWorld } from '../../../src/play/playWorld';
import { movesOf, type Moves } from '../../../src/play/profile';
import { createProject } from '../../../src/model/project';
import { createRoom } from '../../../src/model/rooms';
import type { BlockElement, LevelElement, PlatformElement, ShapeElement, SurfaceKind } from '../../../src/model/types';

/** Levels and runs for testing play mode, in tiles. */

export const TILE = 8;
export const BODY = bodyOf(2);
/** How the character of a new world moves. */
export const MOVES: Moves = movesOf(createProject());
let n = 0;
const id = () => `e${++n}`;

export const box = (x: number, y: number, width: number, height: number, surface?: SurfaceKind): BlockElement => ({ id: id(), type: 'block', rects: [{ x: x * TILE, y: y * TILE, width: width * TILE, height: height * TILE }], ...(surface && { surface }) });
/** Points as [x, y], or [x, y, 1] for a rounded one. */
export const shape = (points: readonly (readonly number[])[], surface?: SurfaceKind): ShapeElement => ({ id: id(), type: 'shape', points: points.map(([x, y, smooth]) => ({ x: x! * TILE, y: y! * TILE, ...(smooth && { smooth: true }) })), ...(surface && { surface }) });
export const platform = (x: number, y: number, width: number, surface?: SurfaceKind): PlatformElement => ({ id: id(), type: 'platform', x: x * TILE, y: y * TILE, width: width * TILE, ...(surface && { surface }) });

export function world(width: number, height: number, elements: LevelElement[]): PlayWorld {
  return buildWorld(createRoom({ x: 0, y: 0, width: width * TILE, height: height * TILE }, 'layer', 'Room'), elements, TILE, { x: 0, y: 0 });
}

export class Run {
  c: Character;
  dead = false;
  ticks = 0;
  constructor(
    readonly w: PlayWorld,
    x: number,
    y: number,
    readonly body: Body = BODY,
    public moves: Moves = MOVES,
  ) {
    this.c = characterAt(x, y);
  }

  /** Holds some controls for a time, or until something is so. Returns whether that happened. */
  hold(input: Partial<Controls>, seconds: number, until?: (c: Character) => boolean): boolean {
    for (let i = 0; i < Math.round(seconds / TICK); i++) {
      this.ticks++;
      stepWorld(this.w, TICK);
      if (stepCharacter(this.c, { ...NO_CONTROLS, ...input }, this.w, this.body, this.moves) === 'dead') this.dead = true;
      if (this.dead) return false;
      if (until?.(this.c)) return true;
    }
    return !until;
  }

  settle(): this {
    this.hold({}, 1);
    return this;
  }

  get inGround(): number {
    return deepest(this.w, this.body, this.c.x, this.c.y, 0)?.depth ?? 0;
  }
}

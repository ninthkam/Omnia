import { bodyOf, deepest, type Body } from '../../../src/play/body';
import { characterAt, NO_CONTROLS, stepCharacter, TICK, type Character, type Controls } from '../../../src/play/character';
import { stepWorld } from '../../../src/play/pieces';
import { buildWorld, type PlayWorld } from '../../../src/play/playWorld';
import { movesOf, type Kit, type Moves } from '../../../src/play/profile';
import { createProject } from '../../../src/model/project';
import { createRoom } from '../../../src/model/rooms';
import type { BlockElement, ChaserElement, CrusherElement, DroneElement, LaunchPadElement, LevelElement, MineElement, MoverElement, PlatformElement, RollerElement, ShapeElement, Side, SurfaceKind, TrapDoorElement, TriggerElement, TriggerKind, TurretElement, WindElement, WireElement } from '../../../src/model/types';

/** Levels and runs for testing play mode, in tiles. */

export const TILE = 8;
export const BODY = bodyOf(2);
/** How the character of a new world moves. */
export const MOVES: Moves = movesOf(createProject());
/** Always these moves, whatever the player has. */
export const kitWith = (moves: Moves): Kit => ({ brings: () => true, moves: () => moves });
let n = 0;
const id = () => `e${++n}`;

export const box = (x: number, y: number, width: number, height: number, surface?: SurfaceKind): BlockElement => ({ id: id(), type: 'block', rects: [{ x: x * TILE, y: y * TILE, width: width * TILE, height: height * TILE }], ...(surface && { surface }) });
/** Points as [x, y], or [x, y, 1] for a rounded one. */
export const shape = (points: readonly (readonly number[])[], surface?: SurfaceKind): ShapeElement => ({ id: id(), type: 'shape', points: points.map(([x, y, smooth]) => ({ x: x! * TILE, y: y! * TILE, ...(smooth && { smooth: true }) })), ...(surface && { surface }) });
export const platform = (x: number, y: number, width: number, surface?: SurfaceKind): PlatformElement => ({ id: id(), type: 'platform', x: x * TILE, y: y * TILE, width: width * TILE, ...(surface && { surface }) });

type At = readonly [number, number];
const pathOf = (stops: readonly At[]) => stops.map(([x, y]) => ({ x: x * TILE, y: y * TILE }));
/** Its middle goes along `stops`. A height of 0 makes it a thin platform. */
export const mover = (width: number, height: number, stops: readonly At[], more: Pick<MoverElement, 'speed' | 'loop'> = {}): MoverElement => ({ id: id(), type: 'mover', width: width * TILE, height: height * TILE, path: pathOf(stops), ...more });
export const roller = (size: number, stops: readonly At[], speed?: number): RollerElement => ({ id: id(), type: 'roller', size: size * TILE, path: pathOf(stops), ...(speed && { speed }) });
export const trapDoor = (x: number, y: number, width: number): TrapDoorElement => ({ id: id(), type: 'trapDoor', x: x * TILE, y: y * TILE, width: width * TILE, hinge: 'left' });
export const launchPad = (x: number, y: number, width: number, aimX: number, aimY: number): LaunchPadElement => ({ id: id(), type: 'launchPad', x: x * TILE, y: y * TILE, width: width * TILE, aim: { x: aimX * TILE, y: aimY * TILE } });

/** A mine by its middle, a patrol drone by the middles of its stops, and wind by its box. */
export const mine = (x: number, y: number, size = 1, toggle = false): MineElement => ({ id: id(), type: 'mine', x: x * TILE, y: y * TILE, size: size * TILE, ...(toggle && { toggle }) });
export const drone = (stops: readonly At[], more: Pick<DroneElement, 'speed' | 'loop'> = {}, size = 1): DroneElement => ({ id: id(), type: 'drone', size: size * TILE, path: pathOf(stops), ...more });
export const wind = (x: number, y: number, width: number, height: number, way: Side, speed?: number): WindElement => ({ id: id(), type: 'wind', x: x * TILE, y: y * TILE, width: width * TILE, height: height * TILE, way, ...(speed && { speed }) });

type Sees = { size?: number; range?: number; speed?: number };
const seer = (x: number, y: number, usual: number, { size = usual, ...more }: Sees) => ({ id: id(), x: x * TILE, y: y * TILE, size: size * TILE, ...more });
/** By their middle. */
export const crusher = (x: number, y: number, way: Side, more: Sees = {}): CrusherElement => ({ type: 'crusher', way, ...seer(x, y, 2, more) });
export const chaser = (x: number, y: number, more: Sees = {}): ChaserElement => ({ type: 'chaser', ...seer(x, y, 1, more) });
export const turret = (x: number, y: number, more: Sees = {}): TurretElement => ({ type: 'turret', ...seer(x, y, 1, more) });

/** By the top-left corner of its box. */
export const trigger = (kind: TriggerKind, x: number, y: number, width = kind === 'plate' ? 2 : 1, height = kind === 'plate' ? 0.25 : 1): TriggerElement => ({ id: id(), type: 'trigger', kind, x: x * TILE, y: y * TILE, width: width * TILE, height: height * TILE });
export const wire = (from: { id: string }, to: { id: string }): WireElement => ({ id: id(), type: 'wire', from: from.id, to: to.id, text: '' });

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
      stepWorld(this.w, TICK, this.c, this.body);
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

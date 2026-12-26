import { isDrone, isMoving } from '../model/moving';
import { isMine, isSeer, isWind } from '../model/obstacles';
import { isItem, isTerrain } from '../model/terrain';
import type { AbilityId, LevelElement, Room, Vec } from '../model/types';
import { canStand, fits, footing, type Body } from './body';
import { characterAt, NO_CONTROLS, stepCharacter, TICK, type Character, type Controls } from './character';
import { buildWorld, type PlayWorld } from './playWorld';
import type { Moves } from './profile';

/**
 * Whether the character can make a jump, and where it could land from a
 * spot. Nothing is worked out from formulas: the character of play mode tries
 * the jump in the level, over and over, each time a little differently. So a
 * jump found here can be made in play with the same buttons, and slopes,
 * wind, water and ceilings all count. A jump not found is only that: the
 * tries are well chosen, but not everything that could be done.
 *
 * Trying takes a while, so both are generators that stop after every try.
 * Measured in tiles and seconds.
 */

/** Whether a piece of a level can matter to a jump. */
export const mattersToJumps = (e: LevelElement): boolean => isTerrain(e) || (isMoving(e) && !isDrone(e)) || isMine(e) || isWind(e) || (isItem(e) && e.kind === 'hazard');

/** The level as it starts, with everything standing still. What hunts or flies about is left out. Only `area` of it counts, if that is given (in tiles). */
export function stillWorld(room: Room, elements: readonly LevelElement[], tile: number, origin: Vec, area?: PlayWorld['bounds']): PlayWorld {
  const world = buildWorld(room, elements.filter((e) => !isSeer(e) && !isDrone(e)), tile, origin);
  // Nothing pushes, as nothing moves. Its edges are still there.
  world.travel.nearMovers = [];
  if (area) {
    const { bounds: b } = world;
    world.bounds = { x0: Math.max(b.x0, area.x0), y0: Math.max(b.y0, area.y0), x1: Math.min(b.x1, area.x1), y1: Math.min(b.y1, area.y1) };
  }
  return world;
}

export type Verdict =
  /** With what to hold at every tick, from standing at `start`. */
  | { kind: 'yes'; start: Vec; controls: readonly Controls[] }
  /** Only with one more ability: any of these will do. */
  | { kind: 'needs'; abilities: readonly AbilityId[] }
  | { kind: 'no' }
  /** There is nothing to jump from, or the landing is inside the ground. */
  | { kind: 'noStart' }
  | { kind: 'noEnd' };

/** Abilities that may make a jump possible, the plainest first. */
const HELPS: readonly [AbilityId, Partial<Moves>][] = [
  ['jump', { canJump: true }],
  ['run', { canRun: true }],
  ['doubleJump', { canDoubleJump: true }],
  ['dash', { canDash: true }],
  ['glide', { canGlide: true }],
  ['wallJump', { canWallJump: true }],
  ['climb', { canClimb: true }],
];

/** Tries a jump with the moves the character has, and if it cannot be made, with each further ability in turn. */
export function* checkJump(world: PlayWorld, body: Body, moves: Moves, from: Vec, to: Vec): Generator<undefined, Verdict> {
  const start = standNear(world, body, from);
  if (!start) return { kind: 'noStart' };
  const goal = goalAt(world, body, to);
  if (!goal) return { kind: 'noEnd' };
  const found = yield* search(world, body, moves, start, goal);
  if (found) return found;
  const abilities: AbilityId[] = [];
  for (const [ability, more] of HELPS) {
    const with_ = { ...moves, ...more };
    if (Object.keys(more).every((k) => moves[k as keyof Moves] === with_[k as keyof Moves])) continue;
    if (!with_.canJump && ability !== 'run' && ability !== 'dash') continue;
    if (yield* search(world, body, with_, start, goal, ability)) abilities.push(ability);
  }
  return abilities.length > 0 ? { kind: 'needs', abilities } : { kind: 'no' };
}

/** Where it could land, and all it passes on the way. It fills up while it is worked out. */
export interface Reach {
  start: Vec | null;
  /** Places on the ground, by a quarter of a tile. */
  readonly lands: Map<string, Vec>;
  /** Half tiles the middle of the body went through, as x and y in half tiles. */
  readonly passed: Map<number, [number, number]>;
}

export const newReach = (): Reach => ({ start: null, lands: new Map(), passed: new Map() });
export const cellKey = (x: number, y: number) => (x + 0x8000) * 0x10000 + (y + 0x8000);

export function* findReach(world: PlayWorld, body: Body, moves: Moves, from: Vec, reach: Reach): Generator<undefined, void> {
  const start = standNear(world, body, from);
  reach.start = start;
  if (!start) return;
  const see = (c: Character) => {
    const [x, y] = [Math.floor(c.x * 2), Math.floor((c.y - body.height / 2) * 2)];
    reach.passed.set(cellKey(x, y), [x, y]);
  };
  for (const dir of [1, -1] as const) {
    const offs = yield* takeOffs(world, body, moves, start, dir);
    for (const plan of roaming(world, moves, dir)) {
      for (const off of offs) {
        if (!fitsPlan(off, plan)) continue;
        const end = fly(world, body, moves, off, plan, null, see);
        if (end) reach.lands.set(`${Math.round(end.x * 4)},${Math.round(end.y * 4)}`, { x: end.x, y: end.y });
        yield;
      }
    }
  }
}

// ------------------------------------------------------------- places --

/** How far to the side of the end of an arc the ground may be, nearest first. */
const ASIDE = [0, 0.25, -0.25, 0.5, -0.5, 0.75, -0.75, 1, -1];

/** Where the character stands at one end of an arc: on the ground within a tile of it, and safe there. */
export function standNear(world: PlayWorld, body: Body, at: Vec): Vec | null {
  for (const dx of ASIDE) {
    for (const up of [0.6, 0.1, 1]) {
      const [x, y] = [at.x + dx, at.y - up];
      if (!fits(world, body, x, y)) continue;
      const ground = footing(world, body, x, y, up + 0.65, true);
      if (ground && canStand(ground.ny) && fits(world, body, x, y + Math.max(0, ground.drop))) return { x, y: y + Math.max(0, ground.drop) };
      break;
    }
  }
  return null;
}

/** What counts as getting there: standing about there, or passing through where there is no ground. */
interface Goal {
  x: number;
  y: number;
  stand: boolean;
}

function goalAt(world: PlayWorld, body: Body, to: Vec): Goal | null {
  const spot = standNear(world, body, to);
  if (spot) return { ...spot, stand: true };
  return world.isOpen(to) ? { ...to, stand: false } : null;
}

const LANDS_WITHIN = 1;
const PASSES_WITHIN = 0.3;
/** A wall is left at its very top, so from there it may walk this far to the landing. */
const WALKS = 3;

function isThere(c: Character, body: Body, goal: Goal): boolean {
  if (goal.stand) return c.grounded && Math.abs(c.x - goal.x) <= LANDS_WITHIN && Math.abs(c.y - goal.y) <= LANDS_WITHIN;
  const near = Math.max(c.y - body.height + body.radius, Math.min(c.y - body.radius, goal.y));
  return Math.hypot(goal.x - c.x, goal.y - near) <= body.radius + PASSES_WITHIN;
}

// -------------------------------------------------------------- plans --

/** What to do from the moment it takes off. Times are in ticks from then. */
interface Plan {
  /** How long jump is held; 0 just walks off the edge. */
  hold: number;
  /** Before `wait` it goes `first`; then to the goal, or without one the way `then` says. */
  first: number;
  wait: number;
  then: number;
  /** When jump is pressed again, for a second jump or to glide, and held. */
  second: number;
  dash: number;
  /** Jumps off walls on its way, or climbs them. */
  walls: 'kick' | 'climb' | null;
}

const NEVER = Infinity;
const FULL = 1e6;

/** How many ticks a full jump rises. */
const riseTicks = (m: Moves) => m.jumpDistance / m.runSpeed / 2 / TICK;

const at = (rise: number, shares: readonly number[]) => shares.map((s) => Math.max(1, Math.round(s * rise)));

/** Plans to get to a goal on one side, the plainest first. With `only`, those that make use of an ability. */
function* plansFor(world: PlayWorld, m: Moves, dir: 1 | -1, only?: AbilityId): Generator<Plan> {
  const rise = riseTicks(m);
  const plan = (p: Partial<Plan>): Plan => ({ hold: FULL, first: 0, wait: 0, then: 0, second: NEVER, dash: NEVER, walls: null, ...p });
  const holds = m.canJump ? [FULL, ...at(rise, [0.6, 0.3, 0.1])] : [];
  // To the goal, slowing down over it; straight on, which gets furthest; and later, or the other way first, round what is in the way.
  const straight: Partial<Plan>[] = [{}, { first: dir, wait: NEVER }];
  const later = at(rise, [0.25, 0.5, 0.9]).map((wait): Partial<Plan> => ({ wait }));
  const round = at(rise, [0.35, 0.7]).map((wait): Partial<Plan> => ({ wait, first: -dir }));
  const again = m.canJump && (m.canDoubleJump || m.canGlide) ? at(rise, [0.3, 0.6, 0.85, 1.05, 1.3, 1.55, 1.8, 2.05, 2.3]) : [];
  const dashes = m.canDash ? at(rise, [0.15, 0.45, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.2]) : [];
  if (only === undefined || only === 'jump' || only === 'run') {
    for (const s of [...straight, ...later, ...round]) for (const hold of [...holds, 0]) yield plan({ ...s, hold });
  }
  if (only !== 'dash') for (const s of [...straight, later[1]!, round[0]!]) for (const second of again) yield plan({ ...s, hold: Math.min(rise, second - 2), second });
  if (only !== 'doubleJump' && only !== 'glide') for (const s of [...straight, later[1]!]) for (const dash of dashes) for (const hold of [holds[0], 0]) if (hold !== undefined) yield plan({ ...s, hold, dash });
  for (const s of straight) for (const second of again) for (const dash of dashes) if (dash !== second) yield plan({ ...s, hold: Math.min(rise, second - 2), second, dash });
  if (m.canWallJump) for (const first of [dir, -dir]) for (const second of [NEVER, ...again.slice(3, 6)]) yield plan({ first, walls: 'kick', hold: second === NEVER ? FULL : rise, second });
  if (m.canClimb && world.climbs) for (const first of [dir, -dir]) for (const dash of [NEVER, ...dashes.slice(2, 5)]) yield plan({ first, walls: 'climb', dash });
}

/** Plans that go all ways, to see where it can get. */
function* roaming(world: PlayWorld, m: Moves, dir: 1 | -1): Generator<Plan> {
  const rise = riseTicks(m);
  const plan = (p: Partial<Plan>): Plan => ({ hold: FULL, first: dir, wait: 0, then: dir, second: NEVER, dash: NEVER, walls: null, ...p });
  const holds = m.canJump ? [FULL, ...at(rise, [0.6, 0.3, 0.1]), 0] : [0];
  const turns = at(rise, [0.2, 0.5, 0.8, 1.1, 1.4, 1.7, 2, 2.6]);
  const again = m.canJump && (m.canDoubleJump || m.canGlide) ? at(rise, [0.3, 0.7, 1, 1.3, 1.6, 1.9, 2.2]) : [];
  const dashes = m.canDash ? at(rise, [0.2, 0.6, 1, 1.4, 1.8]) : [];
  const ways: Partial<Plan>[] = [{}, ...turns.flatMap((wait) => [{ wait, then: 0 }, { wait, then: -dir }])];
  const few = [ways[0]!, ways[4]!, ways[7]!, ways[8]!, ways[12]!, ways[16]!];
  for (const hold of holds) for (const w of ways) yield plan({ ...w, hold });
  for (const second of again) for (const w of few) yield plan({ ...w, hold: Math.min(rise, second - 2), second });
  for (const dash of dashes) for (const w of few) yield plan({ ...w, dash });
  for (const second of again) for (const dash of dashes) if (second !== dash) yield plan({ hold: Math.min(rise, second - 2), second, dash });
  if (m.canWallJump) for (const wait of [NEVER, ...turns]) yield plan({ walls: 'kick', wait });
  if (m.canClimb && world.climbs) yield plan({ walls: 'climb' });
}

// ---------------------------------------------------------- take-offs --

/** The character at the moment it takes off, and what was held until then. */
interface TakeOff {
  c: Character;
  start: Vec;
  before: readonly Controls[];
  dir: 1 | -1;
  /** It walked off the edge, so without a jump it falls. */
  off: boolean;
}

/** Run-ups to try, in tiles. */
const RUN_UPS = [0, 1, 3, 6];
/** How far past its place on the arc it may still take off, while there is ground, and off its edge. */
const PAST = 0.5;
const OFF = 1.1;

/** Ways to take off from a spot: standing, or after a run-up over the ground there is, a little early or at the last moment. */
function* takeOffs(world: PlayWorld, body: Body, m: Moves, spot: Vec, dir: 1 | -1): Generator<undefined, TakeOff[]> {
  const out: TakeOff[] = [];
  const seen = new Set<string>();
  const add = (t: TakeOff) => {
    const key = `${Math.round(t.c.x * 8)},${Math.round(t.c.vx * 2)},${t.off}`;
    if (!seen.has(key)) out.push(t);
    seen.add(key);
  };
  for (const back of RUN_UPS) {
    for (const run of m.canRun ? [true, false] : [false]) {
      const start = back === 0 ? spot : standNear(world, body, { x: spot.x - dir * back, y: groundBelow(world, body, spot, -dir * back) ?? spot.y });
      if (!start || (back > 0 && Math.abs(start.x - spot.x) < back / 2)) continue;
      const c = characterAt(start.x, start.y, dir);
      c.grounded = true;
      if (back === 0) add({ c: { ...c }, start, before: [], dir, off: false });
      const input: Controls = { ...NO_CONTROLS, move: dir, run };
      const before: Controls[] = [];
      let early = back === 0;
      for (let i = 0; i < 3 / TICK; i++) {
        const gone = (c.x - spot.x) * dir;
        if (!early && gone >= -0.4) {
          early = true;
          add({ c: { ...c }, start, before: [...before], dir, off: false });
        }
        // The last moment: a jump still counts for a moment after the edge.
        const off = !c.grounded;
        if (gone >= -0.4 && (off ? c.coyote <= 2.5 * TICK || gone >= OFF : gone >= PAST)) {
          add({ c: { ...c }, start, before, dir, off });
          break;
        }
        if (off && gone < -0.4) break;
        if (stepCharacter(c, input, world, body, m) === 'dead') break;
        before.push(input);
      }
      mend(world);
      yield;
    }
  }
  return out;
}

/** How high the ground is some way to the side, along the ground from a spot. */
function groundBelow(world: PlayWorld, body: Body, spot: Vec, far: number): number | null {
  let { x, y } = spot;
  const n = Math.max(1, Math.ceil(Math.abs(far) / 0.5));
  for (let i = 0; i < n; i++) {
    const next = standNear(world, body, { x: x + far / n, y });
    if (!next) return null;
    [x, y] = [next.x, next.y];
  }
  return y;
}

/** Walking off needs an edge. */
const fitsPlan = (t: TakeOff, p: Plan) => p.hold > 0 || t.off;

// ------------------------------------------------------------ flights --

/** A flight lasts no longer than this, in seconds. */
const LONGEST = 6;
/** How far it may get out of the part of the level that is looked at. */
const BEYOND = 0.5;
/** How quickly it can slow down in the air. */
const AIR_BRAKE = 72;

const input: { -readonly [K in keyof Controls]: Controls[K] } = { ...NO_CONTROLS };

/**
 * One flight. Returns the character where it landed: at the goal, or
 * anywhere when there is none. Null if it died, or landed elsewhere.
 */
function fly(world: PlayWorld, body: Body, m: Moves, from: TakeOff, p: Plan, goal: Goal | null, see?: (c: Character, input: Controls) => void): Character | null {
  const c = { ...from.c };
  const { bounds: b } = world;
  const lifts = world.wet || world.hazards.gusts.length > 0 || world.travel.pads.length > 0 || world.solid.edges.some((e) => e.piece?.kind === 'bumper');
  const wetStart = c.wet;
  let way = p.first;
  let kicked = -FULL;
  let end: Character | null = null;
  for (let t = 0; t < LONGEST / TICK; t++) {
    steer(input, c, t, p, m, goal, way, kicked);
    if (input.jump && !c.jumpHeld && c.wallTime > 0 && t > 0) {
      kicked = t;
      way = -c.wallSide;
    }
    if (stepCharacter(c, input, world, body, m) === 'dead') break;
    see?.(c, input);
    if (goal && isThere(c, body, goal) && (t > 2 || !goal.stand)) {
      end = c;
      break;
    }
    if (c.x < b.x0 - BEYOND || c.x > b.x1 + BEYOND || c.y > b.y1 + BEYOND || c.y - body.height < b.y0 - BEYOND) break;
    if (c.wet && !wetStart) break;
    if (c.grounded && t > 2) {
      if (!goal) end = c;
      if (!goal?.stand || !p.walls || Math.abs(c.x - goal.x) > WALKS || Math.abs(c.y - goal.y) > LANDS_WITHIN) break;
    }
    // Too low to get there any more.
    if (goal && !lifts && !p.walls && c.vy > 0 && c.y > goal.y + LANDS_WITHIN + (goal.stand ? 0 : body.height) && t > Math.min(p.second, FULL) * (p.second === NEVER ? 0 : 1) && t > (p.dash === NEVER ? 0 : p.dash)) break;
  }
  mend(world);
  return end;
}

/** What to hold at one tick of a flight. */
function steer(out: typeof input, c: Character, t: number, p: Plan, m: Moves, goal: Goal | null, way: number, kicked: number): void {
  out.run = m.canRun;
  out.jump = t < p.hold && p.hold > 0;
  out.dash = t === p.dash;
  out.grab = out.up = false;
  if (t >= p.second) out.jump = true;
  const toGoal = () => {
    if (!goal) return p.then;
    const far = goal.x - c.x;
    if (Math.abs(far) < 0.12) return 0;
    // Lets go, or steers back, in time to come down on it.
    const slows = far * c.vx > 0 && (c.vx * c.vx) / AIR_BRAKE > Math.abs(far);
    return slows ? -Math.sign(far) : Math.sign(far);
  };
  if (p.walls && goal && c.grounded && t > 2) {
    out.move = toGoal();
    out.jump = false;
    return;
  }
  if (p.walls === 'kick') {
    const high = goal !== null && c.y < goal.y - 0.3;
    out.move = high || (goal === null && t >= p.wait) ? toGoal() : way;
    // Off a wall once it no longer rises much, with the button let go before.
    if (c.wallTime > 0 && !c.grounded && t > 4) out.jump = c.vy > -2 && t - kicked > 6 && !c.jumpHeld;
    else if (kicked > 0) out.jump = t - kicked < 200;
    if (c.vy > 0 && c.wallTime <= 0) out.jump = t >= p.second;
    return;
  }
  if (p.walls === 'climb') {
    out.move = c.hold !== 0 ? 0 : way;
    out.grab = out.up = true;
    return;
  }
  out.move = t < p.wait ? p.first : toGoal();
}

/** Looks for a way to a goal. */
function* search(world: PlayWorld, body: Body, m: Moves, spot: Vec, goal: Goal, only?: AbilityId): Generator<undefined, Extract<Verdict, { kind: 'yes' }> | null> {
  const across = goal.x - spot.x;
  const dirs: (1 | -1)[] = Math.abs(across) < 1 ? [1, -1] : [across > 0 ? 1 : -1];
  for (const dir of dirs) {
    const offs = yield* takeOffs(world, body, m, spot, dir);
    // From the longest run-up first: it gets the furthest.
    offs.reverse();
    for (const plan of plansFor(world, m, dir, only)) {
      for (const off of offs) {
        if (!fitsPlan(off, plan)) continue;
        if (fly(world, body, m, off, plan, goal)) {
          const controls = [...off.before];
          fly(world, body, m, off, plan, goal, (_, held) => controls.push({ ...held }));
          return { kind: 'yes', start: off.start, controls };
        }
        yield;
      }
    }
  }
  return null;
}

/** Puts back what a try broke or opened. */
function mend(world: PlayWorld): void {
  for (const piece of world.changed) [piece.gone, piece.left, piece.age] = [false, null, 0];
  world.changed.clear();
  for (const d of world.travel.open) d.open = false;
  world.travel.open.clear();
}

/** How far the character could get from a spot, about, across and up: the part of a level that is looked at. */
export function furthest(m: Moves): { across: number; up: number } {
  const second = m.canDoubleJump ? m.doubleJumpHeight : 0;
  const across = m.jumpDistance * (m.canDoubleJump ? 2.2 : 1.4) + (m.canDash ? m.dashLength : 0) + (m.canGlide ? (m.jumpHeight + second) * (m.runSpeed / m.glideSpeed) : 0);
  return { across: Math.min(60, across + 8), up: Math.min(60, m.jumpHeight + second + 8) };
}

import { canStand, deepest, fits, footing, holdAt, WALL, type Body } from './body';
import type { Character, Controls } from './character';
import type { PlayWorld } from './playWorld';
import type { Moves } from './profile';

/**
 * Climbing: the character holds on to climbable ground, moves up and down
 * along it, and pulls itself up where the ground ends in a ledge. While it
 * holds on nothing else moves it. Measured in tiles and seconds.
 */

/** Pressed this far towards the surface at each step, to follow one that leans away. */
const PRESS = 0.03;
/** Longest move at once, as a share of the body's radius. */
const STRIDE = 0.35;
const SKIN = 0.004;
/** It pulls itself up at least this fast. */
const PULL = 5;
/** How far up its hands reach, as a share of its height. */
const REACH = 0.8;

/** Starts holding on if there is something to hold: on the side it goes or looks to first. Returns whether it holds. */
export function grab(c: Character, world: PlayWorld, body: Body, move: number): boolean {
  if (!world.climbs) return false;
  const first = move !== 0 ? (move > 0 ? 1 : -1) : c.facing;
  for (const side of [first, first === 1 ? -1 : 1] as const) {
    if (!holdAt(world, body, c.x, c.y, side)) continue;
    c.hold = c.facing = side;
    c.grounded = c.rising = c.floating = false;
    c.vx = c.vy = 0;
    // A press just before was to reach it, not to kick off again.
    c.buffer = 0;
    return true;
  }
  return false;
}

/** One tick of holding on. */
export function climb(c: Character, input: Controls, world: PlayWorld, body: Body, p: Moves, dt: number): void {
  c.vx = c.vy = 0;
  c.peak = c.y;
  if (c.ledge) return pullUp(c, world, body, p, dt);
  const way = (input.up ? 1 : 0) - (input.down ? 1 : 0);
  const from = c.y;
  if (way !== 0) {
    const far = p.climbSpeed * dt;
    const n = Math.max(1, Math.ceil(far / (body.radius * STRIDE)));
    for (let i = 0; i < n && c.hold !== 0; i++) {
      if (step(c, way * (far / n), world, body)) continue;
      if (way > 0) c.ledge = findLedge(c, world, body);
      break;
    }
    c.stride += Math.abs(c.y - from);
    c.vy = (c.y - from) / dt;
    // Height that was climbed is its own: it may jump off the wall from there.
    if (c.kickSide === c.hold && c.y < from) c.kickY += c.y - from;
  }
  if (c.hold === 0 || way > 0) return;
  const ground = footing(world, body, c.x, c.y - SKIN, SKIN * 4, !input.down);
  if (ground && canStand(ground.ny)) stand(c, ground.nx, ground.ny, c.y + ground.drop - SKIN);
}

/** Moves along the surface, up by `far`. Returns false, and stays, where there is no more to hold on to. */
function step(c: Character, far: number, world: PlayWorld, body: Body): boolean {
  const side = c.hold as 1 | -1;
  const at = holdAt(world, body, c.x, c.y, side);
  if (!at) return false;
  const [x0, y0] = [c.x, c.y];
  // Along the surface, whichever way it leans.
  c.x += -at.ny * side * far - at.nx * PRESS;
  c.y += -Math.abs(at.nx) * far - at.ny * PRESS;
  for (let i = 0; i < 10; i++) {
    const hit = deepest(world, body, c.x, c.y, 1e-4);
    if (!hit) break;
    c.x += hit.nx * hit.depth;
    c.y += hit.ny * hit.depth;
    // The top of a rounded rock: from here on it can stand.
    if (far > 0 && at.ny < -WALL && canStand(hit.ny) && deepest(world, body, c.x, c.y, SKIN) === null) {
      stand(c, hit.nx, hit.ny, c.y);
      return true;
    }
  }
  if (deepest(world, body, c.x, c.y, SKIN) === null && holdAt(world, body, c.x, c.y, side)) return true;
  [c.x, c.y] = [x0, y0];
  return false;
}

function stand(c: Character, nx: number, ny: number, y: number): void {
  c.y = y;
  [c.nx, c.ny] = [nx, ny];
  c.vx = c.vy = 0;
  c.grounded = true;
  c.hold = 0;
  c.ledge = null;
}

/** Somewhere to stand just beyond the end of the surface, no higher than its hands, that it can get to. */
function findLedge(c: Character, world: PlayWorld, body: Body): { x: number; y: number } | null {
  let first: { x: number; y: number } | null = null;
  const side = c.hold;
  for (let d = 0.1; d <= body.radius * 2 + 0.6; d += 0.1) {
    const x = c.x + side * d;
    const ground = footing(world, body, x, c.y - body.height, body.height, false);
    if (!ground || !canStand(ground.ny)) continue;
    const at = { x, y: c.y - body.height + ground.drop - 0.002 };
    if (at.y > c.y || at.y < c.y - body.height * REACH || !fits(world, body, at.x, at.y) || !reaches(c, at, world, body)) continue;
    first ??= at;
    // Not right on the edge, if there is more room.
    if (Math.abs(at.x - first.x) >= body.radius * 0.8) return at;
  }
  return first;
}

function reaches(c: Character, at: { x: number; y: number }, world: PlayWorld, body: Body): boolean {
  const go = { x: c.x, y: c.y };
  for (let i = 0; i < 400; i++) {
    const done = pull(go, at, 0.05, world, body);
    if (done !== null) return done;
  }
  return false;
}

/** A bit of the way: up first, round anything that sticks out, and then across. Returns true once there, and false if something is in the way. */
function pull(go: { x: number; y: number }, to: { x: number; y: number }, far: number, world: PlayWorld, body: Body): boolean | null {
  if (go.y > to.y) {
    go.y = Math.max(to.y, go.y - far);
    for (let i = 0; i < 6; i++) {
      const hit = deepest(world, body, go.x, go.y, 1e-4);
      if (!hit) break;
      if (hit.ny > 0.5) return false;
      go.x += Math.sign(hit.nx) * (hit.depth / Math.max(0.2, Math.abs(hit.nx)));
    }
  } else go.x = go.x < to.x ? Math.min(to.x, go.x + far) : Math.max(to.x, go.x - far);
  if (deepest(world, body, go.x, go.y, SKIN) !== null) return false;
  return go.x === to.x && go.y === to.y ? true : null;
}

function pullUp(c: Character, world: PlayWorld, body: Body, p: Moves, dt: number): void {
  const to = c.ledge!;
  const [x, y] = [c.x, c.y];
  const done = pull(c, to, Math.max(PULL, p.climbSpeed) * dt, world, body);
  c.stride += Math.hypot(c.x - x, c.y - y);
  if (done === false) {
    [c.x, c.y] = [x, y];
    c.ledge = null;
  } else if (done) {
    const ground = footing(world, body, c.x, c.y, 0.05, false);
    if (ground && canStand(ground.ny)) stand(c, ground.nx, ground.ny, c.y);
    else c.hold = 0;
    c.ledge = null;
  }
}

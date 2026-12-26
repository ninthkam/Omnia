import { canStand, catching, deepest, type Body } from './body';
import { bounce, charges, DASH_SPEED, DASH_WAIT, TICK, type Character, type Controls } from './character';
import type { Vec } from '../model/types';
import type { PlayWorld } from './playWorld';
import { smash } from './pieces';
import type { Moves } from './profile';

/**
 * Swimming: in any direction under water, floating when nothing is held, and
 * resting at the surface with the head out, carried by currents, and dashing.
 * Measured in tiles and seconds.
 */

/** It swims once this share of its height is under water, and until less than the other is. Between them, a shallow pool never flickers. */
const DEEP = 0.55;
const SHALLOW = 0.45;
/** Where its mouth is, and how much of it is under while it floats at the surface. */
const HEAD = 0.85;
const FLOAT = 0.72;
/** How quickly it settles there, and how near counts as being there. */
const SETTLE = 8;
const NEAR = 0.35;
/** How quickly it reaches the speed it swims at, and loses any more than that. */
const STROKE = 9;
const DRAG = 3.5;
/** Longest move at once, as a share of the body's radius. */
const STRIDE = 0.35;
const SKIN = 0.004;

export const inDeep = (c: Character, world: PlayWorld, body: Body): boolean => world.wet && world.isWater({ x: c.x, y: c.y - body.height * (c.wet ? SHALLOW : DEEP) });

export const headUnder = (c: Character, world: PlayWorld, body: Body): boolean => world.wet && world.isWater({ x: c.x, y: c.y - body.height * HEAD });

/** The current it is in, felt at its middle. */
export const currentOn = (c: Character, world: PlayWorld, body: Body): Vec => world.current({ x: c.x, y: c.y - body.height * SHALLOW });

/** The height of the surface over a point in water, up to `reach` above it. Null if it is further, or under a ceiling. */
function surfaceAbove(world: PlayWorld, x: number, y: number, reach: number): number | null {
  let wet = y;
  let dry = NaN;
  for (let up = 0.2; up < reach + 0.2; up += 0.2) {
    const at = y - Math.min(up, reach);
    if (!world.isWater({ x, y: at })) {
      dry = at;
      break;
    }
    wet = at;
  }
  if (Number.isNaN(dry)) return null;
  for (let i = 0; i < 10; i++) {
    const at: number = (wet + dry) / 2;
    if (world.isWater({ x, y: at })) wet = at;
    else dry = at;
  }
  for (const e of world.solid.near(x, dry - 0.02, x, y)) {
    if (e.ax === e.bx) continue;
    const at = e.ay + ((e.by - e.ay) * (x - e.ax)) / (e.bx - e.ax);
    if (at >= dry - 0.02 && at < y) return null;
  }
  return dry;
}

/** Where the feet are when it floats at the surface above it, if that is near. */
function floatAt(c: Character, world: PlayWorld, body: Body): number | null {
  const top = surfaceAbove(world, c.x, c.y - body.height * SHALLOW, body.height * 0.55 + 1);
  return top === null ? null : top + body.height * FLOAT;
}

/** Whether it is near enough to the surface to leap out. */
export function atSurface(c: Character, world: PlayWorld, body: Body): boolean {
  const at = floatAt(c, world, body);
  return at !== null && c.y - at < NEAR;
}

/** The way it is steered, no longer than 1. `strokes` is whether jump is held, which swims up. */
function steer(input: Controls, strokes: boolean): [number, number] {
  const mx = Math.max(-1, Math.min(1, input.move));
  let my = strokes ? -1 : input.tilt !== 0 ? -input.tilt : input.up ? -1 : input.down ? 1 : 0;
  if (strokes && input.down) my = 0;
  const long = Math.max(1, Math.hypot(mx, my));
  return [mx / long, my / long];
}

/** One tick of swimming, through water that itself moves with the current. */
export function swim(c: Character, input: Controls, strokes: boolean, world: PlayWorld, body: Body, p: Moves, current: Vec, dt: number): void {
  const [mx, my] = steer(input, strokes);
  const vx = mx * p.swimSpeed + current.x;
  let vy = (my !== 0 ? my * p.swimSpeed : -p.buoyancy) + current.y;
  // At the surface it comes to rest, instead of bobbing out of the water.
  const rest = floatAt(c, world, body);
  if (rest !== null) {
    // On a shore it is not pulled back down, so it can swim until it stands.
    const floor = c.y < rest ? deepest(world, body, c.x, c.y + 0.03, 1e-4) : null;
    vy = Math.max(vy, floor && canStand(floor.ny) ? 0 : (rest - c.y) * SETTLE);
  }

  const fast = Math.hypot(c.vx - current.x, c.vy - current.y) > Math.max(p.swimSpeed, Math.abs(p.buoyancy)) + 0.5;
  const keep = Math.exp(-(fast ? DRAG : STROKE) * dt);
  c.vx = vx + (c.vx - vx) * keep;
  c.vy = vy + (c.vy - vy) * keep;

  const speed = Math.hypot(c.vx, c.vy);
  const n = Math.max(1, Math.ceil((speed * dt) / (body.radius * STRIDE)));
  for (let i = 0; i < n; i++) move(c, input, world, body, p, dt / n);
  // It treads water when it is still.
  c.stride += (speed + 1.2) * dt * 0.6;
}

/** Starts a swim dash the way it is steered, to the nearest of eight directions, or straight ahead. */
export function startBurst(c: Character, input: Controls, strokes: boolean, p: Moves): void {
  const [mx, my] = steer(input, strokes);
  // From a wall it holds on to, it goes away from it.
  if (c.hold !== 0) c.facing = c.hold === 1 ? -1 : 1;
  const angle = Math.hypot(mx, my) > 0.1 ? Math.round(Math.atan2(my, mx) / (Math.PI / 4)) * (Math.PI / 4) : c.facing === 1 ? 0 : Math.PI;
  c.burstX = Math.cos(angle);
  c.burstY = Math.sin(angle);
  if (Math.abs(c.burstX) > 0.1) c.facing = c.burstX > 0 ? 1 : -1;
  c.burst = burstTicks(p);
  c.hold = 0;
  c.buffer = 0;
}

const burstTicks = (p: Moves) => Math.max(1, Math.round(p.swimDashLength / (DASH_SPEED * TICK)));

/** One tick of a swim dash. Currents do not change it. Something in the way ends it. */
export function burst(c: Character, input: Controls, world: PlayWorld, body: Body, p: Moves): void {
  const speed = p.swimDashLength / (burstTicks(p) * TICK);
  c.vx = c.burstX * speed;
  c.vy = c.burstY * speed;
  const n = Math.max(1, Math.ceil((speed * TICK) / (body.radius * STRIDE)));
  for (let i = 0; i < n && c.burst > 0; i++) move(c, input, world, body, p, TICK / n);
  const on = c.vx * c.burstX + c.vy * c.burstY;
  c.stride += Math.max(0, on) * TICK * 0.6;
  // A bumper throws it, and that is the end of it.
  if (c.burst === 0) return;
  if (--c.burst > 0 && on > speed * 0.3) return;
  c.burst = 0;
  c.dashWait = DASH_WAIT;
  // It swims on from there.
  const slow = Math.min(1, p.swimSpeed / Math.max(1e-6, Math.hypot(c.vx, c.vy)));
  c.vx *= slow;
  c.vy *= slow;
}

/** The speed it leaves the water at in a swim dash: straight up, its feet get as high above the surface as the profile says. */
export function leapSpeed(c: Character, world: PlayWorld, body: Body, p: Moves, gravity: number): number {
  const top = world.isWater({ x: c.x, y: c.y }) ? surfaceAbove(world, c.x, c.y, body.height) : null;
  return Math.sqrt(2 * gravity * (p.leapHeight + (top === null ? 0 : c.y - top)));
}

function move(c: Character, input: Controls, world: PlayWorld, body: Body, p: Moves, dt: number): void {
  const [x0, y0] = [c.x, c.y];
  c.x += c.vx * dt;
  c.y += c.vy * dt;
  // Thin platforms hold it from above here too.
  if (c.y > y0 && !input.down && input.tilt >= 0) {
    const ledge = catching(world, body, c.x, y0, c.y);
    if (ledge) [c.y, c.vy] = [ledge.y, 0];
  }
  for (let i = 0; i < 10; i++) {
    const hit = deepest(world, body, c.x, c.y, 1e-4);
    if (!hit) break;
    if (charges(c, hit)) {
      smash(world, hit.piece!);
      continue;
    }
    c.x += hit.nx * hit.depth;
    c.y += hit.ny * hit.depth;
    const into = c.vx * hit.nx + c.vy * hit.ny;
    if (into < 0 && hit.piece?.kind === 'bumper') bounce(c, hit.nx, hit.ny, p);
    else if (into < 0) {
      c.vx -= into * hit.nx;
      c.vy -= into * hit.ny;
    }
  }
  if (deepest(world, body, c.x, c.y, SKIN) !== null) {
    [c.x, c.y] = [x0, y0];
    c.vx = c.vy = 0;
  }
}

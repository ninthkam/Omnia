import { isDeadly, meets } from './hazards';
import type { Touched } from './pieces';
import type { Edge, Ledge, PlayWorld } from './playWorld';

/**
 * The character's body and what it touches. It is an upright pill: a round
 * foot and head, with straight sides between, so it glides over bumps and
 * rounded ledges. `x`, `y` is where the feet are. Measured in tiles.
 */

export interface Body {
  /** Half the body's width, which is also how round its ends are. */
  radius: number;
  height: number;
}

/** The figure is this wide for its height, as it is drawn. */
const WIDTH = 0.42;

export function bodyOf(height: number): Body {
  return { radius: (height * WIDTH) / 2, height };
}

/** The steepest ground that can be stood on, and how much of its normal points up. */
export const STAND_ANGLE = 50;
export const STAND = Math.cos(((STAND_ANGLE + 0.1) * Math.PI) / 180);

/** Whether ground whose normal is (`_`, `ny`) can be stood on. Up is negative. */
export const canStand = (ny: number) => ny <= -STAND;

/** Where the body meets something: how deep, and which way is out. */
export interface Contact {
  depth: number;
  nx: number;
  ny: number;
  /** The special ground it is, if it is any. */
  piece: Touched | null;
}

/** The deepest place where a body at (x, y) is in the ground by more than `slack`, or null. */
export function deepest(world: PlayWorld, body: Body, x: number, y: number, slack: number): Contact | null {
  const r = body.radius;
  let out: Contact | null = null;
  for (const e of world.solid.near(x - r, y - body.height, x + r, y)) {
    const c = touch(e, x, y - body.height + r, y - r, r);
    if (c && c.depth > slack && (!out || c.depth > out.depth)) out = { ...c };
  }
  return out;
}

const hit: Contact = { depth: 0, nx: 0, ny: 0, piece: null };

/**
 * Where an edge meets a pill whose middle line runs from (x, top) down to
 * (x, foot). Edges are only solid from the front. The result is used again by
 * the next call.
 */
function touch(e: Edge, x: number, top: number, foot: number, r: number): Contact | null {
  hit.piece = e.piece;
  const [dx, dy] = [e.bx - e.ax, e.by - e.ay];
  // The middle line crosses the edge: out by the shortest way along the edge's normal.
  if (dx !== 0) {
    const t = (x - e.ax) / dx;
    if (t >= 0 && t <= 1) {
      const y = e.ay + dy * t;
      if (y > top && y < foot) {
        const back = Math.min((top - e.ay) * e.ny, (foot - e.ay) * e.ny) + (x - e.ax) * e.nx;
        [hit.depth, hit.nx, hit.ny] = [r - back, e.nx, e.ny];
        return hit;
      }
    }
  }
  // Otherwise the nearest points are at an end of one or the other.
  let best = Infinity;
  let [px, py] = [0, 0];
  const see = (ox: number, oy: number) => {
    const d = ox * ox + oy * oy;
    if (d < best) [best, px, py] = [d, ox, oy];
  };
  const long = dx * dx + dy * dy;
  for (const cy of top === foot ? [top] : [top, foot]) {
    const t = Math.max(0, Math.min(1, ((x - e.ax) * dx + (cy - e.ay) * dy) / long));
    see(x - (e.ax + dx * t), cy - (e.ay + dy * t));
  }
  see(x - e.ax, Math.max(top, Math.min(foot, e.ay)) - e.ay);
  see(x - e.bx, Math.max(top, Math.min(foot, e.by)) - e.by);
  if (best >= r * r) return null;
  // Seen from behind: the front of the same ground is dealt with on its own.
  if (px * e.nx + py * e.ny < -1e-9) return null;
  const d = Math.sqrt(best);
  if (d < 1e-9) [hit.depth, hit.nx, hit.ny] = [r, e.nx, e.ny];
  else [hit.depth, hit.nx, hit.ny] = [r - d, px / d, py / d];
  return hit;
}

/** Ground under the feet: how far below, and its normal. */
export interface Footing {
  drop: number;
  nx: number;
  ny: number;
  ledge: boolean;
  piece: Touched | null;
}

/** How far to the side of a thin platform's end the feet still hold, as a share of the body's radius. */
const TOES = 0.6;

/** The first ground met by lowering the body from (x, y), up to `reach` down. Thin platforms count when `ledges` is set. */
export function footing(world: PlayWorld, body: Body, x: number, y: number, reach: number, ledges: boolean): Footing | null {
  const r = body.radius;
  const cy = y - r;
  let drop = Infinity;
  let [nx, ny] = [0, -1];
  let ledge = false;
  let piece: Touched | null = null;
  for (const e of world.solid.near(x - r, cy, x + r, y + reach)) {
    if (e.ny < 0) {
      // On to the edge itself: the round foot meets it where its normal points.
      const px = x - e.nx * r;
      const dx = e.bx - e.ax;
      const t = (px - e.ax) / dx;
      if (t >= 0 && t <= 1) {
        const d = e.ay + (e.by - e.ay) * t - (cy - e.ny * r);
        if (d < drop && d > -r) [drop, nx, ny, ledge, piece] = [d, e.nx, e.ny, false, e.piece];
      }
    }
    // On to one of its corners.
    for (const [vx, vy] of [[e.ax, e.ay], [e.bx, e.by]] as const) {
      const off = x - vx;
      if (Math.abs(off) >= r) continue;
      const up = Math.sqrt(r * r - off * off);
      const d = vy - up - cy;
      if (d < drop && d > -r) {
        const [cnx, cny] = [off / r, -up / r];
        if (cnx * e.nx + cny * e.ny >= 0) [drop, nx, ny, ledge, piece] = [d, cnx, cny, false, e.piece];
      }
    }
  }
  if (ledges) {
    for (const l of world.ledges) {
      if (hasGone(l)) continue;
      const d = l.y - y;
      if (d < drop && d > -0.03 && x > l.x0 - r * TOES && x < l.x1 + r * TOES) [drop, nx, ny, ledge, piece] = [d, 0, -1, true, l.piece];
    }
  }
  return drop <= reach ? { drop, nx, ny, ledge, piece } : null;
}

const hasGone = (l: Ledge) => l.piece !== null && l.piece.kind !== 'mover' && l.piece.gone;

/** The first thin platform that catches feet on their way down from one height to another. */
export function catching(world: PlayWorld, body: Body, x: number, from: number, to: number): Ledge | null {
  let first: Ledge | null = null;
  for (const l of world.ledges) {
    if (hasGone(l) || from > l.y + 1e-6 || to < l.y || x <= l.x0 - body.radius * TOES || x >= l.x1 + body.radius * TOES) continue;
    if (first === null || l.y < first.y) first = l;
  }
  return first;
}

/** Whether ground too steep to stand on holds a body from both sides, as at the bottom of a V, or between a slope and a wall. */
export function wedged(world: PlayWorld, body: Body, x: number, y: number): boolean {
  const r = body.radius;
  // How well each side holds it up: how far its normal points up for how far it points across.
  let [left, right] = [Infinity, Infinity];
  for (const e of world.solid.near(x - r, y - body.height, x + r, y)) {
    const c = touch(e, x, y - body.height + r, y - r, r);
    if (!c) continue;
    if (c.nx > 1e-6) left = Math.min(left, c.ny / c.nx);
    else if (c.nx < -1e-6) right = Math.min(right, c.ny / -c.nx);
  }
  return left + right < -0.02;
}

/** Walls are within this many degrees of upright, and count when this near (tiles). */
export const WALL = Math.sin((15.1 * Math.PI) / 180);
const WALL_REACH = 0.05;

/** Whether there is a wall right beside the body, on its left and on its right. */
export function walls(world: PlayWorld, body: Body, x: number, y: number): { left: boolean; right: boolean } {
  const r = body.radius + WALL_REACH;
  const out = { left: false, right: false };
  for (const e of world.solid.near(x - r, y - body.height, x + r, y)) {
    if (Math.abs(e.ny) > WALL) continue;
    const c = touch(e, x, y - body.height + body.radius, y - body.radius, r);
    // At the ends of the body, only what is level with it counts.
    if (!c || Math.abs(c.ny) > WALL) continue;
    if (c.nx > 0) out.left = true;
    else out.right = true;
  }
  return out;
}

/** Ground that can be held on to counts when this near. */
const HOLD_REACH = 0.06;

/**
 * Where the body can hold on to climbable ground on one side (1 is right):
 * the way out of the surface there, or null. Anything too steep to stand on
 * will do, up to a wall that leans over it a little. On an upright wall it
 * is the hands that hold, so it stops where the climbable part does.
 */
export function holdAt(world: PlayWorld, body: Body, x: number, y: number, side: 1 | -1): { nx: number; ny: number } | null {
  const { height: h, radius } = body;
  const r = radius + HOLD_REACH;
  let out: { nx: number; ny: number } | null = null;
  let near = 0;
  for (const e of world.solid.near(x - r, y - h, x + r, y)) {
    if (e.nx * side >= 0 || e.ny > WALL || canStand(e.ny)) continue;
    const c = touch(e, x, y - h + radius, y - radius, r);
    if (!c || c.nx * side >= 0 || c.depth <= near) continue;
    const { depth, nx, ny } = c;
    // The place on the edge that is held.
    const upright = Math.abs(e.ny) < 0.02;
    const [low, high] = [Math.max(e.ay, e.by), Math.min(e.ay, e.by)];
    const level = upright ? y - h * 0.65 : e.ny < 0 ? y - radius : y - h + radius;
    const py = Math.max(high, Math.min(low, level));
    if (upright && Math.abs(py - level) > h * 0.12) continue;
    const t = e.by === e.ay ? 0 : (py - e.ay) / (e.by - e.ay);
    if (!world.isClimbable({ x: e.ax + (e.bx - e.ax) * t - e.nx * 0.02, y: py - e.ny * 0.02 })) continue;
    near = depth;
    out = upright ? { nx: e.nx, ny: e.ny } : { nx, ny };
  }
  return out;
}

/** A near miss is not a hit: the body is this much smaller for kill floors (a share of its radius). */
const MERCY = 0.2;

/** The face of a crusher is solid, so the body never gets into it: being this near is enough. */
const AT_FACE = 0.03;

/** Whether the body touches a kill floor, a rolling object, a drone, a mine, a rocket or the face of a crusher. */
export function touchesDeadly(world: PlayWorld, body: Body, x: number, y: number): boolean {
  const give = body.radius * MERCY;
  const r = body.radius - give;
  for (const ball of world.travel.nearRollers) if ((ball.on || ball.kind === 'roller') && meets(ball, body, x, y, r)) return true;
  for (const mine of world.hazards.near) if (isDeadly(mine) && meets(mine, body, x, y, r)) return true;
  for (const ball of world.hunters.near) if (meets(ball, body, x, y, r)) return true;
  for (const face of world.hunters.faces) if (touch(face, x, y - body.height + body.radius, y - body.radius, body.radius + AT_FACE)) return true;
  if (world.deadly.edges.length === 0) return false;
  for (const e of world.deadly.near(x - r, y - body.height + give, x + r, y - give)) if (touch(e, x, y - body.height + body.radius, y - body.radius, r)) return true;
  return false;
}

/** Whether the body fits at a place: in the open, and clear of the ground and of kill floors. */
export function fits(world: PlayWorld, body: Body, x: number, y: number): boolean {
  const { bounds: b } = world;
  if (x < b.x0 || x > b.x1 || y < b.y0 || y > b.y1 + 1e-6) return false;
  return world.isOpen({ x, y: y - body.height / 2 }) && deepest(world, body, x, y, 1e-3) === null && !touchesDeadly(world, body, x, y);
}

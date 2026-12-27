import type { Vec } from '../model/types';
import { touchesBox, type Edge, type PlayWorld } from './playWorld';
import type { Mover } from './travel';

/**
 * What is in the way of a look, a rocket, a drone or a crusher: ground, kill
 * floors, shut trap doors, and blocks that move. Thin platforms and water are
 * not. Doors always are, even open ones, so nothing follows the character out of
 * the room. Edges only count from the front, so something set into the ground can
 * see and get out of it. Measured in tiles.
 */

/** Rays are looked up in stretches this long, so a slanting one does not search everything round it. */
const STRETCH = 3;

/** Goes through the edges in a box. `cover` are the moving blocks that count. */
function eachEdge(world: PlayWorld, cover: readonly Mover[], x0: number, y0: number, x1: number, y1: number, fn: (e: Edge) => void): void {
  for (const e of world.solid.near(x0, y0, x1, y1, cover)) fn(e);
  for (const d of world.doorways) if (d.gate.gone) for (const e of d.edges) if (touchesBox(e, x0, y0, x1, y1)) fn(e);
  if (world.deadly.edges.length > 0) for (const e of world.deadly.near(x0, y0, x1, y1)) fn(e);
}

/** How far along the way from `a` to `b` something is hit, from 0 to 1, or null if nothing is. */
export function hitOnWay(world: PlayWorld, cover: readonly Mover[], a: Vec, b: Vec): number | null {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const n = Math.max(1, Math.ceil(Math.hypot(dx, dy) / STRETCH));
  let first = Infinity;
  const meet = (e: Edge) => {
    if (dx * e.nx + dy * e.ny >= -1e-12) return;
    const [ex, ey] = [e.bx - e.ax, e.by - e.ay];
    const cross = dx * ey - dy * ex;
    if (Math.abs(cross) < 1e-12) return;
    const [px, py] = [e.ax - a.x, e.ay - a.y];
    const t = (px * ey - py * ex) / cross;
    const u = (px * dy - py * dx) / cross;
    if (t >= 0 && t <= 1 && t < first && u >= -1e-9 && u <= 1 + 1e-9) first = t;
  };
  for (let i = 0; i < n; i++) {
    const [px, py, qx, qy] = [a.x + (dx * i) / n, a.y + (dy * i) / n, a.x + (dx * (i + 1)) / n, a.y + (dy * (i + 1)) / n];
    eachEdge(world, cover, Math.min(px, qx), Math.min(py, qy), Math.max(px, qx), Math.max(py, qy), meet);
    if (first <= (i + 1) / n) return first;
  }
  return null;
}

/** Whether something round fits all along the way. */
export function clearFor(world: PlayWorld, cover: readonly Mover[], a: Vec, b: Vec, radius: number): boolean {
  const long = Math.hypot(b.x - a.x, b.y - a.y);
  if (long < 1e-9) return true;
  const [ox, oy] = [(-(b.y - a.y) / long) * radius, ((b.x - a.x) / long) * radius];
  return [0, 1, -1].every((k) => hitOnWay(world, cover, { x: a.x + ox * k, y: a.y + oy * k }, { x: b.x + ox * k, y: b.y + oy * k }) === null);
}

/** Moves something round out of whatever it is in, so it slides along it. */
export function slideOut(world: PlayWorld, cover: readonly Mover[], at: Vec, radius: number): void {
  for (let i = 0; i < 6; i++) {
    let [depth, nx, ny] = [1e-6, 0, 0];
    eachEdge(world, cover, at.x - radius, at.y - radius, at.x + radius, at.y + radius, (e) => {
      if ((at.x - e.ax) * e.nx + (at.y - e.ay) * e.ny < -1e-9) return;
      const [ex, ey] = [e.bx - e.ax, e.by - e.ay];
      const t = Math.max(0, Math.min(1, ((at.x - e.ax) * ex + (at.y - e.ay) * ey) / (ex * ex + ey * ey)));
      const [ox, oy] = [at.x - (e.ax + ex * t), at.y - (e.ay + ey * t)];
      const d = Math.hypot(ox, oy);
      if (radius - d <= depth) return;
      depth = radius - d;
      [nx, ny] = d > 1e-9 ? [ox / d, oy / d] : [e.nx, e.ny];
    });
    if (nx === 0 && ny === 0) return;
    at.x += nx * depth;
    at.y += ny * depth;
  }
}

/** Ground at the very edge of a block does not stop it: it may slide along a floor. */
const EDGE = 0.02;
/** Ground may be this far inside its face already. */
const INSIDE = 0.05;

/** How far a block can go one way, up to `far`, before it meets something. */
export function roomAhead(world: PlayWorld, cover: readonly Mover[], m: Mover, way: Vec, far: number): number {
  const flat = way.x !== 0;
  const sign = flat ? way.x : way.y;
  const [halfLong, halfWide] = flat ? [m.width / 2, m.height / 2] : [m.height / 2, m.width / 2];
  const [mid, side] = flat ? [m.x, m.y] : [m.y, m.x];
  const face = mid + sign * halfLong;
  const [low, high] = [side - halfWide + EDGE, side + halfWide - EDGE];
  const [from, to] = [Math.min(face - sign * INSIDE, face + sign * far), Math.max(face - sign * INSIDE, face + sign * far)];
  let room = far;
  const meet = (e: Edge) => {
    if ((flat ? e.nx : e.ny) * sign >= -1e-6) return;
    // The part of the edge that is in front of the block.
    const [a, b] = flat ? [e.ay, e.by] : [e.ax, e.bx];
    const [p, q] = flat ? [e.ax, e.bx] : [e.ay, e.by];
    if (Math.max(a, b) <= low || Math.min(a, b) >= high) return;
    const along = (at: number) => (a === b ? p : p + ((q - p) * (Math.max(low, Math.min(high, at)) - a)) / (b - a));
    const near = Math.min((along(a) - face) * sign, (along(b) - face) * sign);
    if (near >= -INSIDE) room = Math.min(room, Math.max(0, near));
  };
  if (flat) eachEdge(world, cover, from, low, to, high, meet);
  else eachEdge(world, cover, low, from, high, to, meet);
  return room;
}

import type { Vec } from '../model/types';
import { canStand, fits, footing, type Body } from './body';
import type { PlayWorld } from './playWorld';

/** Finding somewhere the character can be. Measured in tiles. */

/** The nearest place to `at` (for the feet) where the body fits, or null if there is none. */
export function nearestFit(world: PlayWorld, body: Body, at: Vec): Vec | null {
  if (fits(world, body, at.x, at.y)) return { ...at };
  const { bounds: b } = world;
  const furthest = Math.hypot(Math.max(at.x - b.x0, b.x1 - at.x), Math.max(at.y - b.y0, b.y1 - at.y)) + body.height;
  // Rings of points round the spot, further apart as they grow.
  for (let d = 0.1; d <= furthest; d += Math.max(0.1, Math.min(0.5, d * 0.1))) {
    const n = Math.min(96, Math.max(8, Math.ceil((d * 2 * Math.PI) / 0.4)));
    for (let i = 0; i < n; i++) {
      // Straight up first: a spot in the ground most often means on it.
      const turn = (Math.ceil(i / 2) * (i % 2 ? 1 : -1) * 2 * Math.PI) / n;
      const [x, y] = [at.x + Math.sin(turn) * d, at.y - Math.cos(turn) * d];
      if (fits(world, body, x, y)) return { x, y };
    }
  }
  return null;
}

/** As `nearestFit`, then down to the ground, if there is ground to stand on below that is safe. */
export function standingFit(world: PlayWorld, body: Body, at: Vec, reach = Infinity): Vec | null {
  const spot = nearestFit(world, body, at);
  if (!spot) return null;
  const { bounds: b } = world;
  const ground = footing(world, body, spot.x, spot.y, Math.min(reach, b.y1 - b.y0 + 1), true);
  if (!ground || !canStand(ground.ny)) return spot;
  const down = { x: spot.x, y: spot.y + Math.max(0, ground.drop) };
  return fits(world, body, down.x, down.y) ? down : spot;
}

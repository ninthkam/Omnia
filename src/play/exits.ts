import type { Opening } from '../geometry/openings';
import type { Side, Vec } from '../model/types';
import type { Body } from './body';

/** The doors in the walls of a level being played, for telling when the character reaches one. Measured in tiles. */
export interface Exit {
  readonly id: string;
  readonly side: Side;
  /** Where the wall is, and the stretch of it that is open. */
  readonly line: number;
  readonly from: number;
  readonly to: number;
}

/** `tile` is the size of a tile in map units, and `origin` where the level is measured from. */
export function exitsOf(openings: readonly Opening[], tile: number, origin: Vec): Exit[] {
  return openings
    .filter((o) => o.onWall)
    .map(({ door, side, seg }) => {
      const flat = side === 'n' || side === 's';
      const [across, along] = flat ? [origin.y, origin.x] : [origin.x, origin.y];
      return { id: door.id, side, line: (seg.line - across) / tile, from: (seg.from - along) / tile, to: (seg.to - along) / tile };
    });
}

/** How near to the wall counts as being at the door. */
const NEAR = 0.3;

/** The door the character has reached, if any. */
export function exitAt(exits: readonly Exit[], at: Vec, body: Body): Exit | null {
  const [x0, x1, y0, y1] = [at.x - body.radius, at.x + body.radius, at.y - body.height, at.y];
  return (
    exits.find((e) => {
      const away = { e: e.line - x1, w: x0 - e.line, s: e.line - y1, n: y0 - e.line }[e.side];
      // Over a gap in the floor its middle counts, or running past would name it.
      const beside = e.side === 'e' || e.side === 'w' ? y1 > e.from && y0 < e.to : at.x > e.from && at.x < e.to;
      return beside && Math.abs(away) < NEAR;
    }) ?? null
  );
}

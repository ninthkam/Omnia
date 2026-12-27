import type { Opening } from '../geometry/openings';
import type { DoorType, Side, Vec } from '../model/types';
import type { Body } from './body';

/** The doors in the walls of a level being played, for telling when the character reaches one. Measured in tiles. */
export interface Exit {
  readonly id: string;
  readonly side: Side;
  /** Where the wall is, and the stretch of it that is open. */
  readonly line: number;
  readonly from: number;
  readonly to: number;
  readonly type: DoorType;
  /** A one-way door that only lets in here. */
  readonly inOnly: boolean;
  /** The room it leads to, or null when nothing is there. */
  readonly leads: string | null;
  /** The key or ability it asks for. */
  readonly needs: string | null;
}

/** `tile` is the size of a tile in map units, and `origin` where the level is measured from. */
export function exitsOf(openings: readonly Opening[], tile: number, origin: Vec): Exit[] {
  return openings
    .filter((o) => o.onWall)
    .map(({ door, side, seg, direction, toRoomId }) => {
      const [across, along] = isFlat(side) ? [origin.y, origin.x] : [origin.x, origin.y];
      return {
        id: door.id, side, line: (seg.line - across) / tile, from: (seg.from - along) / tile, to: (seg.to - along) / tile,
        type: door.type, inOnly: door.type === 'oneWay' && direction === 'in', leads: toRoomId, needs: door.requirementId ?? null,
      };
    });
}

/** Whether a door is in a floor or a ceiling. */
export const isFlat = (side: Side): boolean => side === 'n' || side === 's';

/** Which way is out, along the axis that goes through the door. */
export const outward = (side: Side): 1 | -1 => (side === 'e' || side === 's' ? 1 : -1);

/** How near to the wall counts as being at the door. */
const NEAR = 0.3;

/** The door the character has reached, if any. */
export function exitAt(exits: readonly Exit[], at: Vec, body: Body): Exit | null {
  const [x0, x1, y0, y1] = [at.x - body.radius, at.x + body.radius, at.y - body.height, at.y];
  return (
    exits.find((e) => {
      const away = { e: e.line - x1, w: x0 - e.line, s: e.line - y1, n: y0 - e.line }[e.side];
      // Over a gap in the floor its middle counts, or running past would name it.
      const beside = isFlat(e.side) ? at.x > e.from && at.x < e.to : y1 > e.from && y0 < e.to;
      return beside && Math.abs(away) < NEAR;
    }) ?? null
  );
}

/** Whether the middle of the body has gone through a door. */
export function isThrough(e: Exit, at: Vec, body: Body): boolean {
  const middle = at.y - body.height / 2;
  const [across, along] = isFlat(e.side) ? [middle, at.x] : [at.x, middle];
  return (across - e.line) * outward(e.side) >= 0 && along > e.from && along < e.to;
}

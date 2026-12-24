import { newId } from '../model/ids';
import type { Part, ShapeElement, Vec } from '../model/types';
import { trimGround } from './cutShapes';
import { coveredBy, roomRects } from './levelTerrain';
import { combineRects } from './rectRegion';
import { shapesFromStroke } from './tidy';

/**
 * The ground a hand-drawn outline makes in a room, trimmed to it. `stroke`
 * is measured from the level's origin and `px` is a screen pixel in map
 * units. Says why when there is nothing to add.
 */
export function groundFromStroke(parts: readonly Part[], origin: Vec, stroke: readonly Vec[], px: number): ShapeElement[] | 'small' | 'outside' {
  const drawn = shapesFromStroke(stroke, px).map((points): ShapeElement => ({ id: newId(), type: 'shape', points }));
  if (drawn.length === 0) return 'small';
  const room = combineRects(roomRects(parts, origin));
  // Ground that could not be trimmed is kept whole; what is outside is then flagged like any other piece.
  const inside = drawn.flatMap((e) => (coveredBy(e, room) ? [e] : (trimGround(e, room) ?? [e])));
  return inside.length ? inside : 'outside';
}

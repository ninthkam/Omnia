import { shapeRings } from '../geometry/curves';
import { rectAreas } from '../geometry/cutShapes';
import { subtractAreas, type Area } from '../geometry/polygonOps';
import { rectsIntersect } from '../geometry/rect';
import { groundKind, SURFACE_ORDER } from '../model/surfaces';
import { elementBounds, isBlock, withRings } from '../model/terrain';
import type { BlockElement, Rect, ShapeElement } from '../model/types';

/** While playing, what is left of ground when pieces drawn over it have gone. */

type Ground = BlockElement | ShapeElement;

const cache = new WeakMap<Ground, { over: readonly Ground[]; left: readonly Ground[] }>();
const boxes = new WeakMap<Ground, Rect>();

/** A piece of ground less those of `gone` that were in front of it. It is only cut again when more of them go. */
export function lessHoles(e: Ground, gone: readonly Ground[]): readonly Ground[] {
  const rank = SURFACE_ORDER.indexOf(groundKind(e));
  const over = gone.filter((g) => SURFACE_ORDER.indexOf(groundKind(g)) > rank && overlap(boxOf(g), boxOf(e)));
  if (over.length === 0) return [e];
  const was = cache.get(e);
  if (was && was.over.length === over.length && was.over.every((g, i) => g === over[i])) return was.left;
  const areas = subtractAreas(areasOf(e), over.flatMap(areasOf));
  const { rects: _, ...rest } = e as BlockElement;
  const left = areas ? areas.map((rings) => withRings({ ...rest, type: 'shape' }, rings) as ShapeElement) : [e];
  cache.set(e, { over, left });
  return left;
}

const areasOf = (e: Ground): Area[] => (isBlock(e) ? rectAreas(e.rects) : [shapeRings(e)]);

function boxOf(e: Ground): Rect {
  let box = boxes.get(e);
  if (!box) boxes.set(e, (box = elementBounds(e)!));
  return box;
}

/** Touching is not enough. */
const overlap = (a: Rect, b: Rect) => rectsIntersect(a, b) && Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 1e-3 && Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 1e-3;

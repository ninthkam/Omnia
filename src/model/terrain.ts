import { edgeCurves, shapeRings } from '../geometry/curves';
import { isProperArea, polygonCentre } from '../geometry/polygon';
import { bodyBox, isMoving, movingBounds, translateMoving } from './moving';
import { isMarkup, markupBounds, markupStart, translateMarkup } from './markup';
import { isTrigger, isWire } from './logic';
import { isMine, isSeer, isStillObstacle, isWind, middleBox } from './obstacles';
import { isTrace } from './photos';
import { isZone } from './zones';
import type { BlockElement, FigureElement, ItemElement, LevelElement, PlatformElement, Rect, ShapeElement, ShapePoint, TerrainElement, Vec } from './types';

/**
 * Plain helpers over what is in a level (no drawing).
 * Positions are measured from the level's origin. An element that is not
 * well formed is treated like an unknown type: kept, but never touched.
 */

const nums = (e: object, ...keys: string[]) => keys.every((k) => Number.isFinite((e as Record<string, unknown>)[k]));

/** As `nums`, for the checks made of every piece many times a frame: these leave nothing for the browser to clean up. */
const isSpot = (p: Vec | null | undefined): boolean => !!p && Number.isFinite(p.x) && Number.isFinite(p.y);
const isBox = (r: Rect | null | undefined): boolean => !!r && isSpot(r) && Number.isFinite(r.width) && Number.isFinite(r.height);

export function isBlock(e: LevelElement): e is BlockElement {
  const { rects } = e as BlockElement;
  return e.type === 'block' && Array.isArray(rects) && rects.length > 0 && rects.every(isBox);
}

export function isShape(e: LevelElement): e is ShapeElement {
  const { points, holes } = e as ShapeElement;
  return e.type === 'shape' && isRing(points) && (holes === undefined || (Array.isArray(holes) && holes.every(isRing)));
}

function isRing(points: unknown): boolean {
  return Array.isArray(points) && points.length >= 3 && points.every(isSpot);
}

export function isPlatform(e: LevelElement): e is PlatformElement {
  return e.type === 'platform' && nums(e, 'x', 'y', 'width');
}

export function isTerrain(e: LevelElement): e is TerrainElement {
  return isBlock(e) || isShape(e) || isPlatform(e);
}

export function isItem(e: LevelElement): e is ItemElement {
  return e.type === 'item' && nums(e, 'x', 'y', 'size') && typeof (e as ItemElement).kind === 'string';
}

export function isFigure(e: LevelElement): e is FigureElement {
  return e.type === 'figure' && nums(e, 'x', 'y');
}

/** Whether this build can show and edit an element. */
export function isKnown(e: LevelElement): boolean {
  return isTerrain(e) || isItem(e) || isFigure(e) || isMoving(e) || isMarkup(e) || isTrigger(e) || isWire(e) || isZone(e) || isTrace(e) || isStillObstacle(e);
}

/** The player figure is this wide, as a share of its height. */
const FIGURE_WIDTH = 0.42;

/**
 * Box round an element, or null if this build does not know it. A platform
 * has no height of its own, a moving thing's box takes in everywhere it goes,
 * and a figure is as tall as the world's player (`player`, in map units). The
 * size of a callout's text is a guess here; the level's index measures it. A
 * wire has no box of its own, since it goes from one thing to another.
 */
export function elementBounds(e: LevelElement, player = 0): Rect | null {
  if (isBlock(e)) {
    if (e.rects.length === 1) return { x: e.rects[0]!.x, y: e.rects[0]!.y, width: e.rects[0]!.width, height: e.rects[0]!.height };
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const r of e.rects) {
      x0 = Math.min(x0, r.x);
      y0 = Math.min(y0, r.y);
      x1 = Math.max(x1, r.x + r.width);
      y1 = Math.max(y1, r.y + r.height);
    }
    return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
  }
  if (isShape(e)) {
    // Curves can reach further than the points they go through.
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const p of shapeRings(e)[0]!) {
      if (p.x < x0) x0 = p.x;
      if (p.y < y0) y0 = p.y;
      if (p.x > x1) x1 = p.x;
      if (p.y > y1) y1 = p.y;
    }
    return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
  }
  if (isPlatform(e)) return { x: e.x, y: e.y, width: e.width, height: 0 };
  if (isMoving(e)) return movingBounds(e);
  if (isMarkup(e)) return markupBounds(e);
  if (isMine(e) || isSeer(e)) return middleBox(e);
  if (isTrigger(e) || isZone(e) || isTrace(e) || isWind(e)) return { x: e.x, y: e.y, width: e.width, height: e.height };
  if (isItem(e)) return { x: e.x - e.size / 2, y: e.y - e.size / 2, width: e.size, height: e.size };
  if (isFigure(e)) return { x: e.x - (player * FIGURE_WIDTH) / 2, y: e.y - player, width: player * FIGURE_WIDTH, height: player };
  return null;
}

export function translateElement<T extends LevelElement>(e: T, dx: number, dy: number): T {
  if (dx === 0 && dy === 0) return e;
  if (isBlock(e)) return { ...e, rects: e.rects.map((r) => ({ ...r, x: r.x + dx, y: r.y + dy })) };
  if (isShape(e)) return mapPoints(e, (p) => ({ ...p, x: p.x + dx, y: p.y + dy }));
  if (isMoving(e)) return translateMoving(e, dx, dy);
  if (isMarkup(e)) return translateMarkup(e, dx, dy);
  // Everything else, known or not, is placed by its x and y.
  const at = e as T & Partial<Vec>;
  return typeof at.x === 'number' && typeof at.y === 'number' ? { ...e, x: at.x + dx, y: at.y + dy } : e;
}

/** What the resize handles can do: blocks that are one box, and the ends of platforms. Shapes are changed by their points. */
export function isResizable(e: LevelElement): e is BlockElement | PlatformElement {
  return (isBlock(e) && e.rects.length === 1) || isPlatform(e);
}

export function resizeElement(e: BlockElement | PlatformElement, r: Rect): TerrainElement {
  if (isBlock(e)) return { ...e, rects: [{ ...e.rects[0], ...r }] };
  return { ...e, x: r.x, width: r.width };
}

/** Half a turn about the middle of its box. A slope keeps its line, with the ground on the other side. */
export function flipShape(e: ShapeElement): ShapeElement {
  const b = elementBounds(e)!;
  return mapPoints(e, (p) => ({ ...p, x: 2 * b.x + b.width - p.x, y: 2 * b.y + b.height - p.y }));
}

/** The slope drawn from one point to another: ground under the line, or above it for a ceiling. */
export function slopeBetween(a: Vec, b: Vec, ceiling: boolean): Omit<ShapeElement, 'id'> {
  const [high, low] = a.y < b.y ? [a, b] : [b, a];
  // The third corner is straight below the high end, or straight above the low one.
  const corner = ceiling ? { x: low.x, y: high.y } : { x: high.x, y: low.y };
  return { type: 'shape', points: [{ ...a }, { ...b }, corner] };
}

/**
 * The points of a shape are numbered through all its rings: the outside
 * first, then each hole.
 */
export function ringsOf(e: ShapeElement): readonly ShapePoint[][] {
  return [e.points, ...(e.holes ?? [])];
}

export function allPoints(e: ShapeElement): ShapePoint[] {
  return ringsOf(e).flat();
}

export function withRings<T extends object>(e: T, rings: readonly ShapePoint[][]): T & Pick<ShapeElement, 'points' | 'holes'> {
  const { holes: _, ...rest } = e as T & { holes?: unknown };
  const [points, ...holes] = rings;
  return { ...(rest as T), points: points!, ...(holes.length > 0 && { holes }) };
}

/** Changes points one by one; `fn` gets each point and its number. */
export function mapPoints<T extends ShapeElement>(e: T, fn: (p: ShapePoint, i: number) => ShapePoint): T {
  let i = 0;
  return withRings(e, ringsOf(e).map((ring) => ring.map((p) => fn(p, i++))));
}

/** Whether no edge of a shape crosses or touches another. */
export function isProperShape(e: ShapeElement): boolean {
  return isProperArea(shapeRings(e));
}

/** A sloped piece of ground: three sharp points. */
export function isSlope(e: LevelElement): boolean {
  return isShape(e) && allPoints(e).length === 3 && !e.points.some((p) => p.smooth);
}

/** A shape with some of its points moved. */
export function movePoints(e: ShapeElement, at: ReadonlySet<number>, dx: number, dy: number): ShapeElement {
  return mapPoints(e, (p, i) => (at.has(i) ? { ...p, x: p.x + dx, y: p.y + dy } : p));
}

/** A shape with some of its points (all, if none are named) made rounded or sharp. */
export function roundPoints(e: ShapeElement, at: ReadonlySet<number>, smooth: boolean): ShapeElement {
  return mapPoints(e, (p, i) => {
    if ((at.size > 0 && !at.has(i)) || !!p.smooth === smooth) return p;
    const { smooth: _, ...rest } = p;
    return smooth ? { ...rest, smooth: true } : rest;
  });
}

/** A shape with a new point on the edge that starts at point `edge`; the new one becomes number `edge + 1`. On a curve it is rounded. */
export function insertPoint(e: ShapeElement, edge: number, p: Vec): ShapeElement {
  let first = 0;
  return withRings(
    e,
    ringsOf(e).map((ring) => {
      const i = edge - first;
      first += ring.length;
      if (i < 0 || i >= ring.length) return ring;
      const smooth = edgeCurves(ring)[i] !== null;
      return [...ring.slice(0, i + 1), { x: p.x, y: p.y, ...(smooth && { smooth }) }, ...ring.slice(i + 1)];
    }),
  );
}

/** A shape without some of its points. A hole left with fewer than three is filled in; null if the outside is. */
export function removePoints(e: ShapeElement, at: ReadonlySet<number>): ShapeElement | null {
  let i = 0;
  const [outside, ...holes] = ringsOf(e).map((ring) => ring.filter(() => !at.has(i++)));
  return outside!.length < 3 ? null : withRings(e, [outside!, ...holes.filter((h) => h.length >= 3)]);
}

/** The middle of an element's mass (for moving things and markup, where it starts), or null if it has no place this build knows. */
export function elementCentre(e: LevelElement, player = 0): Vec | null {
  if (isShape(e)) return polygonCentre(shapeRings(e)[0]!);
  if (isMarkup(e)) return markupStart(e);
  const b = isMoving(e) ? bodyBox(e) : elementBounds(e, player);
  if (b) return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  const at = e as Partial<Vec>;
  return typeof at.x === 'number' && typeof at.y === 'number' ? { x: at.x, y: at.y } : null;
}

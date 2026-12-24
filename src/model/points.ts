import { aimPoint, bodyBox, hasPath, isLaunchPad, isMover, isMoving, isTrapDoor, resizeMoving } from './moving';
import { allPoints, elementBounds, insertPoint, isProperShape, isResizable, isShape, movePoints, removePoints, resizeElement } from './terrain';
import type { LaunchPadElement, LevelElement, MoverElement, Rect, RollerElement, ShapeElement, ShapePoint, Vec } from './types';

/**
 * Things in a level that are changed by dragging points: the corners of a
 * shape, the stops of a path, and the end of a launch pad's arrow. Points are
 * known by their number.
 */
export type PointedElement = ShapeElement | MoverElement | RollerElement | LaunchPadElement;

export function isPointed(e: LevelElement): e is PointedElement {
  return isShape(e) || hasPath(e) || isLaunchPad(e);
}

export function pointsOf(e: PointedElement): readonly ShapePoint[] {
  return e.type === 'shape' ? allPoints(e) : e.type === 'launchPad' ? [aimPoint(e)] : e.path;
}

export function withMovedPoints(e: PointedElement, at: ReadonlySet<number>, dx: number, dy: number): PointedElement {
  if (e.type === 'shape') return movePoints(e, at, dx, dy);
  if (e.type === 'launchPad') return at.has(0) ? { ...e, aim: { ...e.aim, x: e.aim.x + dx, y: e.aim.y + dy } } : e;
  return { ...e, path: e.path.map((p, i) => (at.has(i) ? { ...p, x: p.x + dx, y: p.y + dy } : p)) };
}

/** Adds a point after point `after`, which becomes number `after + 1`. */
export function withNewPoint(e: PointedElement, after: number, p: Vec): PointedElement {
  if (e.type === 'shape') return insertPoint(e, after, p);
  if (e.type === 'launchPad') return e;
  return { ...e, path: [...e.path.slice(0, after + 1), { x: p.x, y: p.y }, ...e.path.slice(after + 1)] };
}

/** Without some points, or null if too few would be left. A path keeps at least the place it starts. */
export function withoutPoints(e: PointedElement, at: ReadonlySet<number>): PointedElement | null {
  if (e.type === 'shape') return removePoints(e, at);
  if (e.type === 'launchPad') return null;
  const path = e.path.filter((_, i) => !at.has(i));
  return path.length ? { ...e, path } : null;
}

/** Whether a change to its points leaves something that works: a shape must not cross itself, and an arrow needs a length. */
export function isSound(next: PointedElement, was: PointedElement): boolean {
  if (next.type === 'shape') return isProperShape(next) || (was.type === 'shape' && !isProperShape(was));
  return next.type !== 'launchPad' || Math.hypot(next.aim.x, next.aim.y) >= next.width / 8;
}

/** How far a point sits from the crossing of tile lines it snaps by: a stop snaps the corner of the thing that stops there, an arrow the middle of its pad. */
export function pointOffset(e: PointedElement): Vec {
  if (hasPath(e)) {
    const b = bodyBox(e);
    return { x: b.width / 2, y: b.height / 2 };
  }
  return e.type === 'launchPad' ? { x: e.x + e.width / 2, y: e.y } : { x: 0, y: 0 };
}

/** The box the resize handles go round, or null for something changed only by its points or fields. */
export function handleBox(e: LevelElement): Rect | null {
  if (isResizable(e)) return elementBounds(e);
  return isMover(e) || isTrapDoor(e) || isLaunchPad(e) ? bodyBox(e) : null;
}

export function resized(e: LevelElement, r: Rect): LevelElement {
  return isResizable(e) ? resizeElement(e, r) : isMoving(e) ? resizeMoving(e, r) : e;
}

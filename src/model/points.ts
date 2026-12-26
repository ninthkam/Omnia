import { aimPoint, bodyBox, hasPath, isLaunchPad, isMover, isMoving, isTrapDoor, resizeMoving } from './moving';
import { isTrigger, triggerKind } from './logic';
import { isWind } from './obstacles';
import { isTrace } from './photos';
import { isZone } from './zones';
import { insertRoutePoint, isMarkup, moveArcEnd, removeRoutePoints } from './markup';
import { allPoints, elementBounds, insertPoint, isProperShape, isResizable, isShape, movePoints, removePoints, resizeElement, roundPoints } from './terrain';
import type { ArcElement, CalloutElement, DroneElement, LaunchPadElement, LevelElement, MoverElement, Rect, RollerElement, RouteElement, ShapeElement, ShapePoint, Vec } from './types';

/**
 * Things in a level that are changed by dragging points: the corners of a
 * shape, the stops of a path, the end of a launch pad's arrow, the line of a
 * route, a jump's take-off, top and landing, and the two ends of a callout.
 * Points are known by their number.
 */
export type PointedElement = ShapeElement | MoverElement | RollerElement | DroneElement | LaunchPadElement | RouteElement | ArcElement | CalloutElement;

export function isPointed(e: LevelElement): e is PointedElement {
  return isShape(e) || hasPath(e) || isLaunchPad(e) || isMarkup(e);
}

export function pointsOf(e: PointedElement): readonly ShapePoint[] {
  switch (e.type) {
    case 'shape':
      return allPoints(e);
    case 'launchPad':
      return [aimPoint(e)];
    case 'route':
      return e.points;
    case 'arc':
      return [e.from, { ...e.top, smooth: true }, e.to];
    case 'callout':
      return [{ x: e.x, y: e.y }, e.to];
    default:
      return e.path;
  }
}

const shift = <P extends Vec>(p: P, dx: number, dy: number): P => ({ ...p, x: p.x + dx, y: p.y + dy });

export function withMovedPoints(e: PointedElement, at: ReadonlySet<number>, dx: number, dy: number): PointedElement {
  if (e.type === 'shape') return movePoints(e, at, dx, dy);
  if (e.type === 'launchPad') return at.has(0) ? { ...e, aim: { ...e.aim, x: e.aim.x + dx, y: e.aim.y + dy } } : e;
  if (e.type === 'route') return { ...e, points: e.points.map((p, i) => (at.has(i) ? { ...p, x: p.x + dx, y: p.y + dy } : p)) };
  if (e.type === 'arc') {
    if (at.has(0) && at.has(2)) return { ...e, from: shift(e.from, dx, dy), top: shift(e.top, dx, dy), to: shift(e.to, dx, dy) };
    const next = at.has(0) ? moveArcEnd(e, 'from', dx, dy) : at.has(2) ? moveArcEnd(e, 'to', dx, dy) : e;
    return at.has(1) && next === e ? { ...e, top: shift(e.top, dx, dy) } : next;
  }
  if (e.type === 'callout') return { ...(at.has(0) ? shift(e, dx, dy) : e), to: at.has(1) ? shift(e.to, dx, dy) : e.to };
  return { ...e, path: e.path.map((p, i) => (at.has(i) ? { ...p, x: p.x + dx, y: p.y + dy } : p)) };
}

/** Adds a point after point `after`, which becomes number `after + 1`. */
export function withNewPoint(e: PointedElement, after: number, p: Vec): PointedElement {
  if (e.type === 'shape') return insertPoint(e, after, p);
  if (e.type === 'route') return insertRoutePoint(e, after, p);
  if (!hasPath(e)) return e;
  return { ...e, path: [...e.path.slice(0, after + 1), { x: p.x, y: p.y }, ...e.path.slice(after + 1)] };
}

/** Without some points, or null if too few would be left. A path keeps at least the place it starts. */
export function withoutPoints(e: PointedElement, at: ReadonlySet<number>): PointedElement | null {
  if (e.type === 'shape') return removePoints(e, at);
  if (e.type === 'route') return removeRoutePoints(e, at);
  if (!hasPath(e)) return null;
  const path = e.path.filter((_, i) => !at.has(i));
  return path.length ? { ...e, path } : null;
}

/** Whether its points can be rounded or sharp, and with some of them (all, if none are named) made so. The ends of a route stay sharp. */
export function canRound(e: PointedElement): e is ShapeElement | RouteElement {
  return e.type === 'shape' || e.type === 'route';
}

export function withRounded(e: ShapeElement | RouteElement, at: ReadonlySet<number>, smooth: boolean): ShapeElement | RouteElement {
  if (e.type === 'shape') return roundPoints(e, at, smooth);
  const last = e.points.length - 1;
  const points = e.points.map((p, i): ShapePoint => {
    if (i === 0 || i === last || (at.size > 0 && !at.has(i)) || !!p.smooth === smooth) return p;
    const { smooth: _, ...rest } = p;
    return smooth ? { ...rest, smooth: true } : rest;
  });
  return { ...e, points };
}

/** Routes and callouts are drawn by eye, so they never keep to the tiles. */
export function isLoose(e: LevelElement): boolean {
  return e.type === 'route' || e.type === 'callout';
}

/** Whether a change to its points leaves something that works: a shape must not cross itself, and an arrow needs a length. */
export function isSound(next: PointedElement, was: PointedElement): boolean {
  if (next.type === 'shape') return isProperShape(next) || (was.type === 'shape' && !isProperShape(was));
  if (next.type === 'arc') return next.from.x !== next.to.x || next.from.y !== next.to.y || next.top.y !== next.from.y;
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
  if (isResizable(e) || isZone(e) || isTrace(e) || isWind(e) || (isTrigger(e) && triggerKind(e) !== 'lever')) return elementBounds(e);
  return isMover(e) || isTrapDoor(e) || isLaunchPad(e) ? bodyBox(e) : null;
}

export function resized(e: LevelElement, r: Rect): LevelElement {
  if (isZone(e) || isTrace(e) || isWind(e)) return { ...e, ...r } as LevelElement;
  if (isTrigger(e)) return { ...e, ...(triggerKind(e) === 'plate' ? { x: r.x, width: r.width } : r) } as LevelElement;
  return isResizable(e) ? resizeElement(e, r) : isMoving(e) ? resizeMoving(e, r) : e;
}

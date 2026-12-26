import type { DroneElement, LaunchPadElement, LevelElement, MoverElement, MovingElement, Rect, RollerElement, TrapDoorElement, Vec } from './types';

/**
 * Plain helpers over the moving things in a level: movers, rolling objects and
 * patrol drones with their paths, trap doors and launch pads (no drawing). As in
 * terrain.ts, one that is not well formed counts as unknown.
 */

/** What the Moving things tool draws. Patrol drones are drawn with the Obstacles tool. */
export type MovingKind = Exclude<MovingElement['type'], 'drone'>;

/** Things that travel along a path. */
export type PathElement = MoverElement | RollerElement | DroneElement;

/** In the order of the keys 1 to 4 while the Moving things tool is active. */
export const MOVING_KINDS: readonly MovingKind[] = ['mover', 'roller', 'trapDoor', 'launchPad'];

export const MOVING_LABELS: Record<MovingElement['type'], string> = {
  mover: 'Mover',
  roller: 'Rolling object',
  trapDoor: 'Trap door',
  launchPad: 'Launch pad',
  drone: 'Patrol drone',
};

/** A launch pad is this tall, as a share of its width. */
const PAD_HEIGHT = 0.2;

const num = (v: unknown) => Number.isFinite(v);
const isVec = (v: unknown) => !!v && num((v as Vec).x) && num((v as Vec).y);
const isPath = (v: unknown) => Array.isArray(v) && v.length > 0 && v.every(isVec);

export function isMover(e: LevelElement): e is MoverElement {
  const m = e as MoverElement;
  return e.type === 'mover' && isPath(m.path) && num(m.width) && num(m.height);
}

export function isRoller(e: LevelElement): e is RollerElement {
  const r = e as RollerElement;
  return e.type === 'roller' && isPath(r.path) && num(r.size);
}

export function isDrone(e: LevelElement): e is DroneElement {
  const d = e as DroneElement;
  return e.type === 'drone' && isPath(d.path) && num(d.size);
}

export function isTrapDoor(e: LevelElement): e is TrapDoorElement {
  return e.type === 'trapDoor' && isVec(e) && num((e as TrapDoorElement).width);
}

export function isLaunchPad(e: LevelElement): e is LaunchPadElement {
  const p = e as LaunchPadElement;
  return e.type === 'launchPad' && isVec(e) && num(p.width) && isVec(p.aim);
}

export function isMoving(e: LevelElement): e is MovingElement {
  return isMover(e) || isRoller(e) || isTrapDoor(e) || isLaunchPad(e) || isDrone(e);
}

export function hasPath(e: LevelElement): e is PathElement {
  return isMover(e) || isRoller(e) || isDrone(e);
}

/** A mover with no height of its own is a thin platform. */
export function isThin(e: MovingElement): boolean {
  return e.type === 'trapDoor' || (e.type === 'mover' && e.height === 0);
}

/** Whether a path has a leg from its last stop back to the first. With two stops that is the same as going back and forth. */
export function isLoop(e: PathElement): boolean {
  return e.type !== 'roller' && e.loop === true && e.path.length > 2;
}

/** How fast things travel, in tiles a second. One that does not say goes at the usual speed of its kind. */
export const TRAVEL_SPEED = { mover: 4, roller: 8, drone: 5, min: 0.5, max: 30, step: 0.5 };

const inRange = (v: number) => Math.max(TRAVEL_SPEED.min, Math.min(TRAVEL_SPEED.max, v));

export function speedOf(e: PathElement): number {
  return typeof e.speed === 'number' && Number.isFinite(e.speed) ? inRange(e.speed) : TRAVEL_SPEED[e.type];
}

/** The same thing going this fast. Anything without a path is returned as it is. */
export function withSpeed<T extends MovingElement>(e: T, speed: number): T {
  if (!hasPath(e) || !Number.isFinite(speed) || speedOf(e) === inRange(speed)) return e;
  return { ...e, speed: inRange(speed) };
}

/** The box of the thing itself when it is centred on `at` (by default, where it starts). */
export function bodyBox(e: MovingElement, at?: Vec): Rect {
  if (e.type === 'mover' || e.type === 'roller' || e.type === 'drone') {
    const [w, h] = e.type === 'mover' ? [e.width, e.height] : [e.size, e.size];
    const c = at ?? e.path[0]!;
    return { x: c.x - w / 2, y: c.y - h / 2, width: w, height: h };
  }
  if (e.type === 'trapDoor') return { x: e.x, y: e.y, width: e.width, height: 0 };
  return { x: e.x, y: e.y - e.width * PAD_HEIGHT, width: e.width, height: e.width * PAD_HEIGHT };
}

/** Where a launch pad's arrow ends. */
export function aimPoint(e: LaunchPadElement): Vec {
  return { x: e.x + e.width / 2 + e.aim.x, y: e.y + e.aim.y };
}

/** The box round a thing and everything drawn for it: every stop, the open trap door, the end of the arrow. */
export function movingBounds(e: MovingElement): Rect {
  const b = bodyBox(e);
  let [x0, y0, x1, y1] = [b.x, b.y, b.x + b.width, b.y + b.height];
  const reach = (r: Rect) => {
    x0 = Math.min(x0, r.x);
    y0 = Math.min(y0, r.y);
    x1 = Math.max(x1, r.x + r.width);
    y1 = Math.max(y1, r.y + r.height);
  };
  if (hasPath(e)) for (const p of e.path) reach(bodyBox(e, p));
  else if (e.type === 'trapDoor') reach({ x: e.x, y: e.y, width: e.width, height: e.width });
  else if (e.type === 'launchPad') reach({ ...aimPoint(e), width: 0, height: 0 });
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

export function translateMoving<T extends MovingElement>(e: T, dx: number, dy: number): T {
  if (hasPath(e)) return { ...e, path: e.path.map((p) => ({ ...p, x: p.x + dx, y: p.y + dy })) };
  const at = e as T & Vec;
  return { ...e, x: at.x + dx, y: at.y + dy };
}

/** The same thing with its box where it starts changed to `r`. A path moves along, so its stops keep their distances. */
export function resizeMoving<T extends MovingElement>(e: T, r: Rect): T {
  if (hasPath(e)) {
    const b = bodyBox(e);
    const moved = translateMoving(e, r.x + r.width / 2 - b.x - b.width / 2, r.y + r.height / 2 - b.y - b.height / 2);
    return { ...moved, ...(e.type === 'mover' ? { width: r.width, height: r.height } : { size: r.width }) };
  }
  return { ...e, x: r.x, width: r.width };
}

/** The other way round: a trap door hinged at its other end, a launch pad aimed to the other side. Things with a path run it from the end. */
export function flipMoving<T extends MovingElement>(e: T): T {
  if (e.type === 'trapDoor') return { ...e, hinge: e.hinge === 'right' ? 'left' : 'right' };
  if (e.type === 'launchPad') return e.aim.x === 0 ? e : { ...e, aim: { ...e.aim, x: -e.aim.x } };
  return hasPath(e) && e.path.length > 1 ? { ...e, path: [...e.path].reverse() } : e;
}

/** The legs of a path, with the one back to the start for a loop. */
export function legsOf(e: PathElement): [Vec, Vec][] {
  const legs = e.path.slice(1).map((p, i): [Vec, Vec] => [e.path[i]!, p]);
  if (isLoop(e)) legs.push([e.path.at(-1)!, e.path[0]!]);
  return legs;
}

/** How far a point is from the path of a thing, or from a launch pad's arrow. Infinite if it has neither. */
export function distanceToPath(e: MovingElement, p: Vec): number {
  const legs: [Vec, Vec][] = hasPath(e) ? legsOf(e) : e.type === 'launchPad' ? [[{ x: e.x + e.width / 2, y: e.y }, aimPoint(e)]] : [];
  return Math.min(
    Infinity,
    ...legs.map(([a, b]) => {
      const [dx, dy] = [b.x - a.x, b.y - a.y];
      const long = dx * dx + dy * dy;
      const t = long ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / long)) : 0;
      return Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t);
    }),
  );
}

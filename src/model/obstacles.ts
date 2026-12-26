import type { DroneElement, LevelElement, MineElement, Rect, Side, WindElement } from './types';

/**
 * Plain helpers over the obstacles in a level (no drawing). Mines and wind
 * stay where they are; a patrol drone travels a path, so most of what it needs
 * is with the other moving things in moving.ts. As in terrain.ts, one that is
 * not well formed counts as unknown.
 */

export type ObstacleKind = 'mine' | 'drone' | 'wind';

/** In the order of the keys 1 to 3 while the Obstacles tool is active. */
export const OBSTACLE_KINDS: readonly ObstacleKind[] = ['mine', 'drone', 'wind'];

export const OBSTACLE_LABELS: Record<ObstacleKind, string> = { mine: 'Mine', drone: 'Patrol drone', wind: 'Wind' };

const num = (v: unknown) => Number.isFinite(v);

export function isMine(e: LevelElement): e is MineElement {
  const m = e as MineElement;
  return e.type === 'mine' && num(m.x) && num(m.y) && num(m.size);
}

export function isWind(e: LevelElement): e is WindElement {
  const w = e as WindElement;
  return e.type === 'wind' && num(w.x) && num(w.y) && num(w.width) && num(w.height);
}

export function isStillObstacle(e: LevelElement): e is MineElement | WindElement {
  return isMine(e) || isWind(e);
}

export type ObstacleElement = MineElement | WindElement | DroneElement;

export function mineBox(e: MineElement): Rect {
  return { x: e.x - e.size / 2, y: e.y - e.size / 2, width: e.size, height: e.size };
}

/** How strong wind can be, in tiles a second. One that does not say is as strong as `start`. */
export const WIND_SPEED = { start: 10, min: 0.5, max: 40, step: 0.5 };

const WAYS: readonly Side[] = ['n', 'e', 's', 'w'];

/** Which way wind blows. One this build does not know counts as to the right. */
export function windWay(e: WindElement): Side {
  return WAYS.includes(e.way) ? e.way : 'e';
}

const inRange = (v: number) => Math.max(WIND_SPEED.min, Math.min(WIND_SPEED.max, v));

export function windSpeed(e: WindElement): number {
  return typeof e.speed === 'number' && Number.isFinite(e.speed) ? inRange(e.speed) : WIND_SPEED.start;
}

/** The same wind this strong, or blowing this way. */
export function withWind(e: WindElement, to: { speed?: number; way?: Side }): WindElement {
  const speed = to.speed !== undefined && Number.isFinite(to.speed) ? inRange(to.speed) : windSpeed(e);
  const way = to.way ?? windWay(e);
  if (speed === windSpeed(e) && way === windWay(e)) return e;
  return { ...e, way, ...(speed !== windSpeed(e) && { speed }) };
}

const OPPOSITE: Record<Side, Side> = { n: 's', s: 'n', e: 'w', w: 'e' };

export const flipWind = (e: WindElement): WindElement => ({ ...e, way: OPPOSITE[windWay(e)] });

/** A mine that is deadly from the start, or only once it has been touched. */
export function withToggle(e: MineElement, toggle: boolean): MineElement {
  if ((e.toggle === true) === toggle) return e;
  const { toggle: _, ...rest } = e;
  return (toggle ? { ...rest, toggle } : rest) as MineElement;
}

/** The same mine another size, about its middle. */
export const withMineSize = (e: MineElement, size: number): MineElement => (e.size === size ? e : { ...e, size });

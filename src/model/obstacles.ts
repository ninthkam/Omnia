import type { CrusherElement, DroneElement, LevelElement, MineElement, Rect, SeerElement, Side, Vec, WindElement } from './types';

/**
 * Plain helpers over the obstacles in a level (no drawing). Mines and wind
 * stay where they are; crushers, chase drones and rocket turrets do so until
 * they see the player; a patrol drone travels a path, so most of what it needs
 * is with the other moving things in moving.ts. As in terrain.ts, one that is
 * not well formed counts as unknown.
 */

export type SeerKind = SeerElement['type'];
export type ObstacleKind = 'mine' | 'drone' | 'wind' | SeerKind;

/** In the order of the keys 1 to 6 while the Obstacles tool is active. */
export const OBSTACLE_KINDS: readonly ObstacleKind[] = ['mine', 'drone', 'wind', 'crusher', 'chaser', 'turret'];

export const OBSTACLE_LABELS: Record<ObstacleKind, string> = { mine: 'Mine', drone: 'Patrol drone', wind: 'Wind', crusher: 'Crusher', chaser: 'Chase drone', turret: 'Rocket turret' };

const num = (v: unknown) => Number.isFinite(v);

export function isMine(e: LevelElement): e is MineElement {
  const m = e as MineElement;
  return e.type === 'mine' && num(m.x) && num(m.y) && num(m.size);
}

export function isWind(e: LevelElement): e is WindElement {
  const w = e as WindElement;
  return e.type === 'wind' && num(w.x) && num(w.y) && num(w.width) && num(w.height);
}

/** One that acts once it sees the player. */
export function isSeer(e: LevelElement): e is SeerElement {
  const s = e as SeerElement;
  return (e.type === 'crusher' || e.type === 'chaser' || e.type === 'turret') && num(s.x) && num(s.y) && num(s.size);
}

export const isCrusher = (e: LevelElement): e is CrusherElement => e.type === 'crusher' && isSeer(e);

/** The obstacles without a path, which are placed by their middle or their box. */
export type StillObstacle = MineElement | WindElement | SeerElement;

export function isStillObstacle(e: LevelElement): e is StillObstacle {
  return isMine(e) || isWind(e) || isSeer(e);
}

export type ObstacleElement = StillObstacle | DroneElement;

/** The box of something placed by its middle. */
export function middleBox(e: MineElement | SeerElement): Rect {
  return { x: e.x - e.size / 2, y: e.y - e.size / 2, width: e.size, height: e.size };
}

/** How strong wind can be, in tiles a second. One that does not say is as strong as `start`. */
export const WIND_SPEED = { start: 10, min: 0.5, max: 40, step: 0.5 };

const WAYS: readonly Side[] = ['n', 'e', 's', 'w'];

/** Which way wind blows, or a crusher faces. One this build does not know counts as to the right. */
export function wayOf(e: WindElement | CrusherElement): Side {
  return WAYS.includes(e.way) ? e.way : 'e';
}

const inRange = (v: number) => Math.max(WIND_SPEED.min, Math.min(WIND_SPEED.max, v));

export function windSpeed(e: WindElement): number {
  return typeof e.speed === 'number' && Number.isFinite(e.speed) ? inRange(e.speed) : WIND_SPEED.start;
}

/** The same wind this strong, or blowing this way. */
export function withWind(e: WindElement, to: { speed?: number; way?: Side }): WindElement {
  const speed = to.speed !== undefined && Number.isFinite(to.speed) ? inRange(to.speed) : windSpeed(e);
  const way = to.way ?? wayOf(e);
  if (speed === windSpeed(e) && way === wayOf(e)) return e;
  return { ...e, way, ...(speed !== windSpeed(e) && { speed }) };
}

const OPPOSITE: Record<Side, Side> = { n: 's', s: 'n', e: 'w', w: 'e' };

/** Wind or a crusher, the other way round. */
export const flipWay = <T extends WindElement | CrusherElement>(e: T): T => ({ ...e, way: OPPOSITE[wayOf(e)] });

/** A mine that is deadly from the start, or only once it has been touched. */
export function withToggle(e: MineElement, toggle: boolean): MineElement {
  if ((e.toggle === true) === toggle) return e;
  const { toggle: _, ...rest } = e;
  return (toggle ? { ...rest, toggle } : rest) as MineElement;
}

/** The same one another size, about its middle. */
export const withSize = <T extends MineElement | SeerElement>(e: T, size: number): T => (e.size === size ? e : { ...e, size });

/** How far each kind sees (tiles) and how fast it, or its rocket, goes (tiles a second) when it does not say. */
export const SEER_START: Record<SeerKind, { size: number; range: number; speed: number }> = {
  crusher: { size: 2, range: 12, speed: 14 },
  chaser: { size: 1, range: 12, speed: 5 },
  turret: { size: 1, range: 16, speed: 9 },
};
export const SIGHT = { min: 1, max: 40 };
export const SEER_SPEED = { min: 0.5, max: 40, step: 0.5 };

const within = (v: unknown, usual: number, { min, max }: { min: number; max: number }) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : usual);

export const sightOf = (e: SeerElement): number => within(e.range, SEER_START[e.type].range, SIGHT);
export const seerSpeed = (e: SeerElement): number => within(e.speed, SEER_START[e.type].speed, SEER_SPEED);

/** The same one seeing this far, or going this fast. */
export function withSight<T extends SeerElement>(e: T, to: { range?: number; speed?: number }): T {
  const range = within(to.range, sightOf(e), SIGHT);
  const speed = within(to.speed, seerSpeed(e), SEER_SPEED);
  if (range === sightOf(e) && speed === seerSpeed(e)) return e;
  return { ...e, ...(range !== sightOf(e) && { range }), ...(speed !== seerSpeed(e) && { speed }) };
}

export const withWay = (e: CrusherElement, way: Side): CrusherElement => (way === wayOf(e) ? e : { ...e, way });

export const STEP: Record<Side, Vec> = { n: { x: 0, y: -1 }, e: { x: 1, y: 0 }, s: { x: 0, y: 1 }, w: { x: -1, y: 0 } };

/** The box in front of a crusher in which it sees. `tile` is the size of a tile in the same units. */
export function sightBox(e: CrusherElement, tile: number): Rect {
  const b = middleBox(e);
  const far = sightOf(e) * tile;
  const { x, y } = STEP[wayOf(e)];
  if (x !== 0) return { x: x > 0 ? b.x + b.width : b.x - far, y: b.y, width: far, height: b.height };
  return { x: b.x, y: y > 0 ? b.y + b.height : b.y - far, width: b.width, height: far };
}

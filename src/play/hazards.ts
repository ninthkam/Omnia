import { isMine, isWind, windSpeed, windWay } from '../model/obstacles';
import { isItem } from '../model/terrain';
import type { LevelElement, Side, Vec } from '../model/types';
import type { Body } from './body';

/**
 * Obstacles that stay where they are while a level is played: mines, Hazard
 * items, which work like mines, and wind. Patrol drones are with what
 * moves, in travel.ts. Measured in tiles and seconds.
 */

/** A round thing that is deadly to touch. */
export interface Mine {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  /** Safe until it has been touched, and the character has moved off. */
  readonly toggle: boolean;
  /** Off while it waits for a trigger. */
  on: boolean;
  touched: boolean;
  armed: boolean;
}

/** A box of wind. */
export interface Gust {
  readonly id: string;
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
  readonly vx: number;
  readonly vy: number;
  /** Off while it waits for a trigger. */
  on: boolean;
}

export interface Hazards {
  readonly mines: readonly Mine[];
  readonly gusts: readonly Gust[];
  readonly byId: ReadonlyMap<string, Mine | Gust>;
  /** The mines near enough to the character to matter, and where it was when they were looked up. */
  near: readonly Mine[];
  at: Vec | null;
}

/** The mark of a Hazard item does not fill its box, so it is a little smaller than that. */
const ICON = 0.8;
/** Mines this near are looked at, until the character has gone some way. */
const NEAR = 8;
const AWAY = 2;

const WAY: Record<Side, readonly [number, number]> = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] };

/** `tile` is the size of a tile in map units. */
export function hazardsOf(elements: readonly LevelElement[], tile: number): Hazards {
  const mines = elements.flatMap((e): Mine[] => {
    const icon = isItem(e) && e.kind === 'hazard';
    if (!icon && !isMine(e)) return [];
    const toggle = isMine(e) && e.toggle === true;
    return [{ id: e.id, x: e.x / tile, y: e.y / tile, radius: (e.size / tile / 2) * (icon ? ICON : 1), toggle, on: true, touched: false, armed: false }];
  });
  const gusts = elements.filter(isWind).map((e): Gust => {
    const [x, y] = WAY[windWay(e)];
    const speed = windSpeed(e);
    return { id: e.id, x0: e.x / tile, y0: e.y / tile, x1: (e.x + e.width) / tile, y1: (e.y + e.height) / tile, vx: x * speed, vy: y * speed, on: true };
  });
  return { mines, gusts, byId: new Map([...mines, ...gusts].map((h) => [h.id, h])), near: mines, at: null };
}

/** Whether a round thing touches the body at a place. `r` is how far the body reaches from the line it is round. */
export function meets(ball: { readonly x: number; readonly y: number; readonly radius: number }, body: Body, x: number, y: number, r: number): boolean {
  const near = Math.max(y - body.height + body.radius, Math.min(y - body.radius, ball.y));
  return Math.hypot(ball.x - x, ball.y - near) < ball.radius + r;
}

export const isDeadly = (m: Mine): boolean => m.on && (!m.toggle || m.armed);

/** One tick. `at` is where the character's feet are. */
export function stepHazards(h: Hazards, at: Vec, body: Body): void {
  if (h.mines.length === 0) return;
  if (!h.at || Math.abs(at.x - h.at.x) > AWAY || Math.abs(at.y - h.at.y) > AWAY) {
    const reach = NEAR + body.height;
    h.at = { x: at.x, y: at.y };
    h.near = h.mines.filter((m) => Math.abs(m.x - at.x) < m.radius + reach && Math.abs(m.y - at.y) < m.radius + reach);
  }
  for (const m of h.near) {
    if (!m.toggle || !m.on || m.armed) continue;
    // The whole body has to be off it, which is further than what is deadly reaches.
    if (meets(m, body, at.x, at.y, body.radius)) m.touched = true;
    else if (m.touched) m.armed = true;
  }
}

/** The wind the character feels at its middle, or null in still air. Where boxes overlap it is all of them together. */
export function windOn(h: Hazards, at: Vec, body: Body): Vec | null {
  const y = at.y - body.height / 2;
  let [vx, vy, any] = [0, 0, false];
  for (const g of h.gusts) {
    if (!g.on || at.x < g.x0 || at.x > g.x1 || y < g.y0 || y > g.y1) continue;
    [vx, vy, any] = [vx + g.vx, vy + g.vy, true];
  }
  return any ? { x: vx, y: vy } : null;
}

/** Every mine as it was. What waits for a trigger is left to that. */
export function resetHazards(h: Hazards): void {
  for (const m of h.mines) m.touched = m.armed = false;
  h.near = h.mines;
  h.at = null;
}

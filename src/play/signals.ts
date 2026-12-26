import { isTrigger, isWire, triggerKind } from '../model/logic';
import type { LevelElement, TriggerKind, Vec } from '../model/types';
import type { Body } from './body';
import type { Hazards } from './hazards';
import type { Hunters } from './hunters';
import type { Items } from './items';
import { switchDoor, type Mover, type Roller, type Travel } from './travel';

/**
 * The triggers of a level while it is played, and what their wires set off.
 * A lever switches on and off, a plate is on while something stands on it,
 * and an area stays on once the character has been in it. What a wire leads
 * to waits until a trigger is on, and goes by the triggers from then on: any
 * one of them is enough. Wires can start from items too, which set things off
 * once they are touched (see items.ts). Items stay once they have appeared.
 * Measured in tiles.
 */

export interface Trigger {
  readonly id: string;
  readonly kind: TriggerKind;
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
  /** For a plate: the things whose path takes them over it. */
  readonly over: readonly (Mover | Roller)[];
  on: boolean;
}

/** Something wires lead to. */
interface Link {
  /** The triggers and items that set it off. */
  readonly by: readonly { readonly on: boolean }[];
  /** It stays as it is once it was set off. */
  readonly stays: boolean;
  readonly apply: (on: boolean) => void;
  on: boolean;
}

export interface Signals {
  triggers: readonly Trigger[];
  byId: ReadonlyMap<string, Trigger>;
  /** By the id of what is set off. */
  links: ReadonlyMap<string, Link>;
}

/** How far from the body a lever can be pulled. */
const REACH = 1;
/** The feet may be this far off a plate, up or down. */
const NEAR = 0.1;

/** `tile` is the size of a tile in map units, and `doors` the ids of the doors in the room's walls. */
export function signalsOf(elements: readonly LevelElement[], doors: readonly string[], travel: Travel, items: Items, hazards: Hazards, hunters: Hunters, tile: number): Signals {
  const triggers = elements.filter(isTrigger).map((e): Trigger => {
    const box = { x0: e.x / tile, y0: e.y / tile, x1: (e.x + e.width) / tile, y1: (e.y + e.height) / tile };
    const kind = triggerKind(e);
    return { id: e.id, kind, ...box, over: kind === 'plate' ? [...travel.movers.filter((m) => m.height > 0), ...travel.rollers.filter((r) => r.kind === 'roller')].filter((t) => passes(t, box)) : [], on: false };
  });
  const byId = new Map(triggers.map((t) => [t.id, t]));
  const walls = new Set(doors);
  const by = new Map<string, { readonly on: boolean }[]>();
  for (const w of elements) {
    const from = isWire(w) ? (byId.get(w.from) ?? items.byId.get(w.from)) : undefined;
    if (!from || !isWire(w)) continue;
    const others = by.get(w.to);
    if (others) others.push(from);
    else by.set(w.to, [from]);
  }
  const links = new Map<string, Link>();
  for (const [id, list] of by) {
    const apply = effectOn(id, travel, hazards, hunters) ?? (items.byId.has(id) || walls.has(id) ? () => undefined : null);
    if (!apply) continue;
    links.set(id, { by: list, stays: items.byId.has(id), apply, on: false });
    apply(false);
  }
  return { triggers, byId, links };
}

/** What being set off does to a moving thing or an obstacle, or null if it is none. */
function effectOn(id: string, travel: Travel, hazards: Hazards, hunters: Hunters): ((on: boolean) => void) | null {
  const thing = travel.byId.get(id);
  if (thing?.kind === 'trapDoor') {
    thing.wired = true;
    return (on) => switchDoor(travel, thing, on);
  }
  const goes = thing ?? travel.pads.find((p) => p.id === id) ?? hazards.byId.get(id) ?? hunters.byId.get(id);
  return goes ? (on) => void (goes.on = on) : null;
}

type Box = Pick<Trigger, 'x0' | 'y0' | 'x1' | 'y1'>;

/** Whether a thing could ever touch a box on its way. */
function passes(t: Mover | Roller, b: Box): boolean {
  if (t.kind === 'mover' && t.strip) return t.strip.x0 < b.x1 && t.strip.x1 > b.x0 && t.strip.y0 < b.y1 && t.strip.y1 > b.y0;
  const [w, h] = t.kind === 'mover' ? [t.width / 2, t.height / 2] : [t.radius, t.radius];
  const { points } = t.track;
  const [xs, ys] = [points.map((p) => p.x), points.map((p) => p.y)];
  return Math.min(...xs) - w < b.x1 && Math.max(...xs) + w > b.x0 && Math.min(...ys) - h < b.y1 && Math.max(...ys) + h > b.y0;
}

function presses(t: Mover | Roller, b: Box): boolean {
  if (t.kind === 'mover') return t.x - t.width / 2 < b.x1 && t.x + t.width / 2 > b.x0 && t.y - t.height / 2 < b.y1 && t.y + t.height / 2 > b.y0;
  return Math.hypot(t.x - Math.max(b.x0, Math.min(b.x1, t.x)), t.y - Math.max(b.y0, Math.min(b.y1, t.y))) < t.radius;
}

/** One tick of the triggers. `at` is the character. */
export function stepSignals(s: Signals, at: Vec & { grounded: boolean }, body: Body): void {
  if (s.links.size === 0 && s.triggers.length === 0) return;
  const r = body.radius;
  for (const t of s.triggers) {
    if (t.kind === 'plate') t.on = (at.grounded && at.x > t.x0 - r / 2 && at.x < t.x1 + r / 2 && at.y > t.y0 - NEAR && at.y < t.y1 + NEAR) || t.over.some((e) => presses(e, t));
    else if (t.kind === 'area') t.on ||= at.x + r > t.x0 && at.x - r < t.x1 && at.y > t.y0 && at.y - body.height < t.y1;
  }
  for (const link of s.links.values()) {
    const on = link.by.some((t) => t.on);
    if (on === link.on || (link.stays && link.on)) continue;
    link.on = on;
    link.apply(on);
  }
}

/** The nearest lever the character can pull from where it is. */
export function leverAt(s: Signals, at: Vec, body: Body): Trigger | null {
  const r = body.radius + REACH;
  let best: Trigger | null = null;
  let least = Infinity;
  for (const t of s.triggers) {
    if (t.kind !== 'lever' || at.x + r < t.x0 || at.x - r > t.x1 || at.y < t.y0 || at.y - body.height > t.y1) continue;
    const away = Math.hypot((t.x0 + t.x1) / 2 - at.x, (t.y0 + t.y1) / 2 - (at.y - body.height / 2));
    if (away < least) [best, least] = [t, away];
  }
  return best;
}

/** Everything back to off. */
export function resetSignals(s: Signals): void {
  for (const t of s.triggers) t.on = false;
  for (const link of s.links.values()) {
    link.on = false;
    link.apply(false);
  }
}

/** Remembers what is set off. What it returns puts that back after a reset. */
export function keepSignals(s: Signals): () => void {
  const triggers = s.triggers.filter((t) => t.on);
  const links = [...s.links.values()].filter((l) => l.on);
  return () => {
    for (const t of triggers) t.on = true;
    for (const link of links) {
      link.on = true;
      link.apply(true);
    }
  };
}

/** Whether something wires lead to is on or still waits; null if nothing in play leads to it. */
export function stateOf(s: Signals, id: string): 'on' | 'waits' | null {
  const link = s.links.get(id);
  return link ? (link.on ? 'on' : 'waits') : null;
}

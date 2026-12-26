import { isWire } from '../model/logic';
import { isItem } from '../model/terrain';
import type { IconKind, LevelElement, Vec } from '../model/types';
import type { Body } from './body';

/**
 * The items of a level while it is played. Touching one counts once until the
 * level is put back: pickups are collected, locks open for whoever has their
 * key, and anything else is met, if something comes of that. It can hand over a key or ability, and
 * sets off what its wires lead to. Measured in tiles.
 */

/** What touching an item does. */
export type ItemRole = 'pickup' | 'save' | 'lock' | 'foe' | 'hazard' | 'other';

const ROLES: Partial<Record<IconKind, ItemRole>> = {
  upgrade: 'pickup',
  health: 'pickup',
  collectible: 'pickup',
  key: 'pickup',
  token: 'pickup',
  currency: 'pickup',
  save: 'save',
  lock: 'lock',
  enemy: 'foe',
  miniBoss: 'foe',
  boss: 'foe',
  hazard: 'hazard',
};

export const roleOf = (kind: IconKind): ItemRole => ROLES[kind] ?? 'other';

export interface PlayItem {
  readonly id: string;
  readonly kind: IconKind;
  readonly role: ItemRole;
  readonly label: string;
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
  /** The key or ability it hands over, and what a lock asks for. */
  readonly gives: string | null;
  readonly needs: string | null;
  /** Collected, opened or met. */
  on: boolean;
  /** Whether the character is touching it. */
  near: boolean;
}

export interface Items {
  list: readonly PlayItem[];
  /** Those that do something when touched. */
  touchable: readonly PlayItem[];
  byId: ReadonlyMap<string, PlayItem>;
  /** Keys that lie in this level: the player does not bring them, or there would be nothing to find. */
  here: ReadonlySet<string>;
  /** Keys and abilities picked up so far. */
  got: Set<string>;
  /** What the player had before coming here. */
  brings: (id: string) => boolean;
}

/** `tile` is the size of a tile in map units, and `keys` the ids of the world's keys. */
export function itemsOf(elements: readonly LevelElement[], tile: number, keys: ReadonlySet<string>): Items {
  const starts = new Set(elements.filter(isWire).map((w) => w.from));
  // Enemies, shops and the like do nothing yet by themselves. A hazard kills (see hazards.ts), so nothing else comes of touching one.
  const matters = (i: PlayItem) => i.role !== 'hazard' && (i.role !== 'foe' && i.role !== 'other' || i.gives !== null || starts.has(i.id));
  const list = elements.filter(isItem).map((e): PlayItem => {
    const [x, y, half] = [e.x / tile, e.y / tile, e.size / tile / 2];
    const role = roleOf(e.kind);
    const lock = role === 'lock';
    return { id: e.id, kind: e.kind, role, label: e.label ?? '', x0: x - half, y0: y - half, x1: x + half, y1: y + half, gives: lock ? null : (e.givesRequirementId ?? null), needs: lock ? (e.requirementId ?? null) : null, on: false, near: false };
  });
  const touchable = list.filter(matters);
  const here = new Set(list.flatMap((i) => (i.gives && keys.has(i.gives) ? [i.gives] : [])));
  return { list, touchable, byId: new Map(list.map((i) => [i.id, i])), here, got: new Set(), brings: () => true };
}

/** Whether the player has a key or ability now. */
export const hasNow = (s: Items, id: string): boolean => s.got.has(id) || (!s.here.has(id) && s.brings(id));

/** Something that was just touched to some effect. */
export interface Touch {
  item: PlayItem;
  /** It handed over something the player did not have. */
  fresh: boolean;
}

const NONE: readonly Touch[] = [];

/** One tick of the items. `waits` tells which are not there yet. Returns what was collected, opened, met or saved at. */
export function stepItems(s: Items, at: Vec, body: Body, waits: (id: string) => boolean): readonly Touch[] {
  let out: Touch[] | null = null;
  const r = body.radius;
  for (const i of s.touchable) {
    // A save point works each time it is reached.
    if (i.on && i.role !== 'save') continue;
    const was = i.near;
    i.near = at.x + r > i.x0 && at.x - r < i.x1 && at.y > i.y0 && at.y - body.height < i.y1 && !waits(i.id);
    if (!i.near || (i.role === 'save' && was) || (i.role === 'lock' && !(i.needs && hasNow(s, i.needs)))) continue;
    const fresh = i.gives !== null && !hasNow(s, i.gives);
    i.on = true;
    if (i.gives) s.got.add(i.gives);
    (out ??= []).push({ item: i, fresh });
  }
  return out ?? NONE;
}

export function resetItems(s: Items): void {
  for (const i of s.list) i.on = i.near = false;
  s.got.clear();
}

/** Remembers how the items are. What it returns puts them back like that after a reset. */
export function keepItems(s: Items): () => void {
  const was = s.list.filter((i) => i.on || i.near).map((i) => [i, i.on, i.near] as const);
  const got = [...s.got];
  return () => {
    for (const [i, on, near] of was) [i.on, i.near] = [on, near];
    for (const id of got) s.got.add(id);
  };
}

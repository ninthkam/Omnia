import { regionMap, regionTree } from '../model/regions';
import type { Region, Room, Sheet } from '../model/types';

/**
 * The outliner's rows, worked out from the sheet. Pure: the panel only draws
 * these rows (only the ones scrolled into view) and sends commands back.
 *
 * Layout: the region tree, each region followed by its subregions and then
 * its own rooms; a "No region" group for unassigned rooms; then the list of
 * overlapping pairs.
 *
 * Search matches room names, tags and notes, and region names (a matching
 * region shows all its rooms). "#tag" matches that tag exactly. While
 * searching, only matching rooms and the regions above them are listed, all
 * open.
 */

export const NO_REGION = '__none__';
export const OVERLAPS = '__overlaps__';

export type OutlinerRow =
  | { kind: 'region'; id: string; depth: number; name: string; count: number; open: boolean; empty: boolean }
  | { kind: 'room'; id: string; depth: number; name: string; tags: readonly string[]; grouped: boolean; regionId: string | null }
  | { kind: 'none'; count: number; open: boolean }
  | { kind: 'overlapsHead'; count: number; open: boolean }
  | { kind: 'overlap'; a: string; b: string; aName: string; bName: string };

export interface OutlinerInput {
  sheet: Sheet;
  /** Overlapping pairs of room ids (each pair once). */
  overlaps: readonly (readonly [string, string])[];
  /** Ids of regions (or NO_REGION, OVERLAPS) the person has closed. */
  closed: ReadonlySet<string>;
  query: string;
}

export interface Outliner {
  rows: OutlinerRow[];
  /** Ids of rooms matching the search, in list order (empty when not searching). */
  matches: string[];
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

/** Room names sort naturally: Room 2 before Room 10. */
export function byName(a: { name: string }, b: { name: string }): number {
  return collator.compare(a.name, b.name);
}

export function buildOutliner(input: OutlinerInput): Outliner {
  const { sheet, closed } = input;
  const query = input.query.trim().toLowerCase();
  const searching = query.length > 0;
  const regions = regionMap(sheet.regions);
  const tree = regionTree(sheet.regions);

  // Region names that match pull in all of their rooms (including subregions').
  const regionHit = new Set<string>();
  if (searching && !query.startsWith('#')) {
    for (const { region } of tree) {
      if (region.name.toLowerCase().includes(query) || (region.parentId && regionHit.has(region.parentId))) regionHit.add(region.id);
    }
  }
  const roomMatches = (room: Room): boolean => {
    if (!searching) return true;
    if (query.startsWith('#')) {
      const tag = query.slice(1);
      return room.tags.some((t) => t.toLowerCase() === tag);
    }
    return (
      room.name.toLowerCase().includes(query) ||
      room.tags.some((t) => t.toLowerCase().includes(query)) ||
      room.notes.toLowerCase().includes(query) ||
      (room.regionId !== null && regionHit.has(room.regionId))
    );
  };

  const byRegion = new Map<string | null, Room[]>();
  for (const room of sheet.rooms) {
    if (!roomMatches(room)) continue;
    const key = room.regionId && regions.has(room.regionId) ? room.regionId : null;
    const list = byRegion.get(key);
    if (list) list.push(room);
    else byRegion.set(key, [room]);
  }
  for (const list of byRegion.values()) list.sort(byName);

  // Rooms in each region including its subregions (for counts, and to hide empty branches while searching).
  const total = new Map<string, number>();
  for (let i = tree.length - 1; i >= 0; i--) {
    const { region } = tree[i]!;
    const n = (byRegion.get(region.id)?.length ?? 0) + (total.get(region.id) ?? 0);
    total.set(region.id, n);
    if (region.parentId && regions.has(region.parentId)) total.set(region.parentId, (total.get(region.parentId) ?? 0) + n);
  }

  const rows: OutlinerRow[] = [];
  const matches: string[] = [];
  const pushRooms = (list: Room[] | undefined, depth: number) => {
    for (const room of list ?? []) {
      rows.push({ kind: 'room', id: room.id, depth, name: room.name, tags: room.tags, grouped: room.groupId !== null, regionId: room.regionId });
      if (searching) matches.push(room.id);
    }
  };

  // Children of each region, in tree order.
  const children = new Map<string | null, Region[]>();
  for (const { region } of tree) {
    const parent = region.parentId && regions.has(region.parentId) ? region.parentId : null;
    const list = children.get(parent);
    if (list) list.push(region);
    else children.set(parent, [region]);
  }
  const seen = new Set<string>();
  const walk = (parentId: string | null, depth: number): void => {
    for (const region of children.get(parentId) ?? []) {
      if (seen.has(region.id)) continue;
      seen.add(region.id);
      const count = total.get(region.id) ?? 0;
      if (searching && count === 0) continue;
      const open = searching || !closed.has(region.id);
      rows.push({ kind: 'region', id: region.id, depth, name: region.name, count, open, empty: count === 0 });
      if (!open) continue;
      walk(region.id, depth + 1); // subregions first, then the region's own rooms
      pushRooms(byRegion.get(region.id), depth + 1);
    }
  };
  walk(null, 0);

  const unassigned = byRegion.get(null);
  if (sheet.regions.length === 0) {
    // No regions at all: list rooms at the top level.
    pushRooms(unassigned, 0);
  } else if (unassigned?.length || !searching) {
    // "No region" is always there (as a drop target) unless a search leaves it empty.
    const open = searching || !closed.has(NO_REGION);
    rows.push({ kind: 'none', count: unassigned?.length ?? 0, open });
    if (open) pushRooms(unassigned, 1);
  }

  if (!searching && input.overlaps.length > 0) {
    const open = !closed.has(OVERLAPS);
    rows.push({ kind: 'overlapsHead', count: input.overlaps.length, open });
    if (open) {
      const names = new Map(sheet.rooms.map((r) => [r.id, r.name]));
      const pairs = input.overlaps.map(([x, y]) => {
        // Name order within a pair, so "A × B" reads the same whichever id is smaller.
        const [a, b] = collator.compare(names.get(x) ?? '', names.get(y) ?? '') <= 0 ? [x, y] : [y, x];
        return { a, b, aName: names.get(a) ?? '?', bName: names.get(b) ?? '?' };
      });
      pairs.sort((p, q) => collator.compare(p.aName, q.aName) || collator.compare(p.bName, q.bName));
      for (const p of pairs) rows.push({ kind: 'overlap', ...p });
    }
  }
  return { rows, matches };
}

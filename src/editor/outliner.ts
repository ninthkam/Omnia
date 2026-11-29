import { doorLabel } from '../commands/doors';
import { iconKindLabel, iconName, noteName } from '../commands/items';
import { regionMap, regionTree } from '../model/regions';
import type { Door, Icon, Note, Region, Requirement, Room, Sheet } from '../model/types';

/**
 * The outliner's rows, worked out from the sheet. Pure: the panel only draws
 * these rows (only the ones scrolled into view) and sends commands back.
 *
 * Layout: the region tree, each region followed by its subregions and then
 * its own rooms; a "No region" group for unassigned rooms; then the list of
 * overlapping pairs, of doors whose wall is no longer an outer wall, of
 * icons and notes in no room ("Loose"), and of keys and abilities that a
 * door needs but no icon gives. A room with doors, icons or notes can be
 * opened to list them.
 *
 * Search matches room names, tags and notes, region names (a matching region
 * shows all its rooms), door types and requirement names, icon kinds, labels
 * and what they give, and note text (the room is listed with the matching
 * things open below it). "#tag" matches that tag exactly. While searching,
 * only matches and the regions above them are listed, all open.
 */

export const NO_REGION = '__none__';
export const OVERLAPS = '__overlaps__';
export const OFF_WALL = '__offwall__';
export const LOOSE = '__loose__';
export const UNSOURCED = '__unsourced__';

export type OutlinerRow =
  | { kind: 'region'; id: string; depth: number; name: string; count: number; open: boolean; empty: boolean }
  | {
      kind: 'room';
      id: string;
      depth: number;
      name: string;
      tags: readonly string[];
      grouped: boolean;
      regionId: string | null;
      /** Number of doors on the room's walls. */
      doors: number;
      /** Number of icons and notes in the room. */
      items: number;
      /** Whether its doors, icons and notes are listed below it. */
      doorsOpen: boolean;
    }
  | { kind: 'door'; id: string; depth: number; label: string; to: string; color: string | null }
  | { kind: 'icon'; id: string; depth: number; label: string; iconKind: string; color: string | null; gives: string | null; givesColor: string | null }
  | { kind: 'note'; id: string; depth: number; label: string; sticky: boolean }
  | { kind: 'looseHead'; count: number; open: boolean }
  | { kind: 'unsourcedHead'; count: number; open: boolean }
  | { kind: 'unsourced'; id: string; name: string; color: string; doors: number }
  | { kind: 'offWallHead'; count: number; open: boolean }
  | { kind: 'none'; count: number; open: boolean }
  | { kind: 'overlapsHead'; count: number; open: boolean }
  | { kind: 'overlap'; a: string; b: string; aName: string; bName: string };

export interface OutlinerInput {
  sheet: Sheet;
  /** Overlapping pairs of room ids (each pair once). */
  overlaps: readonly (readonly [string, string])[];
  /** Ids of regions (or NO_REGION, OVERLAPS, OFF_WALL) the person has closed. */
  closed: ReadonlySet<string>;
  query: string;
  requirements?: readonly Requirement[];
  /** Rooms whose doors are listed (closed by default). */
  openRooms?: ReadonlySet<string>;
  /** Doors whose wall is no longer an outer wall. */
  offWall?: readonly string[];
  /** Requirements a door on this sheet needs but no icon on it gives. */
  unsourced?: readonly string[];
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

  // Doors, by the room whose wall they are on.
  const reqs = new Map((input.requirements ?? []).map((r) => [r.id, r]));
  const roomNames = new Map(sheet.rooms.map((r) => [r.id, r.name]));
  const doorsByRoom = new Map<string, Door[]>();
  for (const d of sheet.doors) {
    const list = doorsByRoom.get(d.roomId);
    if (list) list.push(d);
    else doorsByRoom.set(d.roomId, [d]);
  }
  const doorText = (d: Door) => `${doorLabel(d)} ${d.requirementId ? (reqs.get(d.requirementId)?.name ?? '') : ''}`.toLowerCase();
  const doorMatches = (d: Door) => searching && !query.startsWith('#') && doorText(d).includes(query);
  const doorRow = (d: Door, depth: number): OutlinerRow => {
    const req = d.requirementId ? reqs.get(d.requirementId) : undefined;
    return {
      kind: 'door',
      id: d.id,
      depth,
      label: req ? `${doorLabel(d)} · ${req.name}` : doorLabel(d),
      to: d.toRoomId ? `to ${roomNames.get(d.toRoomId) ?? '?'}` : 'exit',
      color: req?.color ?? null,
    };
  };

  // Icons and notes, by the room they are in (null: loose).
  const roomIds = new Set(sheet.rooms.map((r) => r.id));
  const itemsByRoom = new Map<string | null, (Icon | Note)[]>();
  for (const it of [...sheet.icons, ...sheet.notes]) {
    const key = it.roomId !== null && roomIds.has(it.roomId) ? it.roomId : null;
    const list = itemsByRoom.get(key);
    if (list) list.push(it);
    else itemsByRoom.set(key, [it]);
  }
  const isIconItem = (it: Icon | Note): it is Icon => !('text' in it);
  const itemText = (it: Icon | Note) =>
    (isIconItem(it)
      ? `${iconKindLabel(it.kind)} ${it.label} ${it.givesRequirementId ? (reqs.get(it.givesRequirementId)?.name ?? '') : ''}`
      : `${it.kind === 'sticky' ? 'sticky note' : 'label'} ${it.text}`
    ).toLowerCase();
  const itemMatches = (it: Icon | Note) => searching && !query.startsWith('#') && itemText(it).includes(query);
  const itemRow = (it: Icon | Note, depth: number): OutlinerRow => {
    if (isIconItem(it)) {
      const req = it.givesRequirementId ? reqs.get(it.givesRequirementId) : undefined;
      return { kind: 'icon', id: it.id, depth, label: iconName(it), iconKind: it.kind, color: it.color, gives: req?.name ?? null, givesColor: req?.color ?? null };
    }
    return { kind: 'note', id: it.id, depth, label: noteName(it), sticky: it.kind === 'sticky' };
  };

  const byRegion = new Map<string | null, Room[]>();
  for (const room of sheet.rooms) {
    if (!roomMatches(room) && !(doorsByRoom.get(room.id) ?? []).some(doorMatches) && !(itemsByRoom.get(room.id) ?? []).some(itemMatches)) continue;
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
      const doors = doorsByRoom.get(room.id) ?? [];
      const items = itemsByRoom.get(room.id) ?? [];
      const open = input.openRooms?.has(room.id) ?? false;
      const shownDoors = searching ? doors.filter(doorMatches) : open ? doors : [];
      const shownItems = searching ? items.filter(itemMatches) : open ? items : [];
      rows.push({
        kind: 'room',
        id: room.id,
        depth,
        name: room.name,
        tags: room.tags,
        grouped: room.groupId !== null,
        regionId: room.regionId,
        doors: doors.length,
        items: items.length,
        doorsOpen: shownDoors.length + shownItems.length > 0,
      });
      if (searching) matches.push(room.id);
      for (const d of shownDoors) rows.push(doorRow(d, depth + 1));
      for (const it of shownItems) rows.push(itemRow(it, depth + 1));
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
  const loose = (itemsByRoom.get(null) ?? []).filter((it) => !searching || itemMatches(it));
  if (loose.length > 0) {
    const open = searching || !closed.has(LOOSE);
    rows.push({ kind: 'looseHead', count: loose.length, open });
    if (open) {
      for (const it of loose) {
        rows.push(itemRow(it, 1));
        if (searching) matches.push(it.id);
      }
    }
  }
  const unsourced = input.unsourced ?? [];
  if (!searching && unsourced.length > 0) {
    const open = !closed.has(UNSOURCED);
    rows.push({ kind: 'unsourcedHead', count: unsourced.length, open });
    if (open) {
      for (const id of unsourced) {
        const r = reqs.get(id);
        if (!r) continue;
        const n = sheet.doors.filter((d) => d.requirementId === id && (d.type === 'locked' || d.type === 'gate')).length;
        rows.push({ kind: 'unsourced', id, name: r.name, color: r.color, doors: n });
      }
    }
  }
  const offWall = input.offWall ?? [];
  if (!searching && offWall.length > 0) {
    const open = !closed.has(OFF_WALL);
    rows.push({ kind: 'offWallHead', count: offWall.length, open });
    if (open) {
      const byId = new Map(sheet.doors.map((d) => [d.id, d]));
      for (const id of offWall) {
        const d = byId.get(id);
        if (d) rows.push({ ...doorRow(d, 1), to: `on ${roomNames.get(d.roomId) ?? '?'}` } as OutlinerRow);
      }
    }
  }
  return { rows, matches };
}

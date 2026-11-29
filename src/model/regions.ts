import type { Region, Room } from './types';

/**
 * Plain helpers over the region tree. Regions nest through parentId to any
 * depth. Colour flows down: a region without its own colour uses its parent's,
 * and a room without its own colour uses its region's.
 */

export type RegionMap = ReadonlyMap<string, Region>;

export function regionMap(regions: readonly Region[]): Map<string, Region> {
  return new Map(regions.map((r) => [r.id, r]));
}

/** Ancestors from the parent upwards. Stops safely if the data contains a cycle. */
export function ancestors(map: RegionMap, id: string): Region[] {
  const out: Region[] = [];
  const seen = new Set<string>([id]);
  let cur = map.get(id)?.parentId ?? null;
  while (cur && !seen.has(cur)) {
    const r = map.get(cur);
    if (!r) break;
    out.push(r);
    seen.add(cur);
    cur = r.parentId;
  }
  return out;
}

export function depthOf(map: RegionMap, id: string): number {
  return ancestors(map, id).length;
}

/** The colour a region shows: its own, else the nearest ancestor's, else null. */
export function regionColor(map: RegionMap, id: string | null): string | null {
  if (!id) return null;
  const r = map.get(id);
  if (!r) return null;
  if (r.color) return r.color;
  for (const a of ancestors(map, id)) if (a.color) return a.color;
  return null;
}

/** The colour a room shows: its own, else its region's, else the fallback (the theme's room colour). */
export function roomDisplayColor(room: Room, map: RegionMap, fallback: string): string {
  return room.color ?? regionColor(map, room.regionId) ?? fallback;
}

/** Ids of a region and everything nested inside it. */
export function descendantIds(regions: readonly Region[], id: string): Set<string> {
  const out = new Set<string>([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const r of regions) {
      if (r.parentId && out.has(r.parentId) && !out.has(r.id)) {
        out.add(r.id);
        grew = true;
      }
    }
  }
  return out;
}

/** Regions that may become the parent of `id` (not itself or anything inside it). */
export function validParents(regions: readonly Region[], id: string): Region[] {
  const banned = descendantIds(regions, id);
  return regions.filter((r) => !banned.has(r.id));
}

/** Regions in tree order (parents before children, siblings in list order) with their depth. */
export function regionTree(regions: readonly Region[]): { region: Region; depth: number }[] {
  const map = regionMap(regions);
  const children = new Map<string | null, Region[]>();
  for (const r of regions) {
    const parent = r.parentId && map.has(r.parentId) ? r.parentId : null;
    const list = children.get(parent);
    if (list) list.push(r);
    else children.set(parent, [r]);
  }
  const out: { region: Region; depth: number }[] = [];
  const seen = new Set<string>();
  const walk = (parent: string | null, depth: number) => {
    for (const r of children.get(parent) ?? []) {
      if (seen.has(r.id)) continue;
      seen.add(r.id);
      out.push({ region: r, depth });
      walk(r.id, depth + 1);
    }
  };
  walk(null, 0);
  // Anything left (only possible with a cycle in the data) goes at the top level.
  for (const r of regions) if (!seen.has(r.id)) out.push({ region: r, depth: 0 });
  return out;
}

/** The first palette colour no top-level region uses yet (cycling if all are used). */
export function nextPaletteColor(regions: readonly Region[], palette: readonly string[]): string {
  const used = new Set(regions.filter((r) => !r.parentId).map((r) => r.color?.toLowerCase()));
  return palette.find((c) => !used.has(c.toLowerCase())) ?? palette[regions.length % palette.length]!;
}

/** Next free default name: "Region 1", "Region 2", ... */
export function nextRegionName(regions: readonly Region[]): string {
  let max = 0;
  for (const r of regions) {
    const m = /^Region (\d+)$/.exec(r.name);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `Region ${max + 1}`;
}

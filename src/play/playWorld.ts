import { shapeRings } from '../geometry/curves';
import { rectAreas } from '../geometry/cutShapes';
import { roomRects } from '../geometry/levelTerrain';
import { areaContains, twiceArea } from '../geometry/polygon';
import { subtractAreas, type Area } from '../geometry/polygonOps';
import { combineRects } from '../geometry/rectRegion';
import { flowSpeedOf, groundKind, SURFACE_ORDER, type GroundKind } from '../model/surfaces';
import { isBlock, isPlatform, isShape } from '../model/terrain';
import type { LevelElement, Room, Side, Surfaced, Vec } from '../model/types';

/**
 * What the character can touch in a level, worked out once when play starts.
 * Everything here is measured in tiles from the level's origin, so movement
 * does not depend on the size of the map's cells.
 *
 * All solid ground is fused with the room's walls into the outline of the
 * open space. Tiles, slopes and freehand shapes are then the same thing, a
 * list of straight edges, with no joins between pieces to trip on.
 */

/** A straight stretch of solid surface. `nx`, `ny` points away from it, into the open. */
export interface Edge {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  nx: number;
  ny: number;
}

/** A thin platform: solid only to something landing on it. */
export interface Ledge {
  x0: number;
  x1: number;
  y: number;
}

/** Straight edges, found by where they are. */
export class EdgeGrid {
  readonly edges: readonly Edge[];
  private buckets = new Map<number, number[]>();
  private stamps: Uint32Array;
  private stamp = 0;
  private found: Edge[] = [];

  constructor(edges: readonly Edge[]) {
    this.edges = edges;
    this.stamps = new Uint32Array(edges.length);
    edges.forEach((e, i) => {
      this.each(Math.min(e.ax, e.bx), Math.min(e.ay, e.by), Math.max(e.ax, e.bx), Math.max(e.ay, e.by), (key) => {
        const b = this.buckets.get(key);
        if (b) b.push(i);
        else this.buckets.set(key, [i]);
      });
    });
  }

  /** Edges near a box. The list is used again by the next call: this runs many times a frame. */
  near(x0: number, y0: number, x1: number, y1: number): readonly Edge[] {
    const { found, stamps } = this;
    found.length = 0;
    const stamp = ++this.stamp;
    this.each(x0, y0, x1, y1, (key) => {
      const b = this.buckets.get(key);
      if (!b) return;
      for (const i of b) {
        if (stamps[i] === stamp) continue;
        stamps[i] = stamp;
        const e = this.edges[i]!;
        if (Math.min(e.ax, e.bx) <= x1 && Math.max(e.ax, e.bx) >= x0 && Math.min(e.ay, e.by) <= y1 && Math.max(e.ay, e.by) >= y0) found.push(e);
      }
    });
    return found;
  }

  private each(x0: number, y0: number, x1: number, y1: number, fn: (key: number) => void): void {
    for (let i = Math.floor(x0 / BUCKET); i <= Math.floor(x1 / BUCKET); i++) for (let j = Math.floor(y0 / BUCKET); j <= Math.floor(y1 / BUCKET); j++) fn((i + 0x100000) * 0x200000 + (j + 0x100000));
  }
}

/** Side of a bucket, in tiles. */
const BUCKET = 2;

export interface PlayWorld {
  /** Walls, floors and ceilings. */
  solid: EdgeGrid;
  /** The surfaces of kill floors, which are not solid: touching one is the end. */
  deadly: EdgeGrid;
  ledges: readonly Ledge[];
  /** The room's box. */
  bounds: { x0: number; y0: number; x1: number; y1: number };
  /** Whether a point is in the open: in the room, and not in the ground or a kill floor. */
  isOpen(p: Vec): boolean;
  /** Whether there is climbable ground in it, and whether a point in the ground is made of it (and nothing drawn over it). */
  climbs: boolean;
  isClimbable(p: Vec): boolean;
  /** Whether there is water in it, and whether an open point is in some. */
  wet: boolean;
  isWater(p: Vec): boolean;
  /** The current at a point, in tiles a second. Where water overlaps, the piece in front counts. */
  current(p: Vec): Vec;
}

/** `tile` is the size of a tile in map units, and `origin` where the level is measured from. */
export function buildWorld(room: Room, elements: readonly LevelElement[], tile: number, origin: Vec): PlayWorld {
  const rects = roomRects(room.parts, origin);
  const inside = rectAreas(combineRects(rects));
  const solids: Area[] = [];
  const kills: Area[] = [];
  const ledges: Ledge[] = [];
  // Climbable ground, and what is drawn in front of it.
  const water: { current: Vec; area: Area; box: ReturnType<typeof boxOf> }[] = [];
  const front: { climbable: boolean; area: Area; box: ReturnType<typeof boxOf> }[] = [];
  const over = (kind: GroundKind) => SURFACE_ORDER.indexOf(kind) - SURFACE_ORDER.indexOf('climbable');
  for (const e of elements) {
    if (isPlatform(e)) ledges.push({ x0: e.x / tile, x1: (e.x + e.width) / tile, y: e.y / tile });
    if (!isBlock(e) && !isShape(e)) continue;
    const kind = groundKind(e);
    const areas = isBlock(e) ? rectAreas(e.rects) : [shapeRings(e)];
    if (kind === 'water') {
      const [x, y] = WAY[(e as Surfaced).flow ?? 'e'] ?? [0, 0];
      const current = { x: x * flowSpeedOf(e), y: y * flowSpeedOf(e) };
      water.push(...areas.map((area) => ({ current, area, box: boxOf(area[0]!) })));
      continue;
    }
    (kind === 'kill' ? kills : solids).push(...areas);
    if (over(kind) >= 0) front.push(...areas.map((area) => ({ climbable: kind === 'climbable', area, box: boxOf(area[0]!) })));
  }

  const air = openSpace(inside, solids, kills);
  const scale = (rings: Area): Vec[][] => rings.map((ring) => ring.map((p) => ({ x: p.x / tile, y: p.y / tile })));
  const open = air.areas.map(scale);
  const blocks = air.blocks.map(scale);
  const deadly = kills.map(scale);
  const xs = rects.flatMap((r) => [r.x / tile, (r.x + r.width) / tile]);
  const ys = rects.flatMap((r) => [r.y / tile, (r.y + r.height) / tile]);
  const boxes = deadly.map((rings) => boxOf(rings[0]!));
  return {
    solid: new EdgeGrid([...open.flatMap((a) => edgesOf(a, true)), ...blocks.flatMap((a) => edgesOf(a, false))]),
    deadly: new EdgeGrid(deadly.flatMap((a) => edgesOf(a, false))),
    ledges,
    climbs: front.some((f) => f.climbable),
    isClimbable: ({ x, y }) => {
      const p = { x: x * tile, y: y * tile };
      const here = front.filter((f) => inBox(f.box, p) && areaContains(f.area, p));
      // Ground outside the room is not there.
      return here.length > 0 && here.every((f) => f.climbable) && inside.some((a) => areaContains(a, p));
    },
    wet: water.length > 0,
    isWater: ({ x, y }) => {
      const p = { x: x * tile, y: y * tile };
      return water.some((w) => inBox(w.box, p) && areaContains(w.area, p));
    },
    current: ({ x, y }) => {
      const p = { x: x * tile, y: y * tile };
      return water.findLast((w) => inBox(w.box, p) && areaContains(w.area, p))?.current ?? STILL;
    },
    bounds: { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) },
    isOpen: (p) =>
      open.some((a) => areaContains(a, p)) &&
      !blocks.some((a) => areaContains(a, p)) &&
      !deadly.some((a, i) => p.x >= boxes[i]!.x0 && p.x <= boxes[i]!.x1 && p.y >= boxes[i]!.y0 && p.y <= boxes[i]!.y1 && areaContains(a, p)),
  };
}

/**
 * The room less its solid ground. Where a kill floor overlaps ground it is
 * the kill floor that counts, as it is drawn in front. The library that cuts
 * areas gives up on some rare shapes: the ground is then left as separate
 * pieces (`blocks`), which works the same but has joins.
 */
function openSpace(inside: Area[], solids: Area[], kills: Area[]): { areas: readonly Area[]; blocks: readonly Area[] } {
  const ground = solids.length > 0 && kills.length > 0 ? (subtractAreas(solids, kills) ?? solids) : solids;
  const fused = subtractAreas(inside, ground);
  if (fused) return { areas: fused, blocks: [] };
  return { areas: subtractAreas(inside, []) ?? inside, blocks: ground };
}

/** The edges round an area, facing into it or away from it. */
function edgesOf(rings: Area, into: boolean): Edge[] {
  return rings.flatMap((ring, k) => {
    // Clockwise on screen, the inside of a ring is on the right of each edge.
    const side = (twiceArea(ring) > 0 ? 1 : -1) * (k === 0 ? 1 : -1) * (into ? 1 : -1);
    return ring.flatMap((a, i): Edge[] => {
      const b = ring[(i + 1) % ring.length]!;
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      if (length < 1e-7) return [];
      return [{ ax: a.x, ay: a.y, bx: b.x, by: b.y, nx: (-(b.y - a.y) / length) * side, ny: ((b.x - a.x) / length) * side }];
    });
  });
}

const STILL: Vec = { x: 0, y: 0 };
const WAY: Record<Side, readonly [number, number]> = { e: [1, 0], w: [-1, 0], n: [0, -1], s: [0, 1] };

const inBox = (b: ReturnType<typeof boxOf>, p: Vec) => p.x >= b.x0 && p.x <= b.x1 && p.y >= b.y0 && p.y <= b.y1;

function boxOf(ring: readonly Vec[]): { x0: number; y0: number; x1: number; y1: number } {
  const out = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  for (const p of ring) {
    out.x0 = Math.min(out.x0, p.x);
    out.y0 = Math.min(out.y0, p.y);
    out.x1 = Math.max(out.x1, p.x);
    out.y1 = Math.max(out.y1, p.y);
  }
  return out;
}

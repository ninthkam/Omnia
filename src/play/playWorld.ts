import { shapeRings } from '../geometry/curves';
import { rectAreas } from '../geometry/cutShapes';
import { roomRects } from '../geometry/levelTerrain';
import { areaContains, twiceArea } from '../geometry/polygon';
import { subtractAreas, type Area } from '../geometry/polygonOps';
import { combineRects } from '../geometry/rectRegion';
import { flowSpeedOf, groundKind, SURFACE_ORDER, type GroundKind } from '../model/surfaces';
import { isBlock, isPlatform, isShape } from '../model/terrain';
import { cutDoorways, fromDoorway, type Doorway } from './doorways';
import type { Exit } from './exits';
import { hazardsOf, type Hazards } from './hazards';
import { huntersOf, type Hunters } from './hunters';
import { itemsOf, type Items } from './items';
import { newPiece, type Piece, type PieceKind, type Touched } from './pieces';
import { signalsOf, type Signals } from './signals';
import { travelOf, type Mover, type Travel } from './travel';
import type { LevelElement, Room, Side, Surfaced, Vec } from '../model/types';

/**
 * What the character can touch in a level, worked out once when play starts.
 * Everything here is measured in tiles from the level's origin, so movement
 * does not depend on the size of the map's cells.
 *
 * All solid ground is fused with the room's walls into the outline of the
 * open space. Tiles, slopes and freehand shapes are then the same thing, a
 * list of straight edges, with no joins between pieces to trip on. Ground that
 * breaks, crumbles or bounces is cut out of it and keeps its own edges, so it
 * can go without the rest being worked out again (see pieces.ts).
 */

/** A straight stretch of solid surface. `nx`, `ny` points away from it, into the open. */
export interface Edge {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  nx: number;
  ny: number;
  /** What it is part of, if that is not plain ground. */
  piece: Touched | null;
}

/** A thin platform: solid only to something landing on it. */
export interface Ledge {
  x0: number;
  x1: number;
  y: number;
  piece: Piece | Mover | null;
}

/** Straight edges, found by where they are. */
export class EdgeGrid {
  readonly edges: readonly Edge[];
  private buckets = new Map<number, number[]>();
  private stamps: Uint32Array;
  private stamp = 0;
  private found: Edge[] = [];
  /** Movers whose edges count too, wherever they are now. */
  moving: readonly Mover[] = [];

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

  /** Edges near a box, except of pieces that are gone, and those of `moving`. The list is used again by the next call: this runs many times a frame. */
  near(x0: number, y0: number, x1: number, y1: number, moving: readonly Mover[] = this.moving): readonly Edge[] {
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
        if (e.piece !== null && isAway(e.piece)) continue;
        if (touchesBox(e, x0, y0, x1, y1)) found.push(e);
      }
    });
    for (const m of moving) for (const e of m.edges) if (touchesBox(e, x0, y0, x1, y1)) found.push(e);
    return found;
  }

  private each(x0: number, y0: number, x1: number, y1: number, fn: (key: number) => void): void {
    for (let i = Math.floor(x0 / BUCKET); i <= Math.floor(x1 / BUCKET); i++) for (let j = Math.floor(y0 / BUCKET); j <= Math.floor(y1 / BUCKET); j++) fn((i + 0x100000) * 0x200000 + (j + 0x100000));
  }
}

export const touchesBox = (e: Edge, x0: number, y0: number, x1: number, y1: number) => Math.min(e.ax, e.bx) <= x1 && Math.max(e.ax, e.bx) >= x0 && Math.min(e.ay, e.by) <= y1 && Math.max(e.ay, e.by) >= y0;
const isAway = (p: Touched) => (p.kind === 'mover' ? false : p.kind === 'trapDoor' ? p.open : p.gone);

/** Side of a bucket, in tiles. */
const BUCKET = 2;

export interface PlayWorld {
  /** Walls, floors and ceilings. */
  solid: EdgeGrid;
  /** The surfaces of kill floors, which are not solid: touching one is the end. */
  deadly: EdgeGrid;
  ledges: readonly Ledge[];
  /** Pieces that are shaking, or gone. */
  changed: Set<Piece>;
  /** What moves. */
  travel: Travel;
  /** Triggers, and what they set off. */
  signals: Signals;
  items: Items;
  /** Mines and wind. */
  hazards: Hazards;
  /** Crushers, chase drones and rocket turrets. */
  hunters: Hunters;
  /** The gaps in the walls that lead to other rooms. */
  doorways: readonly Doorway[];
  /** The room's box. */
  bounds: Box;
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

/** `tile` is the size of a tile in map units, `origin` where the level is measured from, `exits` the doors in the room's walls, and `keyIds` the world's keys. */
export function buildWorld(room: Room, elements: readonly LevelElement[], tile: number, origin: Vec, exits: readonly Exit[] = [], keyIds: ReadonlySet<string> = new Set()): PlayWorld {
  const items = itemsOf(elements, tile, keyIds);
  const hazards = hazardsOf(elements, tile);
  const rects = roomRects(room.parts, origin);
  const inside = rectAreas(combineRects(rects));
  const solids: Area[] = [];
  const kills: Area[] = [];
  const loose: { piece: Piece; areas: readonly Area[]; box: Box }[] = [];
  const ledges: Ledge[] = [];
  // Climbable ground, and what is drawn in front of it.
  const water: { current: Vec; area: Area; box: Box }[] = [];
  const front: { climbable: boolean; area: Area; box: Box }[] = [];
  const over = (kind: GroundKind) => SURFACE_ORDER.indexOf(kind) - SURFACE_ORDER.indexOf('climbable');
  for (const e of elements) {
    const kind = groundKind(e);
    if (isPlatform(e)) ledges.push({ x0: e.x / tile, x1: (e.x + e.width) / tile, y: e.y / tile, piece: isPiece(kind) ? newPiece(e.id, kind) : null });
    if (!isBlock(e) && !isShape(e)) continue;
    const areas = isBlock(e) ? rectAreas(e.rects) : [shapeRings(e)];
    if (kind === 'water') {
      const [x, y] = WAY[(e as Surfaced).flow ?? 'e'] ?? [0, 0];
      const current = { x: x * flowSpeedOf(e), y: y * flowSpeedOf(e) };
      water.push(...areas.map((area) => ({ current, area, box: boxOf(area[0]!) })));
      continue;
    }
    if (isPiece(kind)) loose.push({ piece: newPiece(e.id, kind), areas, box: boxOf(areas.flatMap((a) => a[0]!)) });
    else (kind === 'kill' ? kills : solids).push(...areas);
    if (over(kind) >= 0) front.push(...areas.map((area) => ({ climbable: kind === 'climbable', area, box: boxOf(area[0]!) })));
  }

  // What is drawn in front counts: a piece takes the place of the ground behind it, and leaves a hole when it goes.
  const killBoxes = kills.map((k) => boxOf(k[0]!));
  const rank = (p: (typeof loose)[number]) => SURFACE_ORDER.indexOf(p.piece.kind);
  const cut = loose.map((p) => {
    const front = [...kills.filter((_, i) => meet(killBoxes[i]!, p.box)), ...loose.flatMap((q) => (rank(q) > rank(p) && meet(q.box, p.box) ? q.areas : []))];
    return { ...p, areas: front.length > 0 || p.areas.length > 1 ? (subtractAreas(p.areas, front) ?? p.areas) : p.areas };
  });
  const air = openSpace(inside, solids, [...kills, ...loose.flatMap((p) => p.areas)]);
  const scale = (rings: Area): Vec[][] => rings.map((ring) => ring.map((p) => ({ x: p.x / tile, y: p.y / tile })));
  const open = air.areas.map(scale);
  const blocks = air.blocks.map(scale);
  const deadly = kills.map(scale);
  const pieces = cut.flatMap(({ piece, areas }) => areas.map((a) => ({ piece, area: scale(a), box: boxOf(scale(a)[0]!) })));
  const xs = rects.flatMap((r) => [r.x / tile, (r.x + r.width) / tile]);
  const ys = rects.flatMap((r) => [r.y / tile, (r.y + r.height) / tile]);
  const boxes = deadly.map((rings) => boxOf(rings[0]!));
  const travel = travelOf(elements, tile);
  const hunters = huntersOf(elements, travel, tile);
  ledges.push(...travel.movers.flatMap((m) => m.ledge ?? []));
  const doors = travel.doors.flatMap((d): Edge[] => [
    { ax: d.x0, ay: d.y, bx: d.x1, by: d.y, nx: 0, ny: -1, piece: d },
    { ax: d.x1, ay: d.y, bx: d.x0, by: d.y, nx: 0, ny: 1, piece: d },
  ]);
  const walls = cutDoorways(open.flatMap((a) => edgesOf(a, true)), exits);
  const { doorways } = walls;
  const solid = new EdgeGrid([...walls.edges, ...blocks.flatMap((a) => edgesOf(a, false)), ...pieces.flatMap((p) => edgesOf(p.area, false, p.piece)), ...doors]);
  solid.moving = travel.movers;
  return {
    solid,
    deadly: new EdgeGrid(deadly.flatMap((a) => edgesOf(a, false))),
    ledges,
    changed: new Set(),
    travel,
    signals: signalsOf(elements, exits.map((e) => e.id), travel, items, hazards, hunters, tile),
    items,
    hazards,
    hunters,
    doorways,
    climbs: front.some((f) => f.climbable),
    isClimbable: (at) => {
      const { x, y } = fromDoorway(doorways, at);
      const p = { x: x * tile, y: y * tile };
      const here = front.filter((f) => inBox(f.box, p) && areaContains(f.area, p));
      // Ground outside the room is not there.
      return here.length > 0 && here.every((f) => f.climbable) && inside.some((a) => areaContains(a, p));
    },
    wet: water.length > 0,
    isWater: (at) => {
      const { x, y } = fromDoorway(doorways, at);
      const p = { x: x * tile, y: y * tile };
      return water.some((w) => inBox(w.box, p) && areaContains(w.area, p));
    },
    current: (at) => {
      const { x, y } = fromDoorway(doorways, at);
      const p = { x: x * tile, y: y * tile };
      return water.findLast((w) => inBox(w.box, p) && areaContains(w.area, p))?.current ?? STILL;
    },
    bounds: { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) },
    isOpen: (p) =>
      open.some((a) => areaContains(a, p)) &&
      !blocks.some((a) => areaContains(a, p)) &&
      !deadly.some((a, i) => inBox(boxes[i]!, p) && areaContains(a, p)) &&
      !pieces.some((q) => !q.piece.gone && inBox(q.box, p) && areaContains(q.area, p)) &&
      !travel.movers.some((m) => m.height > 0 && Math.abs(p.x - m.x) < m.width / 2 && Math.abs(p.y - m.y) < m.height / 2),
  };
}

/**
 * The room less its solid ground. Where something else overlaps that (`front`:
 * kill floors and special pieces), it counts instead, as it is drawn in front. The library that cuts
 * areas gives up on some rare shapes: the ground is then left as separate
 * pieces (`blocks`), which works the same but has joins.
 */
function openSpace(inside: Area[], solids: Area[], front: Area[]): { areas: readonly Area[]; blocks: readonly Area[] } {
  const ground = solids.length > 0 && front.length > 0 ? (subtractAreas(solids, front) ?? solids) : solids;
  const fused = subtractAreas(inside, ground);
  if (fused) return { areas: fused, blocks: [] };
  return { areas: subtractAreas(inside, []) ?? inside, blocks: ground };
}

/** The edges round an area, facing into it or away from it. */
function edgesOf(rings: Area, into: boolean, piece: Piece | null = null): Edge[] {
  return rings.flatMap((ring, k) => {
    // Clockwise on screen, the inside of a ring is on the right of each edge.
    const side = (twiceArea(ring) > 0 ? 1 : -1) * (k === 0 ? 1 : -1) * (into ? 1 : -1);
    return ring.flatMap((a, i): Edge[] => {
      const b = ring[(i + 1) % ring.length]!;
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      if (length < 1e-7) return [];
      return [{ ax: a.x, ay: a.y, bx: b.x, by: b.y, nx: (-(b.y - a.y) / length) * side, ny: ((b.x - a.x) / length) * side, piece }];
    });
  });
}

const STILL: Vec = { x: 0, y: 0 };
const WAY: Record<Side, readonly [number, number]> = { e: [1, 0], w: [-1, 0], n: [0, -1], s: [0, 1] };

interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

const isPiece = (kind: GroundKind): kind is PieceKind => kind === 'breakable' || kind === 'crumbling' || kind === 'bumper';
const meet = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
const inBox = (b: Box, p: Vec) => p.x >= b.x0 && p.x <= b.x1 && p.y >= b.y0 && p.y <= b.y1;

function boxOf(ring: readonly Vec[]): Box {
  const out = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  for (const p of ring) {
    out.x0 = Math.min(out.x0, p.x);
    out.y0 = Math.min(out.y0, p.y);
    out.x1 = Math.max(out.x1, p.x);
    out.y1 = Math.max(out.y1, p.y);
  }
  return out;
}

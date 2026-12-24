import { newId } from '../model/ids';
import { allPoints, elementBounds, isBlock, isPlatform, isShape, withRings } from '../model/terrain';
import type { BlockElement, LevelElement, PlatformElement, Rect, ShapeElement, ShapePoint, Vec } from '../model/types';
import { flattenRing, shapeRings } from './curves';
import { isProperArea } from './polygon';
import { intersectAreas, pointKey, subtractAreas, type Area } from './polygonOps';
import { cutSpan } from './rectRegion';
import { fitRing, turnAt } from './tidy';

/**
 * Cuts through ground of any shape. The cutting itself works on straight
 * edges only, so curves are flattened first and tidied back into a few
 * rounded points afterwards. Points that a cut does not reach stay put.
 */

type Ground = BlockElement | ShapeElement;

/** How far (map units) an edge may stray when it is turned back into curves. */
const STRAY = 0.12;
/** The round eraser may stray more the wider it is, so a wavering hand leaves few points. */
const brushStray = (radius: number) => Math.max(STRAY, Math.min(0.6, radius * 0.06));
/** Where a cut meets an edge at more than this angle there is a corner. */
const CORNER_TURN = (25 * Math.PI) / 180;
const CORNER_REACH = 0.4;

export function rectRing(r: Rect): Vec[] {
  return [
    { x: r.x, y: r.y },
    { x: r.x + r.width, y: r.y },
    { x: r.x + r.width, y: r.y + r.height },
    { x: r.x, y: r.y + r.height },
  ];
}

export const rectAreas = (rects: readonly Rect[]): Area[] => rects.map((r) => [rectRing(r)]);

function areasOf(e: Ground): Area[] {
  return isBlock(e) ? rectAreas(e.rects) : [shapeRings(e)];
}

/** Points that only exist because a curve was flattened: never corners. */
function curvePoints(e: Ground): Set<string> {
  const out = new Set<string>();
  if (isBlock(e)) return out;
  for (const ring of shapeRings(e)) for (const p of ring) out.add(pointKey(p));
  for (const p of allPoints(e)) out.delete(pointKey(p));
  return out;
}

/** Copies of a piece of ground with other shapes. The first keeps its id. */
function shapePieces(e: Ground, shapes: readonly ShapePoint[][][], ids: string[] = []): ShapeElement[] {
  const { rects: _, ...rest } = e as BlockElement;
  return shapes.map((rings, i) => {
    ids[i] ??= i === 0 ? e.id : newId();
    return withRings({ ...rest, type: 'shape' as const, id: ids[i] }, rings) as ShapeElement;
  });
}

/**
 * Turns flattened rings back into points. `soft` names the points that lie
 * along curves; with `straight` cuts every other point is a corner, else
 * only those where the edge really turns.
 */
function refit(area: Area, e: Ground, soft: ReadonlySet<string>, straight: boolean, stray = STRAY): ShapePoint[][] {
  const own = new Map(isBlock(e) ? [] : allPoints(e).map((p) => [pointKey(p), p] as const));
  const keeps = area.map((ring) => {
    const keep = new Map<number, boolean>();
    ring.forEach((p, i) => {
      const key = pointKey(p);
      const was = own.get(key);
      const turns = () => turnAt(ring, i, CORNER_REACH) > CORNER_TURN;
      // A rounded point that a cut runs through is a corner now.
      if (was) keep.set(i, !!was.smooth && !turns());
      else if (!soft.has(key) && (straight || turns())) keep.set(i, false);
    });
    return keep;
  });
  const fit = (smooth: boolean) =>
    area.map((ring, r) => {
      const keep = keeps[r]!;
      if (keep.size < ring.length) return fitRing(ring, keep, stray, smooth);
      return ring.map((p, i): ShapePoint => (keep.get(i) ? { ...p, smooth: true } : { ...p }));
    });
  for (const smooth of [true, false]) {
    const rings = fit(smooth);
    if (isProperArea(rings.map(flattenRing))) return rings;
  }
  return area.map((ring) => ring.map((p) => ({ ...p })));
}

/** What is left of a piece of ground after cutting boxes out of it. Null if that could not be worked out. */
export function cutGround(e: Ground, cuts: readonly Rect[]): ShapeElement[] | null {
  const left = subtractAreas(areasOf(e), rectAreas(cuts));
  const soft = curvePoints(e);
  return left && shapePieces(e, left.map((area) => refit(area, e, soft, true)));
}

/** The part of a piece of ground inside some boxes. Null if that could not be worked out. */
export function trimGround(e: Ground, within: readonly Rect[]): ShapeElement[] | null {
  const left = intersectAreas(areasOf(e), rectAreas(within));
  const soft = curvePoints(e);
  return left && shapePieces(e, left.map((area) => refit(area, e, soft, true)));
}

/** The area a round brush covers going straight from one point to another. */
export function brushArea(a: Vec, b: Vec, radius: number): Vec[] {
  const n = Math.max(6, Math.min(24, Math.ceil(Math.PI / 2 / Math.acos(Math.max(0, 1 - 0.04 / radius))))); // edges in half a circle
  const facing = a.x === b.x && a.y === b.y ? 0 : Math.atan2(b.y - a.y, b.x - a.x);
  const arc = (c: Vec, from: number) =>
    Array.from({ length: n + 1 }, (_, i) => {
      const t = from + (Math.PI * i) / n;
      return { x: c.x + Math.cos(t) * radius, y: c.y + Math.sin(t) * radius };
    });
  const ring = [...arc(b, facing - Math.PI / 2), ...arc(a, facing + Math.PI / 2)];
  // On the spot the two halves share their ends.
  return ring.filter((p, i) => pointKey(p) !== pointKey(ring[(i + 1) % ring.length]!));
}

interface Touched {
  e: LevelElement;
  bounds: Rect | null;
  /** What is left so far, with straight edges; null while nothing was cut. */
  areas: Vec[][][] | null;
  spans: [number, number][] | null;
  soft: Set<string>;
  ids: string[];
  now: LevelElement[];
}

/**
 * One drag of the round eraser. Each move cuts a little more out of what is
 * left, so a long stroke stays quick; curves are only tidied once, at the
 * end, so they do not drift.
 */
export class RoundErase {
  /** Whether some cut could not be worked out; that piece was left as it was. */
  failed = false;
  private at: Vec | null = null;
  private touched = false;
  private items: Touched[];

  constructor(
    private elements: readonly LevelElement[],
    private radius: number,
  ) {
    this.items = elements.map((e) => ({ e, bounds: elementBounds(e), areas: null, spans: null, soft: new Set(), ids: [], now: [e] }));
  }

  to(p: Vec): void {
    const from = this.at ?? p;
    this.at = p;
    const brush = brushArea(from, p, this.radius);
    const x = Math.min(from.x, p.x) - this.radius;
    const y = Math.min(from.y, p.y) - this.radius;
    const right = Math.max(from.x, p.x) + this.radius;
    const bottom = Math.max(from.y, p.y) + this.radius;
    for (const item of this.items) {
      const { e, bounds: b } = item;
      if (!b || b.x > right || b.x + b.width < x || b.y > bottom || b.y + b.height < y) continue;
      if (isPlatform(e)) this.cutPlatform(item, e, brush);
      else if (isBlock(e) || isShape(e)) this.cutGround(item, e, brush);
    }
  }

  private cutGround(item: Touched, e: Ground, brush: Vec[]): void {
    const areas: readonly Area[] = item.areas ?? areasOf(e);
    const hit = intersectAreas(areas, [[brush]]);
    if (hit?.length === 0) return;
    const left = hit && subtractAreas(areas, [[brush]]);
    if (!left) {
      this.failed = true;
      return;
    }
    if (!item.areas) item.soft = curvePoints(e);
    for (const p of brush) item.soft.add(pointKey(p));
    item.areas = left;
    item.now = shapePieces(e, left, item.ids);
    this.touched = true;
  }

  private cutPlatform(item: Touched, e: PlatformElement, brush: readonly Vec[]): void {
    // Where the brush crosses the platform's line.
    const xs = brush.flatMap((a, i) => {
      const b = brush[(i + 1) % brush.length]!;
      return a.y > e.y === b.y > e.y ? [] : [a.x + ((e.y - a.y) * (b.x - a.x)) / (b.y - a.y)];
    });
    if (xs.length < 2) return;
    const was = item.spans ?? [[e.x, e.x + e.width]];
    const cut = [Math.min(...xs), Math.max(...xs)] as const;
    const next = was.flatMap(([a, b]) => cutSpan(a, b, [cut]));
    if (next.length === was.length && next.every(([a, b], i) => a === was[i]![0] && b === was[i]![1])) return;
    item.spans = next;
    item.now = next.map(([a, b], i) => ({ ...e, id: (item.ids[i] ??= i === 0 ? e.id : newId()), x: a, width: b - a }));
    this.touched = true;
  }

  /** The level as it is now, with cut edges still made of short straight pieces. */
  get live(): readonly LevelElement[] {
    return this.touched ? this.items.flatMap((i) => i.now) : this.elements;
  }

  /** The finished level, with cut edges tidied into rounded points. */
  finish(): readonly LevelElement[] {
    if (!this.touched) return this.elements;
    return this.items.flatMap((i) => (i.areas ? shapePieces(i.e as Ground, i.areas.map((area) => refit(area, i.e as Ground, i.soft, false, brushStray(this.radius))), i.ids) : i.now));
  }
}

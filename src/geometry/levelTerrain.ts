import { newId } from '../model/ids';
import { levelOrigin } from '../model/levels';
import { partBounds } from '../model/rooms';
import { rectContains } from './rect';
import { isMarkup, markupStart, markupTouches } from '../model/markup';
import { isTrigger } from '../model/logic';
import { isTrace } from '../model/photos';
import { isZone } from '../model/zones';
import { hasPath, isMoving } from '../model/moving';
import { isMine, isSeer, isWind } from '../model/obstacles';
import { allPoints, elementBounds, elementCentre, isBlock, isFigure, isItem, isPlatform, isShape } from '../model/terrain';
import type { BlockElement, Level, LevelElement, Part, PlatformElement, Rect, Room, ShapeElement, Vec } from '../model/types';
import { shapeRings } from './curves';
import { cutGround, trimGround } from './cutShapes';
import { fuseRects } from './outline';
import { polygonArea } from './polygon';
import { areaOf, combineRects, connectedRects, cutSpan, EPS, lineAt, lines, shareArea } from './rectRegion';

/** How terrain meets the room it is in, the eraser, and rooms being split. */

/** The boxes a room is made of, measured from a level's origin. */
export function roomRects(parts: readonly Part[], origin: Vec): Rect[] {
  const out: Rect[] = [];
  for (const p of parts) {
    const b = partBounds(p);
    if (b) out.push({ ...b, x: b.x - origin.x, y: b.y - origin.y });
  }
  return out;
}

// ------------------------------------------------------------ outside --

const outsideCache = new WeakMap<Room, { contents: readonly LevelElement[]; player: number; out: LevelElement[] }>();
/**
 * Whether each element was outside last time, in order, for one shape of room
 * (the parts list is replaced when the shape changes). Lists and not a map of
 * elements: dragging thousands makes that many new ones a frame, and a map of
 * them grows until the browser stops to clean it up.
 */
const byParts = new WeakMap<readonly Part[], { contents: readonly LevelElement[]; is: boolean[] }>();

/**
 * What is partly or wholly outside the room: kept, and flagged. Items and
 * figures count by their middle, moving things by the middle of every stop,
 * and markup only when all of it is outside. `contents` can add the room's map
 * icons, and `player` is the figure's height.
 */
export function outsideElements(room: Room, contents: readonly LevelElement[] = room.level?.elements ?? [], player = 0): readonly LevelElement[] {
  if (contents.length === 0) return [];
  const was = outsideCache.get(room);
  if (was && was.contents === contents && was.player === player) return was.out;
  const last = byParts.get(room.parts);
  const is: boolean[] = [];
  let inside: Rect[] | null = null;
  // Where the same element was last time: one place on, unless some were added or deleted.
  let at = 0;
  for (let i = 0; i < contents.length; i++) {
    const e = contents[i]!;
    if (last && last.contents[at] !== e && last.contents[at + 1] === e) at++;
    if (last && last.contents[at] === e && !isFigure(e)) is.push(last.is[at++]!);
    else {
      inside ??= combineRects(roomRects(room.parts, levelOrigin(room)));
      is.push(!coveredBy(e, inside, player));
      if (last && last.contents[at] !== contents[i + 1]) at++;
    }
  }
  const out = contents.filter((_, i) => is[i]);
  byParts.set(room.parts, { contents, is });
  outsideCache.set(room, { contents, player, out });
  return out;
}

/** Curves are tidied to within a hair of where they were cut, so they may pass a wall by this much (map units). */
const CURVE_SLACK = 0.25;

/** Whether an element lies wholly in an area (given as boxes that do not overlap). */
export function coveredBy(e: LevelElement, area: readonly Rect[], player = 0): boolean {
  // Routes and jumps often run out through a door, so only markup with no part inside is outside.
  if (isMarkup(e)) {
    const start = markupStart(e);
    if (area.some((r) => rectContains(r, start))) return true;
    return area.some((r) => markupTouches(e, r));
  }
  const b = elementBounds(e, player);
  if (b) for (const r of area) if (b.x >= r.x - EPS && b.y >= r.y - EPS && b.x + b.width <= r.x + r.width + EPS && b.y + b.height <= r.y + r.height + EPS) return true;
  // A photo is only there to draw over.
  if (isTrace(e)) return true;
  // A camera zone is often larger than its room, and wind may blow past the corners of one that is not a box.
  if (isZone(e) || isWind(e)) return area.some((r) => shareArea(r, e));
  if (isItem(e) || isFigure(e) || isMoving(e) || isTrigger(e) || isMine(e) || isSeer(e)) {
    const middles = hasPath(e) ? e.path : [elementCentre(e, player)!];
    return middles.every((c) => area.some((r) => c.x >= r.x - EPS && c.x <= r.x + r.width + EPS && c.y >= r.y - EPS && c.y <= r.y + r.height + EPS));
  }
  const slack = (b: Rect) => EPS * (b.width + b.height + 1);
  if (!b) return true;
  if (isBlock(e)) return areaOf(combineRects(e.rects, { within: area })) >= areaOf(e.rects) - slack(b);
  if (isShape(e)) {
    const curved = allPoints(e).some((p) => p.smooth);
    const grown = (r: Rect) => ({ x: r.x - CURVE_SLACK, y: r.y - CURVE_SLACK, width: r.width + CURVE_SLACK * 2, height: r.height + CURVE_SLACK * 2 });
    const room = curved ? combineRects(area.map(grown)) : area;
    const rings = shapeRings(e);
    const size = rings.reduce((sum, ring, i) => sum + (i === 0 ? 1 : -1) * polygonArea(ring), 0);
    return room.reduce((sum, r) => sum + sharedArea(rings, r), 0) >= size - slack(b);
  }
  // A platform is a line: it may run along the edge of the area.
  const spans = area.filter((r) => b.y >= r.y - EPS && b.y <= r.y + r.height + EPS).map((r) => [r.x, r.x + r.width] as const);
  return cutSpan(b.x, b.x + b.width, spans).length === 0;
}

/** Area shared by a shape (its outside ring, then its holes) and a box. */
export function sharedArea(rings: readonly (readonly Vec[])[], r: Rect): number {
  return rings.reduce((sum, ring, i) => sum + (i === 0 ? 1 : -1) * sharedByRing(ring, r), 0);
}

/** Clipping a hollow ring leaves edges that run back over each other, which add nothing. */
function sharedByRing(points: readonly Vec[], r: Rect): number {
  let poly = [...points];
  const sides: ((p: Vec) => number)[] = [(p) => p.x - r.x, (p) => r.x + r.width - p.x, (p) => p.y - r.y, (p) => r.y + r.height - p.y];
  for (const depth of sides) {
    const next: Vec[] = [];
    poly.forEach((a, i) => {
      const b = poly[(i + 1) % poly.length]!;
      const da = depth(a);
      const db = depth(b);
      if (da >= 0) next.push(a);
      if (da >= 0 !== db >= 0) next.push({ x: a.x + ((b.x - a.x) * da) / (da - db), y: a.y + ((b.y - a.y) * da) / (da - db) });
    });
    poly = next;
  }
  let twice = 0;
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length]!;
    twice += a.x * b.y - b.x * a.y;
  });
  return Math.abs(twice) / 2;
}

// ------------------------------------------------------------- eraser --

/**
 * Cuts boxes out of terrain. Blocks and shapes lose what is under them (and
 * fall into separate pieces when cut through), and platforms are shortened or
 * split. Returns the same list if nothing changed. A shape whose cut cannot
 * be worked out is left as it is and named in `failed`.
 */
export function eraseElements(elements: readonly LevelElement[], cuts: readonly Rect[], failed?: Set<string>): readonly LevelElement[] {
  let changed = false;
  // Sorted from top to bottom, so each element only meets the cuts beside it.
  const sorted = [...cuts].sort((a, b) => a.y - b.y);
  const tallest = Math.max(0, ...cuts.map((c) => c.height));
  const out = elements.flatMap((e): LevelElement[] => {
    const b = elementBounds(e);
    const near = b ? cutsNear(sorted, tallest, b) : [];
    const next = near.length ? eraseOne(e, near, failed) : null;
    if (next === null) return [e];
    changed = true;
    return next;
  });
  return changed ? out : elements;
}

/** The cuts whose box meets an element's box. */
function cutsNear(sorted: readonly Rect[], tallest: number, b: Rect): Rect[] {
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid]!.y < b.y - tallest) lo = mid + 1;
    else hi = mid;
  }
  const out: Rect[] = [];
  for (let i = lo; i < sorted.length && sorted[i]!.y <= b.y + b.height; i++) {
    const c = sorted[i]!;
    if (c.y + c.height >= b.y && c.x <= b.x + b.width && c.x + c.width >= b.x) out.push(c);
  }
  return out;
}

/** What is left of one element, or null if it is not touched. */
function eraseOne(e: LevelElement, cuts: readonly Rect[], failed?: Set<string>): LevelElement[] | null {
  if (isBlock(e)) {
    const hits = cuts.filter((c) => e.rects.some((r) => shareArea(r, c)));
    if (hits.length === 0) return null;
    return pieces(e, connectedRects(combineRects(e.rects, { cut: hits })).map((rects) => ({ rects })));
  }
  if (isShape(e)) {
    const hits = cuts.filter((c) => sharedArea(shapeRings(e), c) > EPS);
    if (hits.length === 0) return null;
    const left = cutShape(e, hits);
    if (!left) failed?.add(e.id);
    return left;
  }
  if (isPlatform(e)) {
    const spans = cuts.filter((c) => e.y >= c.y - EPS && e.y < c.y + c.height - EPS).map((c) => [c.x, c.x + c.width] as const);
    const left = cutSpan(e.x, e.x + e.width, spans);
    if (left.length === 1 && left[0]![0] === e.x && left[0]![1] === e.x + e.width) return null;
    return pieces(e, left.map(([a, b]): Partial<PlatformElement> => ({ x: a, width: b - a })));
  }
  return null;
}

/** The last cut made in each shape: while the eraser is dragged, most shapes it has passed are not cut further. */
const lastCut = new WeakMap<ShapeElement, { key: string; left: ShapeElement[] | null }>();

function cutShape(e: ShapeElement, cuts: readonly Rect[]): ShapeElement[] | null {
  const key = cuts.map((c) => `${c.x},${c.y},${c.width},${c.height}`).join(' ');
  let last = lastCut.get(e);
  if (last?.key !== key) lastCut.set(e, (last = { key, left: cutGround(e, cuts) }));
  return last.left;
}

const rings = new WeakMap<BlockElement, Vec[][]>();

/** The rings of points round a block; more than one if it has holes, or parts that only meet at a corner. */
export function blockRings(e: BlockElement): readonly Vec[][] {
  let out = rings.get(e);
  if (!out) {
    // Traced on line numbers instead of positions, so rounding never splits an edge in two.
    const xs = lines(e.rects.flatMap((r) => [r.x, r.x + r.width]));
    const ys = lines(e.rects.flatMap((r) => [r.y, r.y + r.height]));
    const grid = e.rects.map((r, i) => {
      const [x, y] = [lineAt(xs, r.x), lineAt(ys, r.y)];
      return { id: String(i), x, y, width: lineAt(xs, r.x + r.width) - x, height: lineAt(ys, r.y + r.height) - y };
    });
    out = fuseRects(grid).loops.map((l) => l.points.map((p) => ({ x: xs[p.x]!, y: ys[p.y]! })));
    rings.set(e, out);
  }
  return out;
}

/** The points round a block as one shape, or null if one ring cannot describe it. */
export function blockPoints(e: BlockElement): Vec[] | null {
  const found = blockRings(e);
  return found.length === 1 ? found[0]!.map((p) => ({ ...p })) : null;
}

/** Copies of an element with different shapes. The first keeps its id. */
function pieces<T extends LevelElement>(e: T, shapes: Partial<T>[]): T[] {
  return shapes.map((s, i) => ({ ...e, ...s, id: i === 0 ? e.id : newId() }));
}

// -------------------------------------------------------- split rooms --

/**
 * Divides a level when some of its room's parts become a room of their own.
 * Everything stays where it is and goes to the room now holding that spot:
 * blocks and shapes are cut at the join, other elements go whole by their
 * middle (`player` is the figure's height). What is outside both stays with the original room.
 */
export function splitLevel(level: Level, moving: readonly Part[], player = 0): { stays: LevelElement[]; moves: LevelElement[] } {
  const area = roomRects(moving, level);
  const stays: LevelElement[] = [];
  const moves: LevelElement[] = [];
  for (const e of level.elements) {
    if (isBlock(e)) {
      const there = combineRects(e.rects, { within: area });
      const here = there.length ? combineRects(e.rects, { cut: area }) : e.rects;
      if (there.length === 0) stays.push(e);
      else if (here.length === 0) moves.push(e);
      else {
        stays.push({ ...e, rects: here } as LevelElement);
        moves.push({ ...e, id: newId(), rects: there } as LevelElement);
      }
      continue;
    }
    if (isShape(e)) {
      const there = trimGround(e, area);
      const here = there?.length ? cutGround(e, area) : there && [e];
      // If the cut cannot be worked out, the shape goes whole.
      if (there && here) {
        const split = there.length > 0 && here.length > 0;
        stays.push(...(split ? here : there.length ? [] : [e]));
        moves.push(...(split ? there.map((p) => ({ ...p, id: newId() })) : there.length ? [e] : []));
        continue;
      }
    }
    const c = elementCentre(e, player);
    const goes = c !== null && area.some((r) => c.x >= r.x && c.x <= r.x + r.width && c.y >= r.y && c.y <= r.y + r.height);
    (goes ? moves : stays).push(e);
  }
  return { stays, moves };
}

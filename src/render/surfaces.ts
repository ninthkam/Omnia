import { shapeRings } from '../geometry/curves';
import { blockRings } from '../geometry/levelTerrain';
import { areaContains } from '../geometry/polygon';
import { rectContains } from '../geometry/rect';
import { FLOW_SPEED, flowSpeedOf, groundKind } from '../model/surfaces';
import { elementBounds, isBlock, isShape } from '../model/terrain';
import { isRecording, newPath } from './paths';
import type { BlockElement, LevelElement, Rect, ShapeElement, Side, Surfaced, Vec } from '../model/types';

/**
 * The marks that tell special surfaces apart without relying on colour:
 * spikes round a kill floor, waves (or arrows along the current) in water,
 * cracks in breakable blocks, a broken outline on crumbling ones, springs
 * round a bumper and handholds on climbable ground. Each piece's marks are prepared once, measured from the
 * level's origin, and reused until the piece or the tile size changes.
 */

type Ground = BlockElement | ShapeElement;

/** An edge turning by more than this ends a run of marks, so they never cut across a corner. */
const CORNER = (35 * Math.PI) / 180;

const prepared = new WeakMap<LevelElement, { tile: number; path: Path2D }>();

/** `ctx` is what they are drawn to: SVG export makes its own, as it cannot use a prepared canvas path. */
export function surfaceMarks(ctx: CanvasRenderingContext2D, e: Ground, tile: number): Path2D {
  if (isRecording(ctx)) {
    const own = newPath(ctx);
    addMarks(own, e, tile);
    return own;
  }
  const was = prepared.get(e);
  if (was && was.tile === tile) return was.path;
  const path = new Path2D();
  addMarks(path, e, tile);
  prepared.set(e, { tile, path });
  return path;
}

function addMarks(p: Path2D, e: Ground, tile: number): void {
  switch (groundKind(e)) {
    case 'kill':
      return alongEdges(e, tile / 2, (a, b, out) => {
        p.moveTo(a.x, a.y);
        p.lineTo((a.x + b.x) / 2 + out.x * tile * 0.38, (a.y + b.y) / 2 + out.y * tile * 0.38);
        p.lineTo(b.x, b.y);
      });
    case 'bumper':
      return alongEdges(e, tile / 2, (a, b, out) => {
        const [x, y] = [out.x * tile * 0.34, out.y * tile * 0.34];
        p.moveTo(a.x, a.y);
        p.bezierCurveTo(a.x + x, a.y + y, b.x + x, b.y + y, b.x, b.y);
      });
    case 'crumbling':
      return alongEdges(e, tile / 2, (a, b) => {
        const at = (t: number) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
        const [from, to] = [at(0.18), at(0.82)];
        p.moveTo(from.x, from.y);
        p.lineTo(to.x, to.y);
      });
    case 'breakable':
      return overTiles(e, tile * 2, tile * 2, (x, y, odd) => crack(p, x, y, tile, odd));
    case 'climbable':
      return overTiles(e, tile, tile, (x, y) => handhold(p, x, y, tile));
    case 'water': {
      const { flow } = e as Surfaced;
      if (flow) {
        // The stronger the current, the closer together.
        const apart = Math.max(0.5, Math.min(1.4, (FLOW_SPEED.start / flowSpeedOf(e)) ** 0.4)) * tile;
        return evenly(e, apart * 3, apart * 2, (x, y) => arrow(p, x, y, tile, flow));
      }
      return evenly(e, tile * 3, tile * 1.5, (x, y) => wave(p, x - tile * 0.7, y, tile));
    }
  }
}

/** The rings round a piece, each with the side of it that is outside. */
function ringsAround(e: Ground): readonly (readonly Vec[])[] {
  return isBlock(e) ? blockRings(e) : shapeRings(e);
}

function holds(e: Ground, p: Vec): boolean {
  return isBlock(e) ? e.rects.some((r) => rectContains(r, p)) : areaContains(shapeRings(e), p);
}

/** Walks every edge in even steps of about `step`, starting afresh at corners. `out` points away from the ground. */
function alongEdges(e: Ground, step: number, mark: (a: Vec, b: Vec, out: Vec) => void): void {
  for (const ring of ringsAround(e)) {
    const points = ring.filter((p, i) => Math.hypot(p.x - ring[(i + 1) % ring.length]!.x, p.y - ring[(i + 1) % ring.length]!.y) > 1e-6);
    if (points.length < 3) continue;
    let way = 1;
    const [a, b] = [points[0]!, points[1]!];
    const n = { x: b.y - a.y, y: a.x - b.x };
    const length = Math.hypot(n.x, n.y);
    if (holds(e, { x: (a.x + b.x) / 2 + (n.x / length) * 0.01, y: (a.y + b.y) / 2 + (n.y / length) * 0.01 })) way = -1;
    for (const run of runsOf(points)) {
      const lengths = run.slice(1).map((q, i) => Math.hypot(q.x - run[i]!.x, q.y - run[i]!.y));
      const total = lengths.reduce((s, l) => s + l, 0);
      const count = Math.max(1, Math.round(total / step));
      let [i, before] = [0, 0];
      let from = run[0]!;
      for (let k = 1; k <= count; k++) {
        const at = (total * k) / count;
        while (i < lengths.length - 1 && before + lengths[i]! < at) before += lengths[i++]!;
        const t = Math.min(1, (at - before) / lengths[i]!);
        const to = { x: run[i]!.x + (run[i + 1]!.x - run[i]!.x) * t, y: run[i]!.y + (run[i + 1]!.y - run[i]!.y) * t };
        const long = Math.hypot(to.x - from.x, to.y - from.y);
        if (long > 1e-6) mark(from, to, { x: ((to.y - from.y) / long) * way, y: ((from.x - to.x) / long) * way });
        from = to;
      }
    }
  }
}

/** A ring cut at its corners into runs of points; one without corners is a single run that closes. */
function runsOf(ring: readonly Vec[]): Vec[][] {
  const n = ring.length;
  const at = (i: number) => ring[(i + n) % n]!;
  const corners = ring.flatMap((p, i) => {
    const [a, b] = [at(i - 1), at(i + 1)];
    const [ux, uy, vx, vy] = [p.x - a.x, p.y - a.y, b.x - p.x, b.y - p.y];
    return Math.abs(Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy)) > CORNER ? [i] : [];
  });
  const starts = corners.length ? corners : [0];
  return starts.map((s, k) => {
    const end = k + 1 < starts.length ? starts[k + 1]! : starts[0]! + n;
    return Array.from({ length: end - s + 1 }, (_, i) => at(s + i));
  });
}

/** Every cell of a loose pattern that a piece's box touches. The pattern starts at the level's origin, so pieces side by side share it. */
function overTiles(e: LevelElement, w: number, h: number, mark: (x: number, y: number, odd: boolean) => void): void {
  const b = elementBounds(e)!;
  for (let row = Math.floor(b.y / h); row * h < b.y + b.height; row++) {
    for (let col = Math.floor(b.x / w) - 1; col * w < b.x + b.width; col++) mark(col * w, row * h, (row & 1) === 1);
  }
}

/** Marks spread evenly over a piece's box, about `w` by `h` apart, every other row set between the ones above. */
function evenly(e: LevelElement, w: number, h: number, mark: (x: number, y: number) => void): void {
  const b = elementBounds(e)!;
  const rows = Math.max(1, Math.round(b.height / h));
  const cols = Math.max(1, Math.round(b.width / w));
  for (let row = 0; row < rows; row++) {
    const between = row % 2 === 1 && cols > 1;
    for (let col = 0; col < (between ? cols - 1 : cols); col++) mark(b.x + ((col + (between ? 1 : 0.5)) * b.width) / cols, b.y + ((row + 0.5) * b.height) / rows);
  }
}

function crack(p: Path2D, x: number, y: number, t: number, odd: boolean): void {
  const flip = odd ? -1 : 1;
  const [cx, cy] = [x + t, y + t];
  const line = (...at: [number, number][]) => at.forEach(([dx, dy], i) => (i === 0 ? p.moveTo(cx + dx * t * flip, cy + dy * t) : p.lineTo(cx + dx * t * flip, cy + dy * t)));
  line([-0.8, -0.7], [-0.35, -0.3], [-0.45, 0.05], [0.1, 0.3], [0, 0.75]);
  line([-0.35, -0.3], [0.2, -0.45], [0.45, -0.8]);
  line([0.1, 0.3], [0.6, 0.25], [0.85, 0.5]);
}

/** A small peak in the middle of a tile, pointing the way up. */
function handhold(p: Path2D, x: number, y: number, t: number): void {
  p.moveTo(x + t * 0.27, y + t * 0.61);
  p.lineTo(x + t * 0.5, y + t * 0.39);
  p.lineTo(x + t * 0.73, y + t * 0.61);
}

function wave(p: Path2D, x: number, y: number, t: number): void {
  p.moveTo(x, y);
  p.quadraticCurveTo(x + t * 0.35, y - t * 0.28, x + t * 0.7, y);
  p.quadraticCurveTo(x + t * 1.05, y + t * 0.28, x + t * 1.4, y);
}

const TURN: Record<Side, readonly [number, number]> = { e: [1, 0], w: [-1, 0], n: [0, -1], s: [0, 1] };

function arrow(p: Path2D, x: number, y: number, t: number, flow: Side): void {
  const [ux, uy] = TURN[flow];
  const at = (along: number, across: number): [number, number] => [x + (ux * along - uy * across) * t, y + (uy * along + ux * across) * t];
  p.moveTo(...at(-0.55, 0));
  p.lineTo(...at(0.55, 0));
  p.moveTo(...at(0.2, -0.3));
  p.lineTo(...at(0.55, 0));
  p.lineTo(...at(0.2, 0.3));
}

export function isGround(e: LevelElement): e is Ground {
  return isBlock(e) || isShape(e);
}

/** Clip area: everything but some ground. The ground runs clockwise, so a box running the other way cancels it out. */
export function addAllAround(p: Path2D, r: Rect): void {
  p.moveTo(r.x, r.y);
  p.lineTo(r.x, r.y + r.height);
  p.lineTo(r.x + r.width, r.y + r.height);
  p.lineTo(r.x + r.width, r.y);
  p.lineTo(r.x, r.y);
}

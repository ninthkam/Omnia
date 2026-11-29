import type { Rect, Vec } from '../model/types';

/**
 * Fuses a room's rectangle parts into outline loops.
 *
 * Method: the distinct x and y edges of all parts cut the room's area into a
 * small grid of cells; a cell is inside if any part covers it. Every cell side
 * between an inside cell and an outside cell is a piece of wall. The pieces
 * are joined into closed loops and straight runs are merged.
 *
 * Loops run clockwise on screen (y down) around solid area, so holes come out
 * counter-clockwise. Where two parts touch only at a corner, the loops are
 * kept separate.
 *
 * Each edge remembers which part side it lies on (`sources`), so doors can
 * later attach to "this side of this part" and follow when parts change.
 *
 * This module only knows rectangles. When new part shapes arrive, this is the
 * piece to replace with a general polygon union.
 */

export type Side = 'n' | 'e' | 's' | 'w';

export interface OutlineSource {
  partId: string;
  side: Side;
  /** Span along the edge, in map units (x for n/s edges, y for e/w edges). */
  from: number;
  to: number;
}

export interface OutlineEdge {
  a: Vec;
  b: Vec;
  side: Side;
  sources: OutlineSource[];
}

export interface OutlineLoop {
  /** Corner points in order; the loop closes from the last back to the first. */
  points: Vec[];
  edges: OutlineEdge[];
  hole: boolean;
}

export interface Outline {
  loops: OutlineLoop[];
}

export interface IdRect extends Rect {
  id: string;
}

export function fuseRects(parts: readonly IdRect[]): Outline {
  const rects = parts.filter((r) => r.width > 0 && r.height > 0);
  if (rects.length === 0) return { loops: [] };

  const xs = uniqueSorted(rects.flatMap((r) => [r.x, r.x + r.width]));
  const ys = uniqueSorted(rects.flatMap((r) => [r.y, r.y + r.height]));
  const nx = xs.length - 1;
  const ny = ys.length - 1;
  const xi = new Map(xs.map((v, i) => [v, i]));
  const yi = new Map(ys.map((v, i) => [v, i]));

  // Which part (first one wins) covers each cell; -1 = outside.
  const owner = new Int32Array(nx * ny).fill(-1);
  rects.forEach((r, k) => {
    const i0 = xi.get(r.x)!;
    const i1 = xi.get(r.x + r.width)!;
    const j0 = yi.get(r.y)!;
    const j1 = yi.get(r.y + r.height)!;
    for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) if (owner[j * nx + i] === -1) owner[j * nx + i] = k;
  });
  const inside = (i: number, j: number) => i >= 0 && j >= 0 && i < nx && j < ny && owner[j * nx + i]! >= 0;

  /** The part whose `side` lies along this cell side (a covering part with that exact edge). */
  const sourceFor = (i: number, j: number, side: Side): string => {
    for (const r of rects) {
      const covers = r.x <= xs[i]! && r.x + r.width >= xs[i + 1]! && r.y <= ys[j]! && r.y + r.height >= ys[j + 1]!;
      if (!covers) continue;
      if (side === 'n' && r.y === ys[j]) return r.id;
      if (side === 's' && r.y + r.height === ys[j + 1]) return r.id;
      if (side === 'w' && r.x === xs[i]) return r.id;
      if (side === 'e' && r.x + r.width === xs[i + 1]) return r.id;
    }
    return rects[owner[j * nx + i]!]!.id;
  };

  // Unit wall pieces, clockwise around each inside cell.
  interface Piece {
    a: Vec;
    b: Vec;
    side: Side;
    partId: string;
    used: boolean;
  }
  const pieces: Piece[] = [];
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      if (!inside(i, j)) continue;
      const x0 = xs[i]!;
      const x1 = xs[i + 1]!;
      const y0 = ys[j]!;
      const y1 = ys[j + 1]!;
      if (!inside(i, j - 1)) pieces.push({ a: { x: x0, y: y0 }, b: { x: x1, y: y0 }, side: 'n', partId: sourceFor(i, j, 'n'), used: false });
      if (!inside(i + 1, j)) pieces.push({ a: { x: x1, y: y0 }, b: { x: x1, y: y1 }, side: 'e', partId: sourceFor(i, j, 'e'), used: false });
      if (!inside(i, j + 1)) pieces.push({ a: { x: x1, y: y1 }, b: { x: x0, y: y1 }, side: 's', partId: sourceFor(i, j, 's'), used: false });
      if (!inside(i - 1, j)) pieces.push({ a: { x: x0, y: y1 }, b: { x: x0, y: y0 }, side: 'w', partId: sourceFor(i, j, 'w'), used: false });
    }
  }

  const byStart = new Map<string, Piece[]>();
  for (const p of pieces) {
    const k = key(p.a);
    const list = byStart.get(k);
    if (list) list.push(p);
    else byStart.set(k, [p]);
  }

  const loops: OutlineLoop[] = [];
  for (const first of pieces) {
    if (first.used) continue;
    const chain: Piece[] = [];
    let cur: Piece = first;
    for (;;) {
      cur.used = true;
      chain.push(cur);
      const next = pickNext(cur, byStart.get(key(cur.b)) ?? []);
      if (!next) break;
      cur = next;
    }
    loops.push(buildLoop(chain));
  }
  return { loops };
}

/**
 * At a corner where two loops touch, prefer turning right (clockwise), then
 * straight on, then left, so loops that only touch at a corner stay apart.
 */
function pickNext<T extends { a: Vec; b: Vec; used: boolean }>(cur: T, candidates: T[]): T | null {
  const dx = Math.sign(cur.b.x - cur.a.x);
  const dy = Math.sign(cur.b.y - cur.a.y);
  let best: T | null = null;
  let bestScore = -Infinity;
  for (const c of candidates) {
    if (c.used) continue;
    const ex = Math.sign(c.b.x - c.a.x);
    const ey = Math.sign(c.b.y - c.a.y);
    const cross = dx * ey - dy * ex; // > 0: right turn on screen (y down)
    const dot = dx * ex + dy * ey;
    const score = cross > 0 ? 2 : dot > 0 ? 1 : cross < 0 ? 0 : -1;
    if (score > bestScore) {
      best = c;
      bestScore = score;
    }
  }
  return best;
}

function buildLoop(chain: { a: Vec; b: Vec; side: Side; partId: string }[]): OutlineLoop {
  // Merge consecutive pieces along the same side into one edge.
  const edges: OutlineEdge[] = [];
  for (const p of chain) {
    const last = edges.at(-1);
    const along = p.side === 'n' || p.side === 's' ? 'x' : 'y';
    const span = { from: Math.min(p.a[along], p.b[along]), to: Math.max(p.a[along], p.b[along]) };
    if (last && last.side === p.side && last.b.x === p.a.x && last.b.y === p.a.y) {
      last.b = p.b;
      addSource(last.sources, { partId: p.partId, side: p.side, ...span });
    } else {
      edges.push({ a: p.a, b: p.b, side: p.side, sources: [{ partId: p.partId, side: p.side, ...span }] });
    }
  }
  // The chain may start part-way along a straight run: join the last edge onto the first.
  if (edges.length > 1) {
    const first = edges[0]!;
    const last = edges.at(-1)!;
    if (first.side === last.side && last.b.x === first.a.x && last.b.y === first.a.y) {
      first.a = last.a;
      for (const s of last.sources) addSource(first.sources, s);
      edges.pop();
    }
  }
  const points = edges.map((e) => e.a);
  return { points, edges, hole: signedArea(points) < 0 };
}

function addSource(list: OutlineSource[], s: OutlineSource): void {
  const same = list.find((o) => o.partId === s.partId && o.side === s.side && (o.to === s.from || o.from === s.to));
  if (same) {
    same.from = Math.min(same.from, s.from);
    same.to = Math.max(same.to, s.to);
  } else {
    list.push({ ...s });
  }
}

/** Positive for clockwise loops on screen (y down). */
export function signedArea(points: Vec[]): number {
  let a = 0;
  for (let i = 0; i < points.length; i++) {
    const p = points[i]!;
    const q = points[(i + 1) % points.length]!;
    a += p.x * q.y - q.x * p.y;
  }
  return a / 2;
}

/** Even-odd point test against all loops (used by tests and hit-testing). */
export function outlineContains(outline: Outline, x: number, y: number): boolean {
  let inside = false;
  for (const loop of outline.loops) {
    const pts = loop.points;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const a = pts[i]!;
      const b = pts[j]!;
      if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
    }
  }
  return inside;
}

function uniqueSorted(values: number[]): number[] {
  return [...new Set(values)].sort((a, b) => a - b);
}

function key(p: Vec): string {
  return `${p.x},${p.y}`;
}

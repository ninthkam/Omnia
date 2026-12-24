import { roomBounds } from '../../model/rooms';
import { combineRects } from '../../geometry/rectRegion';
import { roomRects } from '../../geometry/levelTerrain';
import type { Rect, Vec } from '../../model/types';
import type { LevelFrame, ToolHost } from '../tool';

/** A tile, by column and row from the level's origin. */
export interface Tile {
  col: number;
  row: number;
}

/** Rounding slack, in tiles. */
const SLACK = 1e-6;

/** Whether a gesture ignores the tiles: the Tiles / Freehand toggle, swapped while Mod is held. */
export function drawsFree(host: Pick<ToolHost, 'editor'>, mod: boolean): boolean {
  return host.editor.freehand !== mod;
}

/** The box between two points. */
export function boxBetween(a: Vec, b: Vec): Rect {
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(a.x - b.x), height: Math.abs(a.y - b.y) };
}

export function toLocal(f: LevelFrame, world: Vec): Vec {
  return { x: world.x - f.origin.x, y: world.y - f.origin.y };
}

export function toWorldRect(f: Pick<LevelFrame, 'origin'>, r: Rect): Rect {
  return { ...r, x: r.x + f.origin.x, y: r.y + f.origin.y };
}

/** The room's box, measured from the level's origin. */
export function localBounds(f: LevelFrame): Rect {
  const b = roomBounds(f.room) ?? { x: f.origin.x, y: f.origin.y, width: 0, height: 0 };
  return { ...b, x: b.x - f.origin.x, y: b.y - f.origin.y };
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** The tile under a map point, kept to the tiles the room's box covers. */
export function tileAt(f: LevelFrame, world: Vec): Tile {
  const p = toLocal(f, world);
  const b = localBounds(f);
  const { tile } = f;
  const first = (v: number) => Math.floor(v / tile + SLACK);
  const last = (v: number) => Math.ceil(v / tile - SLACK) - 1;
  return {
    col: clamp(Math.floor(p.x / tile), first(b.x), last(b.x + b.width)),
    row: clamp(Math.floor(p.y / tile), first(b.y), last(b.y + b.height)),
  };
}

/** The box covering two tiles and everything between them. */
export function boxOf(f: LevelFrame, a: Tile, b: Tile): Rect {
  const col = Math.min(a.col, b.col);
  const row = Math.min(a.row, b.row);
  return {
    x: col * f.tile,
    y: row * f.tile,
    width: (Math.abs(a.col - b.col) + 1) * f.tile,
    height: (Math.abs(a.row - b.row) + 1) * f.tile,
  };
}

/** A map point moved to the nearest crossing of tile lines, inside the room's box. Measured from the level's origin. */
export function snapCorner(f: LevelFrame, world: Vec): Vec {
  const p = toLocal(f, world);
  const b = localBounds(f);
  const near = (v: number) => Math.round(v / f.tile) * f.tile;
  return { x: clamp(near(p.x), b.x, b.x + b.width), y: clamp(near(p.y), b.y, b.y + b.height) };
}

/** Where a dragged point lands: on the nearest crossing of tile lines, or anywhere in the room's box when `free`. */
export function placePoint(f: LevelFrame, world: Vec, free: boolean): Vec {
  if (!free) return snapCorner(f, world);
  const p = toLocal(f, world);
  const b = localBounds(f);
  return { x: clamp(p.x, b.x, b.x + b.width), y: clamp(p.y, b.y, b.y + b.height) };
}

/**
 * Where a dragged thing's middle lands when it is its corner, `by` away, that
 * keeps to the tile lines. The whole thing stays in the room's box, unless
 * `kept` is false: then it goes wherever the pointer does.
 */
export function placeBy(f: LevelFrame, world: Vec, by: Vec, free: boolean, kept = true): Vec {
  const p = toLocal(f, world);
  const b = localBounds(f);
  const one = (v: number, off: number, from: number, size: number) => {
    const at = free ? v : Math.round((v - off) / f.tile) * f.tile + off;
    return kept ? Math.max(from + off, Math.min(from + size - off, at)) : at;
  };
  return { x: one(p.x, by.x, b.x, b.width), y: one(p.y, by.y, b.y, b.height) };
}

/** The part of some boxes that is inside the room. */
export function trimToRoom(f: LevelFrame, rects: readonly Rect[]): Rect[] {
  return combineRects(rects, { within: roomRects(f.room.parts, f.origin) });
}

/** The tiles a freehand stroke has passed over. */
export class TileStroke {
  private rows = new Map<number, Set<number>>();
  private at: Tile;

  constructor(start: Tile) {
    this.at = start;
    this.add(start);
  }

  /** Continues to a tile, filling the ones between so a fast stroke has no gaps. */
  to(t: Tile): void {
    const { col, row } = this.at;
    const dc = t.col - col;
    const dr = t.row - row;
    const n = Math.max(Math.abs(dc), Math.abs(dr));
    for (let i = 1; i <= n; i++) this.add({ col: Math.round(col + (dc * i) / n), row: Math.round(row + (dr * i) / n) });
    this.at = t;
  }

  /** The stroke as boxes: one for each run of tiles along a row. */
  rects(tile: number): Rect[] {
    const out: Rect[] = [];
    for (const [row, set] of this.rows) {
      const cols = [...set].sort((a, b) => a - b);
      let from = cols[0]!;
      cols.forEach((c, i) => {
        if (cols[i + 1] === c + 1) return;
        out.push({ x: from * tile, y: row * tile, width: (c + 1 - from) * tile, height: tile });
        from = cols[i + 1] ?? from;
      });
    }
    return out;
  }

  private add(t: Tile): void {
    let set = this.rows.get(t.row);
    if (!set) this.rows.set(t.row, (set = new Set()));
    set.add(t.col);
  }
}

/** The box dragged out for a trigger area or a camera zone: whole tiles, or from point to point with Freehand on. */
export function areaFrom(f: LevelFrame, from: Vec, to: Vec, free: boolean): Rect {
  return free ? boxBetween(placePoint(f, from, true), placePoint(f, to, true)) : boxOf(f, tileAt(f, from), tileAt(f, to));
}

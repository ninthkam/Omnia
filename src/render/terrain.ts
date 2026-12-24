import { edgeDots } from '../geometry/pointHandles';
import { clockwise } from '../geometry/polygon';
import { blockRings, outsideElements } from '../geometry/levelTerrain';
import { HANDLE_SIZE, handlePoints, type HandleId } from '../geometry/handles';
import { isBlock, isPlatform, isShape } from '../model/terrain';
import type { LevelElement, PlatformElement, Rect, Vec } from '../model/types';
import { worldToScreen } from '../view/camera';
import { mixColor } from './color';
import type { LevelScene } from './level';
import { newPath } from './paths';
import type { LevelIndex } from '../editor/levelIndex';
import { themedRoomColors } from './rooms';

/**
 * Draws terrain. All solid pieces go into one path: its edge is stroked and
 * then covered by the fill, so pieces that touch look like one mass with a
 * single edge round it. What is outside the room is hatched in the warning
 * colour.
 */
export interface TerrainScene {
  terrain: LevelIndex;
  elementSelection: ReadonlySet<string>;
  elementHandles: { bounds: Rect; only?: readonly HandleId[] } | null;
  /** The points of the one selected shape, measured from the level's origin. */
  shapePoints: { points: readonly Vec[]; selected: ReadonlySet<number>; dots: boolean } | null;
}

type Scene = LevelScene & TerrainScene;

/** Screen px between hatch lines outside the room. */
const HATCH_PX = 9;

/** `inside` is the room's shape on screen; `color` the room's colour. Returns how many elements were drawn. */
export function drawTerrain(ctx: CanvasRenderingContext2D, s: Scene, view: Rect, inside: Path2D, addRoom: (p: Path2D) => void, color: string): number {
  const visible = s.terrain.elementsIn({ ...view, x: view.x - s.origin.x, y: view.y - s.origin.y });
  if (visible.length === 0) return 0;
  const look = s.theme.level;
  const edge = themedRoomColors(s.theme, color).stroke;
  const solid = mixColor(s.theme.canvas.background, color, look.solidMix);
  const ground = groundPath(ctx, s, visible);
  const platforms = visible.filter(isPlatform);

  ctx.save();
  ctx.clip(inside, 'evenodd');
  drawGround(ctx, s, ground, solid, edge);
  drawPlatforms(ctx, s, platforms, mixColor(edge, s.theme.level.platformTint, 0.55));
  ctx.restore();

  const outside = new Set(outsideElements(s.room));
  const out = visible.filter((e) => outside.has(e));
  if (out.length > 0) {
    const warn = s.theme.overlap.color;
    ctx.save();
    const beyond = newPath(ctx);
    beyond.rect(0, 0, s.width, s.height);
    addRoom(beyond);
    ctx.clip(beyond, 'evenodd');
    const shapes = groundPath(ctx, s, out);
    drawGround(ctx, s, shapes, mixColor(s.theme.canvas.background, warn, 0.18), warn);
    drawPlatforms(ctx, s, out.filter(isPlatform), warn);
    ctx.clip(shapes, 'nonzero');
    drawHatch(ctx, s, warn);
    ctx.restore();
  }
  return visible.length;
}

/** Outlines of the selected pieces, and the resize handles. */
export function drawTerrainSelection(ctx: CanvasRenderingContext2D, s: Scene): void {
  const { theme } = s;
  ctx.globalAlpha = 1;
  if (s.elementSelection.size > 0) {
    const p = newPath(ctx);
    for (const id of s.elementSelection) {
      const e = s.terrain.element(id);
      if (e) addOutlineOf(p, s, e);
    }
    ctx.lineJoin = 'miter';
    ctx.strokeStyle = theme.canvas.background;
    ctx.lineWidth = 4;
    ctx.stroke(p);
    ctx.strokeStyle = theme.selection.color;
    ctx.lineWidth = 1.5;
    ctx.stroke(p);
  }
  drawShapePoints(ctx, s);
  if (s.elementHandles) {
    const at = worldToScreen(s.camera, s.elementHandles.bounds);
    const r = { x: at.x, y: at.y, width: s.elementHandles.bounds.width * s.camera.zoom, height: s.elementHandles.bounds.height * s.camera.zoom };
    const half = HANDLE_SIZE / 2;
    ctx.fillStyle = theme.selection.handleFill;
    ctx.strokeStyle = theme.selection.color;
    ctx.lineWidth = 1.5;
    for (const h of handlePoints(r, false, s.elementHandles.only)) {
      ctx.fillRect(h.x - half, h.y - half, HANDLE_SIZE, HANDLE_SIZE);
      ctx.strokeRect(h.x - half, h.y - half, HANDLE_SIZE, HANDLE_SIZE);
    }
  }
}

/** The points of a shape (filled when selected) and the smaller dots that add one. */
function drawShapePoints(ctx: CanvasRenderingContext2D, s: Scene): void {
  if (!s.shapePoints) return;
  const { selection } = s.theme;
  const at = s.shapePoints.points.map((v) => worldToScreen(s.camera, { x: v.x + s.origin.x, y: v.y + s.origin.y }));
  const circle = (p: Vec, r: number, fill: string, edge: string) => {
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.strokeStyle = edge;
    ctx.lineWidth = 1.5;
    ctx.fill();
    ctx.stroke();
  };
  if (s.shapePoints.dots) for (const d of edgeDots(at)) circle(d, 3, selection.color, selection.handleFill);
  at.forEach((p, i) => {
    const on = s.shapePoints!.selected.has(i);
    if (on) circle(p, 7, selection.handleFill, selection.color);
    circle(p, on ? 4 : 5, on ? selection.color : selection.handleFill, selection.color);
  });
}

/** The tile a tool would act on. */
export function drawHoverTile(ctx: CanvasRenderingContext2D, s: LevelScene, tile: Rect): void {
  const r = toScreen(s, tile);
  ctx.fillStyle = s.theme.cursor.color;
  ctx.globalAlpha = 0.18;
  ctx.fillRect(r.x, r.y, r.width, r.height);
  ctx.globalAlpha = 1;
  ctx.strokeStyle = s.theme.cursor.color;
  ctx.lineWidth = 1;
  ctx.strokeRect(r.x + 0.5, r.y + 0.5, r.width - 1, r.height - 1);
}

/** Thickness of platforms on screen: a share of a tile, never too thin to see. */
export function platformPx(s: Pick<LevelScene, 'theme' | 'tile' | 'camera'>): number {
  return Math.max(3, s.tile * s.camera.zoom * s.theme.level.platformThickness);
}

function groundPath(ctx: CanvasRenderingContext2D, s: LevelScene, elements: readonly LevelElement[]): Path2D {
  const p = newPath(ctx);
  // Every shape runs clockwise, so overlapping pieces never cancel out.
  for (const e of elements) {
    if (isBlock(e)) {
      for (const r of e.rects) {
        const b = toScreen(s, { ...r, x: r.x + s.origin.x, y: r.y + s.origin.y });
        p.rect(b.x, b.y, b.width, b.height);
      }
    } else if (isShape(e)) addPolygon(p, s, clockwise(e.points));
  }
  return p;
}

function drawGround(ctx: CanvasRenderingContext2D, s: LevelScene, path: Path2D, fill: string, edge: string): void {
  const w = s.theme.level.solidEdge;
  const { glow } = s.theme.room;
  ctx.lineJoin = 'round'; // sharp corners of slopes would stick out past the ground beside them
  ctx.setLineDash([]);
  ctx.strokeStyle = edge;
  if (glow) {
    ctx.globalAlpha = glow.opacity;
    ctx.lineWidth = w * 2 + glow.width;
    ctx.stroke(path);
  }
  ctx.globalAlpha = 1;
  ctx.lineWidth = w * 2;
  ctx.stroke(path);
  ctx.fillStyle = fill;
  ctx.fill(path, 'nonzero');
}

/** A solid top to stand on, with a broken line under it: you can come up through it. */
function drawPlatforms(ctx: CanvasRenderingContext2D, s: LevelScene, platforms: readonly PlatformElement[], color: string): void {
  if (platforms.length === 0) return;
  const thick = platformPx(s);
  const top = Math.max(2, thick * 0.55);
  ctx.globalAlpha = 1;
  ctx.fillStyle = color;
  const p = newPath(ctx);
  for (const e of platforms) {
    const r = platformRect(s, e);
    p.rect(r.x, r.y, r.width, top);
    const step = Math.max(6, (s.tile * s.camera.zoom) / 2);
    for (let x = r.x; x < r.x + r.width - 1; x += step) p.rect(x, r.y + top, Math.min(step * 0.35, r.x + r.width - x), thick - top);
  }
  ctx.fill(p);
}

function drawHatch(ctx: CanvasRenderingContext2D, s: LevelScene, color: string): void {
  const p = newPath(ctx);
  for (let x = -s.height; x < s.width; x += HATCH_PX) {
    p.moveTo(x, s.height);
    p.lineTo(x + s.height, 0);
  }
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  ctx.globalAlpha = 0.7;
  ctx.stroke(p);
  ctx.globalAlpha = 1;
}

function addOutlineOf(p: Path2D, s: LevelScene, e: LevelElement): void {
  if (isBlock(e)) {
    for (const ring of blockRings(e)) addPolygon(p, s, ring);
  } else if (isShape(e)) addPolygon(p, s, e.points);
  else if (isPlatform(e)) {
    const r = platformRect(s, e);
    p.rect(r.x, r.y, r.width, r.height);
  }
}

function addPolygon(p: Path2D, s: LevelScene, points: readonly Vec[]): void {
  const at = points.map((v) => pixel(s, { x: v.x + s.origin.x, y: v.y + s.origin.y }));
  // Runs over the first edge again instead of using closePath, which gets
  // slower with every shape already in the path (10 ms a frame at 1,000 slopes).
  [...at, at[0]!, at[1]!].forEach((q, i) => (i === 0 ? p.moveTo(q.x, q.y) : p.lineTo(q.x, q.y)));
}

function platformRect(s: LevelScene, e: PlatformElement): Rect {
  const a = pixel(s, { x: e.x + s.origin.x, y: e.y + s.origin.y });
  const b = pixel(s, { x: e.x + e.width + s.origin.x, y: e.y + s.origin.y });
  return { x: a.x, y: a.y, width: b.x - a.x, height: platformPx(s) };
}

/** Screen box with its edges on device pixels, so boxes that touch meet exactly. */
function toScreen(s: LevelScene, r: Rect): Rect {
  const a = pixel(s, r);
  const b = pixel(s, { x: r.x + r.width, y: r.y + r.height });
  return { x: a.x, y: a.y, width: b.x - a.x, height: b.y - a.y };
}

function pixel(s: LevelScene, world: Vec): Vec {
  const p = worldToScreen(s.camera, world);
  return { x: Math.round(p.x * s.dpr) / s.dpr, y: Math.round(p.y * s.dpr) / s.dpr };
}

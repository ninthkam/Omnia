import { edgeCurves, runningClockwise } from '../geometry/curves';
import { edgeDots, shownPoints } from '../geometry/pointHandles';
import { blockRings } from '../geometry/levelTerrain';
import { HANDLE_SIZE, handlePoints, type HandleId } from '../geometry/handles';
import { groundKind, SURFACE_ORDER, type GroundKind } from '../model/surfaces';
import { beatPlace, isCallout, isMarkup, isRoute } from '../model/markup';
import { isWire } from '../model/logic';
import { bodyBox, isMoving } from '../model/moving';
import type { PointedElement } from '../model/points';
import { isBlock, isPlatform, isShape, isTerrain, ringsOf } from '../model/terrain';
import type { ArcElement, BlockElement, CalloutElement, LevelElement, PlatformElement, Rect, ShapeElement, ShapePoint, SurfaceKind, Vec } from '../model/types';
import type { Verdict } from '../play/jumps';
import { worldToScreen } from '../view/camera';
import { mixColor } from './color';
import type { LevelScene } from './level';
import { lessHoles } from './holes';
import { newPath } from './paths';
import type { Piece } from '../play/pieces';
import type { LevelIndex } from '../editor/levelIndex';
import { themedRoomColors } from './rooms';
import { addAllAround, isGround, surfaceMarks } from './surfaces';
import { beatRadius } from './markup';

/**
 * Draws terrain. All pieces of one type go into one path: its edge is stroked
 * and then covered by the fill, so pieces that touch look like one mass with a
 * single edge round it. What is outside the room is hatched in the warning
 * colour.
 */
export interface TerrainScene {
  /** Everything in the level, items and figures too. */
  terrain: LevelIndex;
  elementSelection: ReadonlySet<string>;
  elementHandles: { bounds: Rect; only?: readonly HandleId[] } | null;
  /** The one selected shape, path or arrow, whose points are shown. */
  shapePoints: { shape: PointedElement; selected: ReadonlySet<number>; dots: boolean } | null;
  /** The beat being edited. */
  selectedBeat: string | null;
  /** The callout whose text is being typed, as typed so far. */
  calloutTyping: CalloutElement | null;
  /** What came of checking a jump arc, or null if that is not known yet. Not for pictures. */
  jumpCheck?: (e: ArcElement) => Verdict | null;
  /** While playing: ground that is shaking or gone, by its id. */
  changed?: ReadonlyMap<string, Piece>;
}

type Scene = LevelScene & TerrainScene;

/** Screen px between hatch lines outside the room. */
const HATCH_PX = 9;

/** `inside` is the room's shape on screen; `color` the room's colour. */
export function drawTerrain(ctx: CanvasRenderingContext2D, s: Scene, visible: readonly LevelElement[], outside: ReadonlySet<LevelElement>, inside: Path2D, addRoom: (p: Path2D) => void, color: string): void {
  if (!visible.some(isTerrain)) return;
  const look = s.theme.level;
  const { background } = s.theme.canvas;
  const edge = themedRoomColors(s.theme, color).stroke;
  const ground = new Map<GroundKind, Ground[]>();
  const platforms = new Map<GroundKind, PlatformElement[]>();
  const gone: Ground[] = [];
  for (const e of visible) {
    const piece = s.changed?.get(e.id);
    // What changed is drawn on its own (see pieces.ts), and leaves a hole in what is behind it.
    if (piece) {
      if (piece.gone && isGround(e)) gone.push(e);
    } else if (isGround(e)) add(ground, groundKind(e), e);
    else if (isPlatform(e)) add(platforms, groundKind(e), e);
  }
  if (gone.length > 0) for (const [kind, list] of ground) if (kind !== 'water') ground.set(kind, list.flatMap((e) => lessHoles(e, gone)));

  ctx.save();
  ctx.clip(inside, 'evenodd');
  const marked = s.tile * s.camera.zoom >= MARKS_FROM_PX;
  for (const kind of SURFACE_ORDER) {
    // Spikes and springs go under solid ground, so ones along a wall do not poke into it.
    if (kind === 'solid' && marked) for (const k of ['kill', 'bumper'] as const) drawEdgeMarks(ctx, s, k, ground.get(k) ?? []);
    const pieces = ground.get(kind);
    if (!pieces) continue;
    const path = groundPath(newPath(ctx), s, pieces);
    if (kind === 'solid') drawGround(ctx, s, path, mixColor(background, color, look.solidMix), edge);
    else drawSurface(ctx, s, kind, pieces, path, marked);
  }
  for (const [kind, list] of platforms) {
    const own = kind === 'solid' ? edge : look.surfaces[kind].color;
    drawPlatforms(ctx, s, list, mixColor(own, look.platformTint, kind === 'solid' ? 0.55 : 0.2), kind);
  }
  ctx.restore();

  const out = visible.filter((e) => outside.has(e) && isTerrain(e));
  if (out.length === 0) return;
  const warn = s.theme.overlap.color;
  ctx.save();
  const beyond = newPath(ctx);
  beyond.rect(0, 0, s.width, s.height);
  addRoom(beyond);
  ctx.clip(beyond, 'evenodd');
  const shapes = groundPath(newPath(ctx), s, out);
  drawGround(ctx, s, shapes, mixColor(background, warn, 0.18), warn);
  drawPlatforms(ctx, s, out.filter(isPlatform), warn);
  ctx.clip(shapes, 'nonzero');
  drawHatch(ctx, s, warn);
  ctx.restore();
}

type Ground = BlockElement | ShapeElement;

/** Tiles smaller than this on screen show surfaces by colour alone. */
const MARKS_FROM_PX = 7;

function add<T>(groups: Map<GroundKind, T[]>, kind: GroundKind, e: T): void {
  const list = groups.get(kind);
  if (list) list.push(e);
  else groups.set(kind, [e]);
}

/** Runs `draw` with the marks of each piece in place; lines keep their width on screen. */
function withMarks(ctx: CanvasRenderingContext2D, s: Scene, pieces: readonly Ground[], width: number, draw: (p: Path2D) => void): void {
  const { camera, origin, dpr } = s;
  const k = camera.zoom * dpr;
  ctx.save();
  ctx.setTransform(k, 0, 0, k, (origin.x - camera.x) * k, (origin.y - camera.y) * k);
  ctx.lineWidth = width / camera.zoom;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const e of pieces) draw(surfaceMarks(ctx, e, s.tile));
  ctx.restore();
}

function drawEdgeMarks(ctx: CanvasRenderingContext2D, s: Scene, kind: SurfaceKind, pieces: readonly Ground[]): void {
  if (pieces.length === 0) return;
  ctx.globalAlpha = 1;
  ctx.fillStyle = s.theme.level.surfaces[kind].color;
  withMarks(ctx, s, pieces, 1, (p) => ctx.fill(p));
}

/** Ground of a special kind: its colour, and the marks that go inside it or round it. */
function drawSurface(ctx: CanvasRenderingContext2D, s: Scene, kind: SurfaceKind, pieces: readonly Ground[], path: Path2D, marked: boolean): void {
  const look = s.theme.level;
  const { color, mix, opacity, mark = color } = look.surfaces[kind];
  const fill = mixColor(s.theme.canvas.background, color, mix);
  ctx.strokeStyle = color;
  if (kind === 'water') {
    // See-through, so its edge line is kept outside it instead of being covered by the fill.
    ctx.globalAlpha = opacity;
    ctx.fillStyle = fill;
    ctx.fill(path, 'nonzero');
    ctx.globalAlpha = 0.75;
    ctx.save();
    const around = newPath(ctx);
    addAllAround(around, { x: -10, y: -10, width: s.width + 20, height: s.height + 20 });
    around.addPath(path);
    ctx.clip(around, 'nonzero');
    ctx.lineWidth = look.solidEdge * 2;
    ctx.stroke(path);
    ctx.restore();
  } else if (kind === 'crumbling' && marked) {
    ctx.globalAlpha = 1;
    withMarks(ctx, s, pieces, look.solidEdge * 2 + 1, (p) => ctx.stroke(p));
    ctx.fillStyle = fill;
    ctx.fill(path, 'nonzero');
  } else drawGround(ctx, s, path, fill, color, false);
  if (!marked || (kind !== 'water' && kind !== 'breakable' && kind !== 'climbable')) return;
  ctx.save();
  ctx.clip(path, 'nonzero');
  ctx.globalAlpha = kind === 'water' ? 0.55 : 0.85;
  ctx.strokeStyle = mark;
  withMarks(ctx, s, pieces, 1.4, (p) => ctx.stroke(p));
  ctx.restore();
}

/** Outlines of the selected pieces, and the resize handles. */
export function drawTerrainSelection(ctx: CanvasRenderingContext2D, s: Scene, visible: readonly LevelElement[]): void {
  const { theme } = s;
  ctx.globalAlpha = 1;
  if (s.elementSelection.size > 0) {
    const p = newPath(ctx);
    for (const e of visible) if (s.elementSelection.has(e.id)) addOutlineOf(p, s, e);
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

/** The points of a shape, path or arrow (round for rounded ones, square for sharp ones, filled when selected) and the smaller dots that add one. */
function drawShapePoints(ctx: CanvasRenderingContext2D, s: Scene): void {
  if (!s.shapePoints) return;
  const { selection } = s.theme;
  const { shape } = s.shapePoints;
  const place = (v: Vec) => worldToScreen(s.camera, { x: v.x + s.origin.x, y: v.y + s.origin.y });
  // Under a beat, a press takes the beat, so its number stays in sight.
  const reach = isRoute(shape) ? beatRadius(s.tile * s.camera.zoom) / s.camera.zoom : 0;
  const beats = isRoute(shape) ? shape.beats.map((b) => beatPlace(shape, b)) : [];
  const free = (v: Vec) => !beats.some((b) => Math.hypot(b.x - v.x, b.y - v.y) <= reach);
  const mark = (v: Vec, r: number, fill: string, edge: string, round = true) => {
    const p = place(v);
    ctx.beginPath();
    if (round) ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    else ctx.rect(p.x - r * 0.9, p.y - r * 0.9, r * 1.8, r * 1.8);
    ctx.fillStyle = fill;
    ctx.strokeStyle = edge;
    ctx.lineWidth = 1.5;
    ctx.fill();
    ctx.stroke();
  };
  if (s.shapePoints.dots) for (const d of edgeDots(shape, s.camera.zoom).filter(free)) mark(d, 3, selection.color, selection.handleFill);
  shownPoints(shape).forEach((p, i) => {
    if (!free(p)) return;
    const on = s.shapePoints!.selected.has(i);
    if (on) mark(p, 7, selection.handleFill, selection.color, !!p.smooth);
    mark(p, on ? 4 : 5, on ? selection.color : selection.handleFill, selection.color, !!p.smooth);
  });
}

/** The line being drawn by hand. One that `closes` is ground, faintly filled as it will be when the pointer is let go; the other kind is a route. */
export function drawInk(ctx: CanvasRenderingContext2D, s: LevelScene, ink: readonly Vec[], color: string, closes: boolean): void {
  if (ink.length < 2) return;
  const at = ink.map((v) => worldToScreen(s.camera, v));
  const p = newPath(ctx);
  at.forEach((q, i) => (i === 0 ? p.moveTo(q.x, q.y) : p.lineTo(q.x, q.y)));
  ctx.globalAlpha = 0.3;
  ctx.fillStyle = color;
  if (closes) ctx.fill(p, 'nonzero');
  ctx.globalAlpha = 1;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = closes ? s.theme.cursor.color : color;
  ctx.lineWidth = closes ? 2 : 3;
  ctx.stroke(p);
  ctx.lineCap = 'butt';
  if (!closes) return;
  // How it will close.
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(at.at(-1)!.x, at.at(-1)!.y);
  ctx.lineTo(at[0]!.x, at[0]!.y);
  ctx.stroke();
  ctx.setLineDash([]);
}

export function drawEraser(ctx: CanvasRenderingContext2D, s: LevelScene, e: Vec & { radius: number }): void {
  const c = worldToScreen(s.camera, e);
  ctx.beginPath();
  ctx.arc(c.x, c.y, e.radius * s.camera.zoom, 0, Math.PI * 2);
  ctx.fillStyle = ctx.strokeStyle = s.theme.cursor.color;
  ctx.lineWidth = 1.5;
  ctx.globalAlpha = 0.15;
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.stroke();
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

/** Where map positions land on screen. */
type Placing = Pick<LevelScene, 'origin' | 'camera' | 'dpr'>;

/** Adds every solid piece to a path. */
export function groundPath(p: Path2D, s: Placing, elements: readonly LevelElement[]): Path2D {
  // Every shape runs clockwise and its holes the other way, so overlapping pieces never cancel out.
  for (const e of elements) {
    if (isBlock(e)) {
      for (const r of e.rects) {
        const b = toScreen(s, { ...r, x: r.x + s.origin.x, y: r.y + s.origin.y });
        p.rect(b.x, b.y, b.width, b.height);
      }
    } else if (isShape(e)) ringsOf(e).forEach((ring, i) => addRing(p, s, runningClockwise(ring, i === 0)));
  }
  return p;
}

function drawGround(ctx: CanvasRenderingContext2D, s: LevelScene, path: Path2D, fill: string, edge: string, glows = true): void {
  const w = s.theme.level.solidEdge;
  const glow = glows ? s.theme.room.glow : null;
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

/** A solid top to stand on, with a broken line under it: you can come up through it. A crumbling top has gaps in it, a breakable one cracks. */
function drawPlatforms(ctx: CanvasRenderingContext2D, s: LevelScene, platforms: readonly PlatformElement[], color: string, kind: GroundKind = 'solid'): void {
  if (platforms.length === 0) return;
  const thick = platformPx(s);
  const top = Math.max(2, thick * 0.55);
  ctx.globalAlpha = 1;
  ctx.fillStyle = color;
  const p = newPath(ctx);
  for (const e of platforms) {
    const r = platformRect(s, e);
    const step = Math.max(6, (s.tile * s.camera.zoom) / 2);
    if (kind === 'crumbling') for (let x = r.x; x < r.x + r.width - 1; x += step) p.rect(x, r.y, Math.min(step * 0.68, r.x + r.width - x), top);
    else p.rect(r.x, r.y, r.width, top);
    for (let x = r.x; x < r.x + r.width - 1; x += step) p.rect(x, r.y + top, Math.min(step * 0.35, r.x + r.width - x), thick - top);
  }
  ctx.fill(p);
  if (kind !== 'breakable') return;
  const cracks = newPath(ctx);
  for (const e of platforms) {
    const r = platformRect(s, e);
    const step = Math.max(8, s.tile * s.camera.zoom);
    for (let x = r.x + step / 2; x < r.x + r.width - 2; x += step) {
      cracks.moveTo(x - top * 0.4, r.y);
      cracks.lineTo(x + top * 0.3, r.y + top * 0.45);
      cracks.lineTo(x - top * 0.1, r.y + top);
    }
  }
  ctx.strokeStyle = s.theme.canvas.background;
  ctx.lineWidth = 1.5;
  ctx.stroke(cracks);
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

function addOutlineOf(p: Path2D, s: Scene, e: LevelElement): void {
  if (isBlock(e)) {
    for (const ring of blockRings(e)) addRing(p, s, ring);
  } else if (isShape(e)) for (const ring of ringsOf(e)) addRing(p, s, ring);
  else if (isPlatform(e)) {
    const r = platformRect(s, e);
    p.rect(r.x, r.y, r.width, r.height);
  } else if ((isMarkup(e) && !isCallout(e)) || isWire(e)) return; // it glows instead
  else {
    const b = isCallout(e) ? s.terrain.calloutBox(e) : isMoving(e) ? bodyBox(e) : s.terrain.boundsOf(e.id);
    if (!b) return;
    const r = toScreen(s, { ...b, x: b.x + s.origin.x, y: b.y + s.origin.y });
    p.rect(r.x - 3, r.y - 3, r.width + 6, (r.height || platformPx(s)) + 6);
  }
}

function addRing(p: Path2D, s: Placing, points: readonly ShapePoint[]): void {
  const n = points.length;
  const place = (v: Vec) => ({ x: v.x + s.origin.x, y: v.y + s.origin.y });
  // Sharp points sit on device pixels, so straight edges meet the ones beside them; rounded ones would wobble.
  const at = points.map((v) => (v.smooth ? worldToScreen(s.camera, place(v)) : pixel(s, place(v))));
  const curves = edgeCurves(points);
  // Runs over the first edge again instead of using closePath, which gets
  // slower with every shape already in the path (10 ms a frame at 1,000 slopes).
  p.moveTo(at[0]!.x, at[0]!.y);
  for (let i = 0; i <= n; i++) {
    const q = at[(i + 1) % n]!;
    const c = curves[i % n];
    if (!c) {
      p.lineTo(q.x, q.y);
      continue;
    }
    const c1 = worldToScreen(s.camera, place(c[0]));
    const c2 = worldToScreen(s.camera, place(c[1]));
    p.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, q.x, q.y);
    // Filling joins the end to the start with a straight line. Back along a curved first edge, so that line has no
    // length: it would fill the sliver between itself and the curve, and cover the outline there.
    if (i === n) p.bezierCurveTo(c2.x, c2.y, c1.x, c1.y, at[0]!.x, at[0]!.y);
  }
}

function platformRect(s: LevelScene, e: PlatformElement): Rect {
  const a = pixel(s, { x: e.x + s.origin.x, y: e.y + s.origin.y });
  const b = pixel(s, { x: e.x + e.width + s.origin.x, y: e.y + s.origin.y });
  return { x: a.x, y: a.y, width: b.x - a.x, height: platformPx(s) };
}

/** Screen box with its edges on device pixels, so boxes that touch meet exactly. */
function toScreen(s: Pick<Placing, 'camera' | 'dpr'>, r: Rect): Rect {
  const a = pixel(s, r);
  const b = pixel(s, { x: r.x + r.width, y: r.y + r.height });
  return { x: a.x, y: a.y, width: b.x - a.x, height: b.y - a.y };
}

function pixel(s: Pick<Placing, 'camera' | 'dpr'>, world: Vec): Vec {
  const p = worldToScreen(s.camera, world);
  return { x: Math.round(p.x * s.dpr) / s.dpr, y: Math.round(p.y * s.dpr) / s.dpr };
}

import { outsideElements } from '../geometry/levelTerrain';
import { roomOutline } from '../geometry/roomOutline';
import { groundKind, SURFACE_ORDER, type GroundKind } from '../model/surfaces';
import { isArea, isTrigger } from '../model/logic';
import { isDrone, isMoving } from '../model/moving';
import { isMine, isSeer, isStillObstacle, isWind, middleBox } from '../model/obstacles';
import { isItem, isPlatform, isTerrain } from '../model/terrain';
import type { LevelElement, MovingElement, Room, TriggerElement } from '../model/types';
import type { Theme } from '../themes/theme';
import type { Camera } from '../view/camera';
import { mixColor } from './color';
import { addMapOutline } from './moving';
import { beginGroup, endGroup, isRecording, newPath } from './paths';
import { addOutline } from './rooms';
import { groundPath } from './terrain';

/**
 * The levels inside rooms, as the world map shows them: ground and platforms
 * in a softer version of the room's colour (special surfaces in their own),
 * moving things as outlines, mines, drones, crushers and turrets in the colour of danger, wind as a faint box, levers and plates as small marks, and items as dots. Player figures are left out. Each level's shapes
 * are prepared once, measured from the level's origin, and reused until its
 * contents change; moving its room only moves where they are drawn.
 */

/** Cell size on screen at which terrain starts to fade, and is gone (10% and 5% zoom at the usual cell size). */
const FADE_FROM_PX = 3.2;
const FADE_TO_PX = 1.6;
/** Ground has an edge line from this cell size on screen (50% zoom at the usual cell size). */
const EDGE_FROM_PX = 16;
/** Platforms are never thinner than this on screen. */
const MIN_PLATFORM_PX = 1;
/** Items are dots this large, as a share of their size, once a tile's worth of dot is this large on screen. */
const DOT = 0.3;
const DOT_FROM_PX = 0.6;
/** Moving things, levers and plates show once a tile is this large on screen. */
const MOVING_FROM_PX = 1.5;
/** Water is see-through on the map too. */
const MAP_WATER = 0.6;
/** Wind is only a hint. */
const MAP_WIND = 0.12;

/** How strongly terrain shows on the map, from 0 (too small to read) to 1. */
export function mapLevelStrength(cellPx: number): number {
  return Math.max(0, Math.min(1, (cellPx - FADE_TO_PX) / (FADE_FROM_PX - FADE_TO_PX)));
}

interface Shapes {
  /** Ground and the tops of platforms (as lines), a path for each type, from back to front. */
  ground: [GroundKind, Path2D][];
  platforms: [GroundKind, Path2D][];
  /** Items, as dots. */
  items: Path2D | null;
  /** Moving things, as outlines where they start. */
  moving: Path2D | null;
  /** Drones, crushers and turrets, as outlines where they start, and mines, as dots. */
  drones: Path2D | null;
  mines: Path2D | null;
  wind: Path2D | null;
  /** Levers and pressure plates, as solid marks. */
  triggers: Path2D | null;
}

/** By the list of elements, which is replaced whenever anything in the level changes. */
const prepared = new WeakMap<readonly LevelElement[], Shapes>();

export function levelShapes(elements: readonly LevelElement[]): Shapes {
  let s = prepared.get(elements);
  if (!s) prepared.set(elements, (s = shapesAt(null, elements, { x: 0, y: 0, zoom: 1 }, { x: 0, y: 0 }, FINE)));
  return s;
}

/** Areas, wires and markup stay in the level. */
function isRealTrigger(e: LevelElement): e is TriggerElement {
  return isTrigger(e) && !isArea(e);
}

/** Prepared shapes are drawn at any zoom, so their points are kept to a tiny fraction of a map unit. */
const FINE = 1024;

function shapesAt(ctx: CanvasRenderingContext2D | null, elements: readonly LevelElement[], camera: Camera, origin: { x: number; y: number }, dpr: number): Shapes {
  const make = () => (ctx ? newPath(ctx) : new Path2D());
  const at = (x: number, y: number) => ({ x: (x + origin.x - camera.x) * camera.zoom, y: (y + origin.y - camera.y) * camera.zoom });
  const ground: Shapes['ground'] = [];
  const platforms: Shapes['platforms'] = [];
  for (const kind of SURFACE_ORDER) {
    const own = elements.filter((e) => isTerrain(e) && groundKind(e) === kind);
    if (own.length === 0) continue;
    if (own.some((e) => !isPlatform(e))) ground.push([kind, groundPath(make(), { origin, camera, dpr }, own)]);
    const flat = own.filter(isPlatform);
    if (flat.length === 0) continue;
    const tops = make();
    for (const e of flat) {
      const p = at(e.x, e.y);
      tops.moveTo(p.x, p.y);
      tops.lineTo(p.x + e.width * camera.zoom, p.y);
    }
    platforms.push([kind, tops]);
  }
  const found = elements.filter(isItem);
  const items = found.length ? make() : null;
  for (const e of found) {
    const p = at(e.x, e.y);
    const r = e.size * DOT * camera.zoom;
    items!.moveTo(p.x + r, p.y);
    items!.arc(p.x, p.y, r, 0, Math.PI * 2);
  }
  const things = elements.filter((e) => isMoving(e) && !isDrone(e)) as MovingElement[];
  const moving = things.length ? make() : null;
  for (const e of things) addMapOutline(moving!, e, at, camera.zoom);
  const flying = elements.filter(isDrone);
  const seers = elements.filter(isSeer);
  const drones = flying.length + seers.length ? make() : null;
  for (const e of flying) addMapOutline(drones!, e, at, camera.zoom);
  for (const e of seers) {
    const b = middleBox(e);
    const p = at(b.x, b.y);
    const r = (b.width / 2) * camera.zoom;
    if (e.type === 'crusher') drones!.rect(p.x, p.y, r * 2, r * 2);
    else {
      drones!.moveTo(p.x + r * 2, p.y + r);
      drones!.arc(p.x + r, p.y + r, r, 0, Math.PI * 2);
    }
  }
  const balls = elements.filter(isMine);
  const mines = balls.length ? make() : null;
  for (const e of balls) {
    const p = at(e.x, e.y);
    const r = e.size * 0.4 * camera.zoom;
    mines!.moveTo(p.x + r, p.y);
    mines!.arc(p.x, p.y, r, 0, Math.PI * 2);
  }
  const winds = elements.filter(isWind);
  const wind = winds.length ? make() : null;
  for (const e of winds) {
    const p = at(e.x, e.y);
    wind!.rect(p.x, p.y, e.width * camera.zoom, e.height * camera.zoom);
  }
  const levers = elements.filter(isRealTrigger);
  const triggers = levers.length ? make() : null;
  for (const e of levers) {
    // A lever is a small upright mark, and a plate a flat one.
    const flat = e.width > e.height * 2;
    const [w, h] = flat ? [e.width, e.width * 0.25] : [e.width * 0.4, e.height * 0.9];
    const p = at(e.x + (e.width - w) / 2, e.y + e.height - h);
    triggers!.rect(p.x, p.y, w * camera.zoom, h * camera.zoom);
  }
  return { ground, platforms, items, moving, drones, mines, wind, triggers };
}

export interface MapLevelLook {
  theme: Theme;
  camera: Camera;
  dpr: number;
  cellSize: number;
  /** Size of a level tile, in map units. */
  tile: number;
}

/** Draws the levels of some rooms of one colour and layer opacity. Returns how many were drawn. */
export function drawMapLevels(ctx: CanvasRenderingContext2D, L: MapLevelLook, rooms: readonly Room[], color: string, opacity: number): number {
  const { camera, dpr } = L;
  const cellPx = L.cellSize * camera.zoom;
  const alpha = mapLevelStrength(cellPx) * opacity;
  if (alpha <= 0) return 0;
  const look = L.theme.level;
  const fill = mixColor(color, look.mapGround.toward, look.mapGround.amount);
  const edge = mixColor(color, look.mapEdge.toward, look.mapEdge.amount);
  const thick = Math.max(MIN_PLATFORM_PX, L.tile * camera.zoom * look.platformThickness * 0.7);
  // An edge is drawn under the fill, so it would show through a faded one.
  const edged = cellPx >= EDGE_FROM_PX && alpha === 1;
  const recording = isRecording(ctx);
  let drawn = 0;
  for (const room of rooms) {
    const { level } = room;
    if (!level || !level.elements.some((e) => isTerrain(e) || isItem(e) || isMoving(e) || isRealTrigger(e) || isStillObstacle(e))) continue;
    if (drawn++ === 0) beginGroup(ctx, 'levels', 'Levels');
    // Close up, the clip also keeps edge lines within the room's rounded corners.
    const clipped = edged || outsideElements(room).length > 0;
    ctx.save();
    if (clipped) {
      const inside = newPath(ctx);
      addOutline(inside, roomOutline(room), camera, dpr, edged ? L.theme.room.cornerRadius : 0);
      ctx.clip(inside, 'evenodd');
    }
    // SVG gets shapes in place; the screen moves the prepared ones there.
    let scale = 1;
    let shapes: Shapes;
    if (recording) shapes = shapesAt(ctx, level.elements, camera, level, dpr);
    else {
      shapes = levelShapes(level.elements);
      scale = camera.zoom;
      ctx.setTransform(dpr * scale, 0, 0, dpr * scale, (level.x - camera.x) * scale * dpr, (level.y - camera.y) * scale * dpr);
    }
    ctx.globalAlpha = alpha;
    const tint = (kind: GroundKind, own: string) => (kind === 'solid' ? own : mixColor(look.surfaces[kind].color, look.mapGround.toward, look.mapSurface));
    for (const [kind, path] of shapes.ground) {
      if (edged && kind !== 'water') {
        ctx.strokeStyle = tint(kind, edge);
        ctx.lineJoin = 'round';
        ctx.lineWidth = (look.mapEdgeWidth * 2) / scale;
        ctx.stroke(path);
      }
      ctx.globalAlpha = kind === 'water' ? alpha * MAP_WATER : alpha;
      ctx.fillStyle = tint(kind, fill);
      ctx.fill(path, 'nonzero');
      ctx.globalAlpha = alpha;
    }
    if (shapes.moving && L.tile * camera.zoom >= MOVING_FROM_PX) {
      ctx.strokeStyle = mixColor(look.moving, look.mapGround.toward, look.mapSurface);
      ctx.lineWidth = Math.max(1, thick * 0.6) / scale;
      ctx.stroke(shapes.moving);
    }
    if (L.tile * camera.zoom >= MOVING_FROM_PX) {
      if (shapes.wind) {
        ctx.fillStyle = look.wind;
        ctx.globalAlpha = alpha * MAP_WIND;
        ctx.fill(shapes.wind, 'nonzero');
        ctx.globalAlpha = alpha;
      }
      ctx.fillStyle = ctx.strokeStyle = mixColor(look.surfaces.kill.color, look.mapGround.toward, look.mapSurface);
      ctx.lineWidth = Math.max(1, thick * 0.6) / scale;
      if (shapes.drones) ctx.stroke(shapes.drones);
      if (shapes.mines) ctx.fill(shapes.mines);
    }
    if (shapes.triggers && L.tile * camera.zoom >= MOVING_FROM_PX) {
      ctx.fillStyle = mixColor(look.logic, look.mapGround.toward, look.mapSurface);
      ctx.fill(shapes.triggers);
    }
    if (shapes.items && L.tile * camera.zoom * DOT >= DOT_FROM_PX) {
      ctx.fillStyle = L.theme.icon.color;
      ctx.fill(shapes.items);
    }
    if (shapes.platforms.length > 0) {
      // The line is centred on the platform's top, so it is moved down by half its thickness.
      ctx.translate(0, thick / 2 / scale);
      ctx.lineCap = 'butt';
      ctx.lineWidth = thick / scale;
      for (const [kind, path] of shapes.platforms) {
        ctx.strokeStyle = tint(kind, edge);
        ctx.stroke(path);
      }
    }
    ctx.restore();
  }
  if (drawn > 0) endGroup(ctx);
  return drawn;
}

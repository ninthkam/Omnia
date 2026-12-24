import type { EditContext } from '../editor/editor';
import type { SheetIndex } from '../editor/sheetIndex';
import { HANDLE_SIZE, handlePoints } from '../geometry/handles';
import type { Outline } from '../geometry/outline';
import { roomOutline } from '../geometry/roomOutline';
import { partBounds, roomBounds, roomOverlapAreas, unionRects } from '../model/rooms';
import type { Rect, Room, Vec } from '../model/types';
import type { Theme } from '../themes/theme';
import type { Camera } from '../view/camera';
import { mixColor } from './color';
import { drawMapLevels } from './mapLevels';
import { layerGroups, newPath } from './paths';

/** Rooms smaller than this on screen (both sides) are drawn as plain fills. */
const TINY_PX = 3;

export interface RoomLayer {
  index: SheetIndex;
  /** Map rectangle in view; only rooms touching it are drawn. */
  view: Rect;
  camera: Camera;
  dpr: number;
  width: number;
  height: number;
  theme: Theme;
  selection: ReadonlySet<string>;
  partSelection: ReadonlySet<string>;
  context: EditContext;
  /** Rooms in a gesture that would be refused (overlaps set to Block). */
  blocked: ReadonlySet<string>;
  /** Bounds (map units) to draw resize handles around, or null. */
  handles: Rect | null;
  /** Only corner handles (icons, which stay square). */
  handleCorners?: boolean;
  showRoomNames: boolean;
  /** Map units per grid cell. */
  cellSize: number;
  /** Show the level inside each room: the size of a level tile in map units, or null or left out for plain rooms. */
  levelTile?: number | null;
}

function px(v: number, dpr: number): number {
  return Math.round(v * dpr) / dpr;
}

function toScreen(cam: Camera, r: Rect, dpr: number): Rect {
  // Snap edges to device pixels so outlines stay crisp.
  const x0 = px((r.x - cam.x) * cam.zoom, dpr);
  const y0 = px((r.y - cam.y) * cam.zoom, dpr);
  const x1 = px((r.x + r.width - cam.x) * cam.zoom, dpr);
  const y1 = px((r.y + r.height - cam.y) * cam.zoom, dpr);
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

/** Adds a room's outline loops to a path, with rounded corners. */
export function addOutline(path: Path2D, outline: Outline, cam: Camera, dpr: number, radius: number): void {
  for (const loop of outline.loops) {
    const pts: Vec[] = loop.points.map((p) => ({ x: px((p.x - cam.x) * cam.zoom, dpr), y: px((p.y - cam.y) * cam.zoom, dpr) }));
    const n = pts.length;
    if (n < 3) continue;
    if (radius < 0.75) {
      path.moveTo(pts[0]!.x, pts[0]!.y);
      for (let i = 1; i < n; i++) path.lineTo(pts[i]!.x, pts[i]!.y);
      path.closePath();
      continue;
    }
    const last = pts[n - 1]!;
    const first = pts[0]!;
    path.moveTo((last.x + first.x) / 2, (last.y + first.y) / 2);
    for (let i = 0; i < n; i++) {
      const prev = pts[(i + n - 1) % n]!;
      const cur = pts[i]!;
      const next = pts[(i + 1) % n]!;
      const r = Math.min(radius, Math.hypot(cur.x - prev.x, cur.y - prev.y) / 2, Math.hypot(next.x - cur.x, next.y - cur.y) / 2);
      path.arcTo(cur.x, cur.y, next.x, next.y, r);
    }
    path.closePath();
  }
}

function roomColor(L: RoomLayer, room: Room): string {
  return L.index.roomColor(room, L.theme.room.color);
}

/** A room colour as the theme fills and outlines it (muted fills, pale outlines...). */
export function themedRoomColors(theme: Theme, color: string): { fill: string; stroke: string } {
  const f = theme.room.fillMix;
  const o = theme.room.outlineMix;
  return {
    fill: f ? mixColor(color, f.color, f.amount) : color,
    stroke: o ? mixColor(color, o.color, o.amount) : color,
  };
}

/** Draws visible rooms in order, batching consecutive rooms of one colour into one path. */
export function drawRooms(ctx: CanvasRenderingContext2D, L: RoomLayer): { rooms: Room[]; levelsDrawn: number } {
  const rooms = L.index.roomsIn(L.view);
  return { rooms, levelsDrawn: drawRoomList(ctx, L, rooms) };
}

/** Returns how many levels were drawn inside the rooms. */
export function drawRoomList(ctx: CanvasRenderingContext2D, L: RoomLayer, rooms: Room[]): number {
  const { theme, camera, dpr, index } = L;
  const t = theme.room;
  const groups = layerGroups(ctx, 'rooms', index);
  let levelsDrawn = 0;
  let i = 0;
  while (i < rooms.length) {
    const first = rooms[i]!;
    const color = roomColor(L, first);
    // Rooms are batched while colour, layer and layer opacity stay the same.
    const alpha = index.opacityOf(first);
    const layerId = first.layerId;
    groups.enter(layerId);
    const shapes = newPath(ctx);
    const tiny = newPath(ctx);
    let hasShapes = false;
    let hasTiny = false;
    const withLevels: Room[] = [];
    while (i < rooms.length && rooms[i]!.layerId === layerId && roomColor(L, rooms[i]!) === color && index.opacityOf(rooms[i]!) === alpha) {
      const room = rooms[i]!;
      const b = index.rooms.boundsOf(room.id) ?? roomBounds(room);
      i++;
      if (!b) continue;
      const s = toScreen(camera, b, dpr);
      if (s.width < TINY_PX && s.height < TINY_PX) {
        tiny.rect(s.x, s.y, Math.max(s.width, 1 / dpr), Math.max(s.height, 1 / dpr));
        hasTiny = true;
      } else {
        const r = Math.min(t.cornerRadius, Math.min(s.width, s.height) / 4);
        addOutline(shapes, roomOutline(room), camera, dpr, r);
        hasShapes = true;
        if (L.levelTile && room.level && room.level.elements.length > 0) withLevels.push(room);
      }
    }
    if (alpha <= 0) continue;
    const { fill, stroke } = themedRoomColors(theme, color);
    if (hasShapes) {
      if (t.fillOpacity > 0) {
        ctx.fillStyle = fill;
        ctx.globalAlpha = t.fillOpacity * alpha;
        ctx.fill(shapes, 'evenodd');
      }
      // Over the fill and under the outline, so the room's edge stays whole.
      if (L.levelTile && withLevels.length > 0) levelsDrawn += drawMapLevels(ctx, { theme, camera, dpr, cellSize: L.cellSize, tile: L.levelTile }, withLevels, color, alpha);
      if (t.outlineWidth > 0) {
        ctx.strokeStyle = stroke;
        ctx.lineJoin = 'round';
        if (t.glow) {
          // Glow: two wide, faint strokes under the outline.
          ctx.globalAlpha = t.glow.opacity * alpha;
          ctx.lineWidth = t.outlineWidth + t.glow.width;
          ctx.stroke(shapes);
          ctx.globalAlpha = Math.min(1, t.glow.opacity * 1.6) * alpha;
          ctx.lineWidth = t.outlineWidth + t.glow.width * 0.4;
          ctx.stroke(shapes);
        }
        ctx.globalAlpha = alpha;
        ctx.lineWidth = t.outlineWidth;
        ctx.stroke(shapes);
      }
    }
    if (hasTiny) {
      // Far out, rooms are dots: always visible, even in themes without fills.
      ctx.fillStyle = t.fillOpacity > 0 ? fill : stroke;
      ctx.globalAlpha = Math.max(0.5, Math.min(1, t.fillOpacity * 2.5)) * alpha;
      ctx.fill(tiny);
    }
    ctx.globalAlpha = 1;
  }
  groups.close();
  return levelsDrawn;
}

/**
 * Walls where rooms touch, for themes that draw them (Flat Blocks' white
 * lines between rooms). Drawn over the rooms, under doors, so doors still
 * cut through them.
 */
export function drawWalls(ctx: CanvasRenderingContext2D, L: RoomLayer): number {
  const wall = L.theme.wall;
  if (!wall) return 0;
  const { camera, dpr } = L;
  const p = newPath(ctx);
  let n = 0;
  for (const w of L.index.wallsIn(L.view)) {
    const x1 = px((w.x1 - camera.x) * camera.zoom, dpr);
    const y1 = px((w.y1 - camera.y) * camera.zoom, dpr);
    const x2 = px((w.x2 - camera.x) * camera.zoom, dpr);
    const y2 = px((w.y2 - camera.y) * camera.zoom, dpr);
    if (Math.abs(x2 - x1) + Math.abs(y2 - y1) < 1) continue;
    p.moveTo(x1, y1);
    p.lineTo(x2, y2);
    n++;
  }
  if (n === 0) return 0;
  // Thinner when far out, so walls do not swamp small rooms.
  const cellPx = L.cellSize * camera.zoom;
  ctx.lineWidth = Math.max(1, Math.min(wall.width, cellPx / 8));
  ctx.lineCap = 'butt';
  ctx.strokeStyle = wall.color;
  ctx.globalAlpha = 1;
  ctx.stroke(p);
  return n;
}

/**
 * Overlaps are never silent: each overlapping area is filled in the warning
 * colour with a marker, and the rooms involved get a dashed warning outline.
 */
export function drawOverlaps(ctx: CanvasRenderingContext2D, L: RoomLayer, visible: Room[]): number {
  const { index, camera, dpr, theme } = L;
  const color = theme.overlap.color;
  const areas = newPath(ctx);
  const outlines = newPath(ctx);
  const markers: { x: number; y: number }[] = [];
  let count = 0;
  for (const room of visible) {
    const others = index.overlapsOf(room.id);
    if (others.size === 0 || ![...others].some((id) => index.isVisible(id))) continue;
    addOutline(outlines, roomOutline(room), camera, dpr, 0);
    for (const otherId of others) {
      // Each pair once: draw it from the room that comes first in drawing order.
      if (index.zOf(otherId) < index.zOf(room.id)) continue;
      const other = index.room(otherId);
      if (!other || !index.isVisible(otherId)) continue;
      for (const a of roomOverlapAreas(room, other)) {
        const s = toScreen(camera, a, dpr);
        areas.rect(s.x, s.y, Math.max(s.width, 1), Math.max(s.height, 1));
        markers.push({ x: s.x + s.width / 2, y: s.y + s.height / 2 });
        count++;
      }
    }
  }
  ctx.fillStyle = color;
  ctx.globalAlpha = theme.overlap.fillOpacity;
  ctx.fill(areas);
  ctx.globalAlpha = 1;
  ctx.strokeStyle = color;
  ctx.setLineDash([5, 4]);
  ctx.lineWidth = 1.5;
  ctx.stroke(outlines);
  ctx.setLineDash([]);
  for (const m of markers) drawWarningMarker(ctx, m.x, m.y, color, theme.canvas.background);
  return count;
}

function drawWarningMarker(ctx: CanvasRenderingContext2D, x: number, y: number, color: string, ink: string): void {
  const r = 8;
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.lineTo(x + r * 0.95, y + r * 0.7);
  ctx.lineTo(x - r * 0.95, y + r * 0.7);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.fillStyle = ink;
  ctx.fillRect(x - 0.9, y - 3.5, 1.8, 5);
  ctx.fillRect(x - 0.9, y + 2.5, 1.8, 1.8);
}

/** Rooms in a refused gesture are tinted in the warning colour. */
export function drawBlocked(ctx: CanvasRenderingContext2D, L: RoomLayer): void {
  if (L.blocked.size === 0) return;
  const p = newPath(ctx);
  for (const id of L.blocked) {
    const room = L.index.room(id);
    if (room) addOutline(p, roomOutline(room), L.camera, L.dpr, 0);
  }
  ctx.fillStyle = L.theme.overlap.color;
  ctx.globalAlpha = 0.3;
  ctx.fill(p, 'evenodd');
  ctx.globalAlpha = 1;
  ctx.strokeStyle = L.theme.overlap.color;
  ctx.lineWidth = 2.5;
  ctx.stroke(p);
}

/**
 * Part editing: everything else is dimmed, the room is drawn again on top,
 * and each part's own rectangle is shown dashed (selected parts solid).
 */
export function drawPartEditing(ctx: CanvasRenderingContext2D, L: RoomLayer): void {
  if (L.context.kind !== 'parts') return;
  const room = L.index.room(L.context.roomId);
  if (!room) return;
  ctx.globalAlpha = L.theme.partEdit.dimOthers;
  ctx.fillStyle = L.theme.canvas.background;
  ctx.fillRect(0, 0, L.width, L.height);
  ctx.globalAlpha = 1;
  drawRoomList(ctx, L, [room]);
  const dashed = newPath(ctx);
  const solid = newPath(ctx);
  for (const part of room.parts) {
    const b = partBounds(part);
    if (!b) continue;
    const s = toScreen(L.camera, b, L.dpr);
    (L.partSelection.has(part.id) ? solid : dashed).rect(s.x + 0.5, s.y + 0.5, s.width - 1, s.height - 1);
  }
  ctx.strokeStyle = L.theme.partEdit.color;
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 3]);
  ctx.stroke(dashed);
  ctx.setLineDash([]);
  ctx.lineWidth = 1.5;
  ctx.stroke(solid);
}

export function drawSelection(ctx: CanvasRenderingContext2D, L: RoomLayer): void {
  const { theme, camera, dpr, index, context } = L;
  if (context.kind !== 'parts' && L.selection.size > 0) {
    const p = newPath(ctx);
    const boxes: Rect[] = [];
    for (const id of L.selection) {
      const b = index.rooms.boundsOf(id);
      if (!b) continue;
      boxes.push(b);
      const s = toScreen(camera, b, dpr);
      // Offset by half a pixel so a 1px line sits on device pixels.
      p.rect(s.x - 2.5, s.y - 2.5, s.width + 5, s.height + 5);
    }
    ctx.strokeStyle = theme.selection.color;
    ctx.lineWidth = 1;
    ctx.stroke(p);
    // A selected group gets a dashed box around all of it.
    const first = index.room(L.selection.values().next().value as string);
    const groupId = first?.groupId;
    if (context.kind === 'map' && groupId && index.groupMembers(groupId).length === L.selection.size) {
      drawDashedBox(ctx, L, unionRects(boxes)!, 6);
    }
  }
  if (context.kind === 'group') {
    const boxes = index
      .groupMembers(context.groupId)
      .map((id) => index.rooms.boundsOf(id))
      .filter((b): b is Rect => b !== undefined);
    const u = unionRects(boxes);
    if (u) drawDashedBox(ctx, L, u, 10);
  }
  if (L.handles) {
    const s = toScreen(camera, L.handles, dpr);
    const half = HANDLE_SIZE / 2;
    ctx.fillStyle = theme.selection.handleFill;
    ctx.strokeStyle = theme.selection.color;
    ctx.lineWidth = 1.5;
    for (const h of handlePoints(s, L.handleCorners)) {
      ctx.fillRect(h.x - half, h.y - half, HANDLE_SIZE, HANDLE_SIZE);
      ctx.strokeRect(h.x - half, h.y - half, HANDLE_SIZE, HANDLE_SIZE);
    }
  }
}

function drawDashedBox(ctx: CanvasRenderingContext2D, L: RoomLayer, r: Rect, pad: number): void {
  const s = toScreen(L.camera, r, L.dpr);
  ctx.strokeStyle = L.theme.selection.color;
  ctx.lineWidth = 1;
  ctx.setLineDash([6, 4]);
  ctx.strokeRect(s.x - pad + 0.5, s.y - pad + 0.5, s.width + pad * 2, s.height + pad * 2);
  ctx.setLineDash([]);
}

// ------------------------------------------------------------------ labels --

/** A region whose subregions are labelled hands its title over to them at this share of the view width. */
const HANDOVER = 0.9;

/**
 * Titles show one level at a time. A region's title shows when it is wide
 * enough for its text and at least 8% of the view, and its parent (if any)
 * already fills more than 90% of the view. A region whose subregions have
 * rooms hands over to them at 90% of the view; a region without subregions
 * keeps its title up to 1.6 views wide. Zoomed out you see the main regions;
 * zoomed in, their subregions, never both on top of each other.
 */
export function regionLabelVisible(
  screenWidth: number,
  textWidth: number,
  viewWidth: number,
  hasLabelledChildren = false,
  parentScreenWidth: number | null = null,
): boolean {
  if (parentScreenWidth !== null && parentScreenWidth <= viewWidth * HANDOVER) return false;
  const max = viewWidth * (hasLabelledChildren ? HANDOVER : 1.6);
  return screenWidth >= textWidth + 24 && screenWidth >= viewWidth * 0.08 && screenWidth <= max;
}

export function drawRegionLabels(ctx: CanvasRenderingContext2D, L: RoomLayer): number {
  const { index, theme, camera, dpr } = L;
  const sizes = theme.labels.regionSizes;
  let drawn = 0;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  const layout = index.regionLayout();
  const parentsWithChildren = new Set<string>();
  for (const id of layout.keys()) {
    const parent = index.region(id)?.parentId;
    if (parent && layout.has(parent)) parentsWithChildren.add(parent);
  }
  for (const [id, info] of layout) {
    const s = toScreen(camera, info.bounds, dpr);
    if (s.x > L.width || s.y > L.height || s.x + s.width < 0 || s.y + s.height < 0) continue;
    const region = index.region(id);
    if (!region) continue;
    const size = sizes[Math.min(info.depth, sizes.length - 1)]!;
    const text = region.name.toUpperCase();
    ctx.font = theme.labels.regionFont.replace('{size}', String(size));
    ctx.letterSpacing = '0.08em';
    const w = ctx.measureText(text).width;
    const parentInfo = region.parentId ? layout.get(region.parentId) : undefined;
    const parentWidth = parentInfo ? parentInfo.bounds.width * camera.zoom : null;
    if (!regionLabelVisible(s.width, w, L.width, parentsWithChildren.has(id), parentWidth)) continue;
    const x = s.x + s.width / 2;
    const y = s.y + s.height / 2;
    ctx.globalAlpha = theme.labels.regionAlpha;
    ctx.strokeStyle = theme.labels.regionHalo;
    ctx.lineWidth = 5;
    ctx.strokeText(text, x, y);
    ctx.fillStyle = index.regionColor(id, theme.room.color);
    ctx.fillText(text, x, y);
    drawn++;
  }
  ctx.globalAlpha = 1;
  ctx.letterSpacing = '0px';
  ctx.textAlign = 'start';
  return drawn;
}

/** Room names sit in the middle of the room's largest part, when they fit. */
export function drawRoomNames(ctx: CanvasRenderingContext2D, L: RoomLayer, visible: Room[]): number {
  if (!L.showRoomNames) return 0;
  const { theme, camera, dpr, index } = L;
  const size = theme.labels.roomSize;
  ctx.font = theme.labels.roomFont.replace('{size}', String(size));
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = theme.labels.roomColor;
  let drawn = 0;
  for (const room of visible) {
    if (!room.name) continue;
    const b = index.rooms.boundsOf(room.id);
    if (!b || b.width * camera.zoom < room.name.length * size * 0.45 + 10 || b.height * camera.zoom < size + 8) continue;
    let best: Rect | null = null;
    for (const part of room.parts) {
      const pb = partBounds(part);
      if (pb && (!best || pb.width * pb.height > best.width * best.height)) best = pb;
    }
    if (!best) continue;
    const s = toScreen(camera, best, dpr);
    if (s.height < size + 8) continue;
    const w = ctx.measureText(room.name).width;
    if (w + 10 > s.width) continue;
    ctx.globalAlpha = index.opacityOf(room);
    ctx.fillText(room.name, s.x + s.width / 2, s.y + s.height / 2);
    drawn++;
  }
  ctx.globalAlpha = 1;
  ctx.textAlign = 'start';
  return drawn;
}

/** Size label shown while drawing or resizing, e.g. "6 × 4 cells". */
export function drawMeasure(ctx: CanvasRenderingContext2D, rect: Rect, text: string, L: Pick<RoomLayer, 'camera' | 'dpr' | 'theme'>): void {
  const s = toScreen(L.camera, rect, L.dpr);
  ctx.font = '600 11px system-ui, -apple-system, "Segoe UI", sans-serif';
  const w = ctx.measureText(text).width + 12;
  const h = 20;
  const x = s.x + s.width / 2 - w / 2;
  const y = s.y + s.height + 8;
  ctx.fillStyle = L.theme.measure.background;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 4);
  ctx.fill();
  ctx.fillStyle = L.theme.measure.text;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + 6, y + h / 2 + 0.5);
}

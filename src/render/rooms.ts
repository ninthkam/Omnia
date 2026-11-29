import type { SheetIndex } from '../editor/sheetIndex';
import { HANDLE_SIZE, handlePoints } from '../geometry/handles';
import { partBounds, roomBounds, roomOverlapAreas } from '../model/rooms';
import type { Rect, Room } from '../model/types';
import type { Theme } from '../themes/theme';
import type { Camera } from '../view/camera';

/** Parts smaller than this on screen (both sides) are drawn as plain fills. */
const TINY_PX = 3;

export interface RoomLayer {
  index: SheetIndex;
  /** Map rectangle in view; only rooms touching it are drawn. */
  view: Rect;
  camera: Camera;
  dpr: number;
  theme: Theme;
  selection: ReadonlySet<string>;
  /** Rooms in a gesture that would be refused (overlaps set to Block). */
  blocked: ReadonlySet<string>;
  /** Bounds (map units) to draw resize handles around, or null. */
  handles: Rect | null;
}

function toScreen(cam: Camera, r: Rect, dpr: number): Rect {
  // Snap edges to device pixels so outlines stay crisp.
  const x0 = Math.round((r.x - cam.x) * cam.zoom * dpr) / dpr;
  const y0 = Math.round((r.y - cam.y) * cam.zoom * dpr) / dpr;
  const x1 = Math.round((r.x + r.width - cam.x) * cam.zoom * dpr) / dpr;
  const y1 = Math.round((r.y + r.height - cam.y) * cam.zoom * dpr) / dpr;
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

export function roomColor(room: Room, theme: Theme): string {
  return room.color ?? theme.room.color;
}

/** Draws visible rooms in order, batching consecutive rooms of one colour into one path. */
export function drawRooms(ctx: CanvasRenderingContext2D, L: RoomLayer): Room[] {
  const rooms = L.index.roomsIn(L.view);
  const { theme, camera, dpr } = L;
  const radius = theme.room.cornerRadius;
  let i = 0;
  while (i < rooms.length) {
    const color = roomColor(rooms[i]!, theme);
    let j = i;
    const outline = new Path2D();
    const tiny = new Path2D();
    let hasOutline = false;
    let hasTiny = false;
    while (j < rooms.length && roomColor(rooms[j]!, theme) === color) {
      for (const part of rooms[j]!.parts) {
        const b = partBounds(part);
        if (!b) continue;
        const s = toScreen(camera, b, dpr);
        if (s.width < TINY_PX && s.height < TINY_PX) {
          tiny.rect(s.x, s.y, Math.max(s.width, 1 / dpr), Math.max(s.height, 1 / dpr));
          hasTiny = true;
        } else {
          const r = Math.min(radius, s.width / 4, s.height / 4);
          if (r >= 1) outline.roundRect(s.x, s.y, s.width, s.height, r);
          else outline.rect(s.x, s.y, s.width, s.height);
          hasOutline = true;
        }
      }
      j++;
    }
    ctx.fillStyle = color;
    ctx.strokeStyle = color;
    if (hasOutline) {
      ctx.globalAlpha = theme.room.fillOpacity;
      ctx.fill(outline);
      ctx.globalAlpha = 1;
      ctx.lineWidth = theme.room.outlineWidth;
      ctx.stroke(outline);
    }
    if (hasTiny) {
      ctx.globalAlpha = Math.min(1, theme.room.fillOpacity * 2.5);
      ctx.fill(tiny);
      ctx.globalAlpha = 1;
    }
    i = j;
  }
  return rooms;
}

/**
 * Overlaps are never silent: each overlapping area is filled in the warning
 * colour with a marker, and the rooms involved get a dashed warning outline.
 */
export function drawOverlaps(ctx: CanvasRenderingContext2D, L: RoomLayer, visible: Room[]): number {
  const { index, camera, dpr, theme } = L;
  const color = theme.overlap.color;
  const areas = new Path2D();
  const outlines = new Path2D();
  const markers: { x: number; y: number }[] = [];
  let count = 0;
  for (const room of visible) {
    const others = index.overlapsOf(room.id);
    if (others.size === 0) continue;
    for (const part of room.parts) {
      const b = partBounds(part);
      if (b) {
        const s = toScreen(camera, b, dpr);
        outlines.rect(s.x, s.y, s.width, s.height);
      }
    }
    for (const otherId of others) {
      // Each pair once: draw it from the room that comes first in drawing order.
      if (index.zOf(otherId) < index.zOf(room.id)) continue;
      const other = index.room(otherId);
      if (!other) continue;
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
  const p = new Path2D();
  for (const id of L.blocked) {
    const room = L.index.room(id);
    if (!room) continue;
    for (const part of room.parts) {
      const b = partBounds(part);
      if (b) {
        const s = toScreen(L.camera, b, L.dpr);
        p.rect(s.x, s.y, s.width, s.height);
      }
    }
  }
  ctx.fillStyle = L.theme.overlap.color;
  ctx.globalAlpha = 0.3;
  ctx.fill(p);
  ctx.globalAlpha = 1;
  ctx.strokeStyle = L.theme.overlap.color;
  ctx.lineWidth = 2.5;
  ctx.stroke(p);
}

export function drawSelection(ctx: CanvasRenderingContext2D, L: RoomLayer): void {
  const { theme, camera, dpr } = L;
  if (L.selection.size > 0) {
    const p = new Path2D();
    for (const id of L.selection) {
      const room = L.index.room(id);
      const b = room && roomBounds(room);
      if (!b) continue;
      const s = toScreen(camera, b, dpr);
      // Offset by half a pixel so a 1px line sits on device pixels.
      p.rect(s.x - 2.5, s.y - 2.5, s.width + 5, s.height + 5);
    }
    ctx.strokeStyle = theme.selection.color;
    ctx.lineWidth = 1;
    ctx.stroke(p);
  }
  if (L.handles) {
    const s = toScreen(camera, L.handles, dpr);
    const half = HANDLE_SIZE / 2;
    ctx.fillStyle = theme.selection.handleFill;
    ctx.strokeStyle = theme.selection.color;
    ctx.lineWidth = 1.5;
    for (const h of handlePoints(s)) {
      ctx.fillRect(h.x - half, h.y - half, HANDLE_SIZE, HANDLE_SIZE);
      ctx.strokeRect(h.x - half, h.y - half, HANDLE_SIZE, HANDLE_SIZE);
    }
  }
}

/** Size label shown while drawing or resizing, e.g. "6 × 4 cells". */
export function drawMeasure(ctx: CanvasRenderingContext2D, rect: Rect, text: string, L: RoomLayer): void {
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

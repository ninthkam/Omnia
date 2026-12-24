import type { DoorSegment } from '../geometry/doors';
import type { DoorEntry, SheetIndex } from '../editor/sheetIndex';
import type { Door, DoorType, Rect, Requirement, Side, Vec } from '../model/types';
import type { Theme } from '../themes/theme';
import type { Camera } from '../view/camera';
import { layerGroups } from './paths';

/** Doors shorter than this on screen are not drawn; below GLYPH_MIN_PX they are plain bars. */
const MIN_PX = 2;
const GLYPH_MIN_PX = 12;

const NORMAL: Record<Side, Vec> = { n: { x: 0, y: -1 }, s: { x: 0, y: 1 }, e: { x: 1, y: 0 }, w: { x: -1, y: 0 } };

export interface DoorLayer {
  index: SheetIndex;
  view: Rect;
  camera: Camera;
  theme: Theme;
  requirements: ReadonlyMap<string, Requirement>;
  selection: ReadonlySet<string>;
  /** Doors to leave out (an open level draws its own openings). */
  skip?: ReadonlySet<string>;
}

/** The colour a door is drawn in: its requirement's for locked doors and gates, else the theme's. */
export function doorColor(door: Door, theme: Theme, requirements: ReadonlyMap<string, Requirement>): string {
  if ((door.type === 'locked' || door.type === 'gate') && door.requirementId) {
    return requirements.get(door.requirementId)?.color ?? theme.door.color;
  }
  return theme.door.color;
}

function toScreen(cam: Camera, p: Vec): Vec {
  return { x: (p.x - cam.x) * cam.zoom, y: (p.y - cam.y) * cam.zoom };
}

/** Draws the doors in view. Returns how many were drawn. */
export function drawDoors(ctx: CanvasRenderingContext2D, L: DoorLayer): number {
  const { index, camera, theme } = L;
  const groups = layerGroups(ctx, 'doors', index);
  let drawn = 0;
  for (const entry of index.doorsIn(L.view)) {
    if (L.skip?.has(entry.door.id)) continue;
    const a = toScreen(camera, entry.seg.a);
    const b = toScreen(camera, entry.seg.b);
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len < MIN_PX) continue;
    const alpha = index.layer(entry.door.layerId)?.opacity ?? 1;
    if (alpha <= 0) continue;
    groups.enter(entry.door.layerId);
    ctx.globalAlpha = alpha;
    drawDoorShape(ctx, a, b, entry.door.type, entry.door, doorColor(entry.door, theme, L.requirements), theme, len >= GLYPH_MIN_PX, !entry.onWall);
    if (L.selection.has(entry.door.id)) drawDoorSelection(ctx, a, b, theme);
    drawn++;
  }
  groups.close();
  ctx.globalAlpha = 1;
  return drawn;
}

/** One door in screen space (also used for the Door tool's preview). */
export function drawDoorShape(
  ctx: CanvasRenderingContext2D,
  a: Vec,
  b: Vec,
  type: DoorType,
  door: Pick<Door, 'side' | 'direction'>,
  color: string,
  theme: Theme,
  glyphs: boolean,
  offWall = false,
): void {
  const th = theme.door.thickness;
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  const ux = (b.x - a.x) / len;
  const uy = (b.y - a.y) / len;
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };

  // Cut the wall: a gap in the background colour, then the bar inside it.
  ctx.lineCap = 'butt';
  ctx.setLineDash([]);
  ctx.strokeStyle = theme.canvas.background;
  ctx.lineWidth = th + 1;
  line(ctx, a, b);

  if (offWall) {
    // A door whose wall is no longer an outer wall: warning colour, dashed.
    ctx.strokeStyle = theme.overlap.color;
    ctx.lineWidth = th;
    ctx.setLineDash([4, 3]);
    line(ctx, a, b);
    ctx.setLineDash([]);
    return;
  }

  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  switch (type) {
    case 'secret': {
      const saved = ctx.globalAlpha;
      ctx.globalAlpha = saved * theme.door.secretOpacity;
      ctx.lineWidth = th - 1;
      ctx.setLineDash([2, 3]);
      line(ctx, a, b);
      ctx.setLineDash([]);
      ctx.globalAlpha = saved;
      return;
    }
    case 'breakable': {
      // A jagged "cracked" line along the wall.
      const amp = th / 2;
      const step = 5;
      const n = Math.max(2, Math.round(len / step));
      ctx.lineWidth = 2;
      ctx.lineJoin = 'miter';
      ctx.beginPath();
      for (let i = 0; i <= n; i++) {
        const t = (i / n) * len;
        const off = i === 0 || i === n ? 0 : (i % 2 ? amp : -amp);
        const x = a.x + ux * t - uy * off;
        const y = a.y + uy * t + ux * off;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      return;
    }
    default:
      ctx.lineWidth = th;
      line(ctx, a, b);
  }
  if (!glyphs) return;

  const g = theme.door.glyph;
  const ink = theme.canvas.background;
  if (type === 'locked') {
    // Padlock: a body and a shackle, on a dark disc so it reads on any wall.
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.arc(mid.x, mid.y, g * 0.85, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.fillRect(mid.x - g / 2, mid.y - g / 2 + 1, g, g - 1);
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(mid.x, mid.y - g / 2 + 1, g / 3, Math.PI, 0);
    ctx.stroke();
    ctx.fillStyle = ink;
    ctx.fillRect(mid.x - 0.8, mid.y - 0.5, 1.6, 3);
  } else if (type === 'gate') {
    const r = g * 0.7;
    ctx.beginPath();
    ctx.moveTo(mid.x, mid.y - r);
    ctx.lineTo(mid.x + r, mid.y);
    ctx.lineTo(mid.x, mid.y + r);
    ctx.lineTo(mid.x - r, mid.y);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1;
    ctx.stroke();
  } else if (type === 'oneWay') {
    // Arrow across the wall, pointing the way you can pass.
    const nrm = NORMAL[door.side];
    const dir = door.direction === 'out' ? 1 : -1;
    const nx = nrm.x * dir;
    const ny = nrm.y * dir;
    const tip = { x: mid.x + nx * g, y: mid.y + ny * g };
    const back = { x: mid.x - nx * (g * 0.4), y: mid.y - ny * (g * 0.4) };
    ctx.beginPath();
    ctx.moveTo(tip.x, tip.y);
    ctx.lineTo(back.x + -ny * g * 0.75, back.y + nx * g * 0.75);
    ctx.lineTo(back.x - -ny * g * 0.75, back.y - nx * g * 0.75);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}

function drawDoorSelection(ctx: CanvasRenderingContext2D, a: Vec, b: Vec, theme: Theme): void {
  const pad = theme.door.thickness / 2 + 4;
  const x0 = Math.min(a.x, b.x) - pad;
  const y0 = Math.min(a.y, b.y) - pad;
  ctx.globalAlpha = 1;
  ctx.strokeStyle = theme.selection.color;
  ctx.lineWidth = 1;
  ctx.setLineDash([]);
  ctx.strokeRect(Math.round(x0) + 0.5, Math.round(y0) + 0.5, Math.round(Math.abs(b.x - a.x) + pad * 2), Math.round(Math.abs(b.y - a.y) + pad * 2));
}

/** The Door tool's preview: the wall it would go on, and the door itself. */
export interface DoorGhost {
  seg: DoorSegment;
  type: DoorType;
  direction: 'out' | 'in';
  color: string;
  /** False when the door cannot go there (it would overlap another door). */
  ok: boolean;
}

export function drawDoorGhost(ctx: CanvasRenderingContext2D, ghost: DoorGhost, camera: Camera, theme: Theme): void {
  const a = toScreen(camera, ghost.seg.a);
  const b = toScreen(camera, ghost.seg.b);
  ctx.globalAlpha = 0.75;
  drawDoorShape(ctx, a, b, ghost.type, { side: ghost.seg.side, direction: ghost.direction }, ghost.ok ? ghost.color : theme.overlap.color, theme, true);
  ctx.globalAlpha = 1;
}

function line(ctx: CanvasRenderingContext2D, a: Vec, b: Vec): void {
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();
}

export type { DoorEntry };

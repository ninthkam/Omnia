import { DOOR_TYPE_LABELS, doorLabel, usesRequirement } from '../commands/doors';
import type { Opening, wallsWithGaps } from '../geometry/openings';
import type { Rect, Side, Vec } from '../model/types';
import { hasNow } from '../play/items';
import { stateOf } from '../play/signals';
import type { Theme } from '../themes/theme';
import { worldToScreen } from '../view/camera';
import { doorColor, drawDoorShape } from './doors';
import { fontAt } from './items';
import type { LevelScene } from './level';
import { newPath } from './paths';

/** The walls of a level, and what is in the gaps its doors leave in them. */

const OUT: Record<Side, Vec> = { n: { x: 0, y: -1 }, s: { x: 0, y: 1 }, e: { x: 1, y: 0 }, w: { x: -1, y: 0 } };
/** Openings shorter than this on screen have no label. */
const LABEL_MIN_PX = 14;

/**
 * Fades what is drawn so far into the background, wherever `paint` paints
 * (1 clears it). In a picture without a background it is made see-through
 * instead.
 */
export function fadeBack(ctx: CanvasRenderingContext2D, s: Pick<LevelScene, 'theme' | 'picture'>, amount: number, paint: () => void): void {
  const clear = s.picture !== undefined && !s.picture.background;
  if (clear) ctx.globalCompositeOperation = 'destination-out';
  ctx.globalAlpha = amount;
  ctx.fillStyle = ctx.strokeStyle = s.theme.canvas.background;
  paint();
  ctx.globalAlpha = 1;
  if (clear) ctx.globalCompositeOperation = 'source-over';
}

export function onScreen(o: Opening, view: Rect): boolean {
  const { a, b } = o.seg;
  return b.x >= view.x && a.x <= view.x + view.width && b.y >= view.y && a.y <= view.y + view.height;
}

export function drawWallPieces(ctx: CanvasRenderingContext2D, s: LevelScene, walls: ReturnType<typeof wallsWithGaps>, color: string): void {
  const { theme, camera, dpr } = s;
  const w = theme.level.wallWidth;
  const snap = (v: number) => Math.round(v * dpr) / dpr;
  const path = newPath(ctx);
  for (const p of walls) {
    const a = worldToScreen(camera, p.a);
    const b = worldToScreen(camera, p.b);
    // Run past corners by half a wall so they are filled; stop square at openings.
    const ea = p.cornerA ? w / 2 : 0;
    const eb = p.cornerB ? w / 2 : 0;
    const flat = p.side === 'n' || p.side === 's';
    path.moveTo(snap(a.x) - (flat ? ea : 0), snap(a.y) - (flat ? 0 : ea));
    path.lineTo(snap(b.x) + (flat ? eb : 0), snap(b.y) + (flat ? 0 : eb));
  }
  ctx.lineCap = 'butt';
  ctx.setLineDash([]);
  ctx.strokeStyle = color;
  const glow = theme.room.glow;
  if (glow) {
    ctx.globalAlpha = glow.opacity;
    ctx.lineWidth = w + glow.width;
    ctx.stroke(path);
  }
  ctx.globalAlpha = 1;
  ctx.lineWidth = w;
  ctx.stroke(path);
}

/** What a door is while its level is played: null for one that is as it is drawn. */
export type DoorState = 'shut' | 'open' | null;

/** A door as it is now. One that was set off, or whose key or ability the player has, is an open door, except that one-way doors stay what they are. A wire counts for more than a key. */
export function openingNow(o: Opening, { signals, items }: Pick<LevelScene, 'signals' | 'items'>): [Opening, DoorState] {
  const state = signals ? stateOf(signals, o.door.id) : null;
  if (state === null) {
    const { type, requirementId } = o.door;
    return items && usesRequirement(type) && requirementId && hasNow(items, requirementId) ? [{ ...o, door: { ...o.door, type: 'open' } }, 'open'] : [o, null];
  }
  if (state === 'waits') return [o, 'shut'];
  return [o.door.type === 'oneWay' ? o : { ...o, door: { ...o.door, type: 'open' } }, 'open'];
}

/** What is in the gap: nothing for an open door, else its type, drawn larger than on the map. An open door that waits for a trigger is a bar. */
export function drawOpening(ctx: CanvasRenderingContext2D, s: LevelScene, o: Opening, state: DoorState = null): boolean {
  const { theme, camera } = s;
  const a = worldToScreen(camera, o.seg.a);
  const b = worldToScreen(camera, o.seg.b);
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  if (len < 2) return false;
  const color = doorColor(o.door, theme, s.requirements);
  if (o.onWall) {
    // Clear the neighbour's outline from the gap, so an open door is really open.
    ctx.lineCap = 'butt';
    ctx.setLineDash([]);
    ctx.lineWidth = theme.level.wallWidth;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    fadeBack(ctx, s, 1, () => ctx.stroke());
    // Short ends pointing outwards mark the passage on both sides of the gap.
    const n = OUT[o.side];
    const w = theme.level.wallWidth;
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (const p of [a, b]) {
      ctx.moveTo(p.x - n.x * w, p.y - n.y * w);
      ctx.lineTo(p.x + n.x * w * 2, p.y + n.y * w * 2);
    }
    ctx.stroke();
    if (o.door.type === 'open') {
      if (state !== 'shut') return true;
      ctx.strokeStyle = theme.level.logic;
      ctx.lineWidth = Math.max(theme.level.doorThickness, theme.level.wallWidth);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      return true;
    }
  }
  const big: Theme = { ...theme, door: { ...theme.door, thickness: theme.level.doorThickness, glyph: theme.level.doorGlyph } };
  drawDoorShape(ctx, a, b, o.door.type, o.door, color, big, len >= theme.level.doorGlyph * 1.5, !o.onWall);
  return true;
}

/** The two lines beside an opening: where it leads, and what it takes to pass. */
export function openingText(o: Opening, roomName: string | null, requirement: string | null, state: DoorState = null): [string, string] {
  const inward = o.door.type === 'oneWay' && o.direction === 'in';
  const to = o.toRoomId ? `${inward ? 'from' : 'to'} ${roomName || 'unnamed room'}` : inward ? 'Entrance' : 'Exit';
  if (!o.onWall) return [to, 'Not on an outer wall'];
  const { type } = o.door;
  if (type === 'open') return [to, state === 'shut' ? 'Shut' : state === 'open' ? 'Open' : ''];
  const kind = type === 'oneWay' ? `${DOOR_TYPE_LABELS.oneWay}, ${o.direction}` : doorLabel({ ...o.door, side: o.side });
  return [to, usesRequirement(type) ? `${kind} · ${requirement ?? 'nothing set'}` : kind];
}

export function drawOpeningLabel(ctx: CanvasRenderingContext2D, s: LevelScene, o: Opening, state: DoorState = null): void {
  const { theme, camera } = s;
  const a = worldToScreen(camera, o.seg.a);
  const b = worldToScreen(camera, o.seg.b);
  if (Math.hypot(b.x - a.x, b.y - a.y) < LABEL_MIN_PX) return;
  const req = o.door.requirementId ? s.requirements.get(o.door.requirementId) : undefined;
  const lines = openingText(o, o.toRoomId ? (s.index.room(o.toRoomId)?.name ?? null) : null, req?.name ?? null, state).filter((t) => t !== '');
  const size = theme.level.labelSize;
  ctx.font = fontAt(theme.labels.roomFont, size);
  const w = Math.max(...lines.map((t) => ctx.measureText(t).width)) + 14;
  const h = lines.length * (size + 4) + 8;
  const n = OUT[o.side];
  const gap = theme.level.wallWidth * 2 + theme.level.doorGlyph;
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  // Outside the wall; inside it when there is no space outside, so the label never covers its own door.
  const place = (way: number) => ({ x: mid.x + n.x * way * (gap + w / 2) - w / 2, y: mid.y + n.y * way * (gap + h / 2) - h / 2 });
  const outside = place(1);
  const fits = n.x !== 0 ? outside.x >= 6 && outside.x + w <= s.width - 6 : outside.y >= 6 && outside.y + h <= s.height - 6;
  const at = fits ? outside : place(-1);
  const x = clamp(at.x, 6, s.width - w - 6);
  const y = clamp(at.y, 6, s.height - h - 6);
  ctx.globalAlpha = 1;
  ctx.fillStyle = theme.measure.background;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 4);
  ctx.fill();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  lines.forEach((t, i) => {
    ctx.fillStyle = i === 0 ? theme.measure.text : o.onWall ? doorColor(o.door, theme, s.requirements) : theme.overlap.color;
    ctx.fillText(t, x + w / 2, y + 4 + (size + 4) * (i + 0.5) + 0.5);
  });
  ctx.textAlign = 'start';
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

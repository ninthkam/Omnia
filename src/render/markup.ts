import { arcHalves, beatPlace, beatsOf, calloutTextAt, isArc, isCallout, isRoute, markupLine, routeKind, ROUTE_KINDS } from '../model/markup';
import { lineCurves } from '../geometry/lines';
import type { ArcElement, CalloutElement, LevelElement, RouteElement, Vec } from '../model/types';
import { NOTE_LINE_HEIGHT } from '../model/items';
import { worldToScreen } from '../view/camera';
import { fontAt } from './items';
import type { LevelScene } from './level';
import { newPath } from './paths';
import type { TerrainScene } from './terrain';

/**
 * Markup in an open level. Jumps and routes are lines over the terrain, each
 * kind with its own colour and line, so they can be told apart without the
 * colour. Beats are numbered badges that keep their size on screen. Callouts
 * go on top of everything, and their text zooms with the level.
 */

type Scene = LevelScene & TerrainScene;

/** Tiles smaller than this on screen show only the lines. */
const DETAIL_FROM_PX = 4;
/** Tiles at least this large on screen show what beats say. */
const BEAT_TEXT_FROM_PX = 10;
const BEAT_TEXT_MAX = 36;
/** Screen px from one arrow along a route to the next. */
const ARROW_EVERY_PX = 120;

/** Lines and gaps, with round ends for the dots. */
const DASHES = { intended: [], secret: [0.1, 7], return: [11, 7], arc: [6, 5] } as const;
const WIDTHS = { intended: 3, secret: 3.5, return: 3, arc: 2 } as const;
type LineKind = keyof typeof DASHES;
/** The gap between a jump's top, which can be dragged, and its tick or cross. */
const CHECK_ABOVE_PX = 8;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Radius of a beat's badge on screen, for a tile of `px`: the same size at every zoom but the furthest. Also how close a click must be. */
export function beatRadius(px: number): number {
  return clamp(px * 0.8, 5.5, 9);
}

/** The text of callouts is laid out at this size and scaled, since a font is spaced differently at each size and would not fit its box. */
export const CALLOUT_FONT_PX = 100;

const place = (s: LevelScene, v: Vec) => worldToScreen(s.camera, { x: v.x + s.origin.x, y: v.y + s.origin.y });

/** Jumps and routes among `visible`; those in `outside` take the warning colour. */
export function drawMarkupLines(ctx: CanvasRenderingContext2D, s: Scene, visible: readonly LevelElement[], outside: ReadonlySet<LevelElement>): void {
  const look = s.theme.level.markup;
  const lines = visible.filter((e): e is ArcElement | RouteElement => isArc(e) || isRoute(e));
  if (lines.length === 0) return;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const chosen = lines.filter((e) => s.elementSelection.has(e.id));
  if (chosen.length) {
    const p = newPath(ctx);
    for (const e of chosen) addLine(p, s, e);
    ctx.globalAlpha = 0.5;
    ctx.strokeStyle = s.theme.selection.color;
    ctx.lineWidth = 10;
    ctx.stroke(p);
  }
  const kindOf = (e: ArcElement | RouteElement): LineKind => (e.type === 'arc' ? 'arc' : routeKind(e));
  for (const kind of [...ROUTE_KINDS, 'arc'] as const) {
    const own = lines.filter((e) => kindOf(e) === kind);
    const color = kind === 'arc' ? look.arc : look.routes[kind];
    const [good, bad] = [own.filter((e) => !outside.has(e) && !fails(s, e)), own.filter((e) => !outside.has(e) && fails(s, e))];
    drawLines(ctx, s, good, kind, color);
    drawLines(ctx, s, bad, kind, s.theme.level.surfaces.kill.color);
    drawLines(ctx, s, own.filter((e) => outside.has(e)), kind, s.theme.overlap.color);
  }
  ctx.setLineDash([]);
  drawChecks(ctx, s, lines.filter(isArc));
  ctx.lineCap = 'butt';
  ctx.globalAlpha = 1;
}

/** Whether a jump was tried and not made. */
function fails(s: Scene, e: ArcElement | RouteElement): boolean {
  const verdict = isArc(e) ? s.jumpCheck?.(e) : null;
  return !!verdict && verdict.kind !== 'yes';
}

/** Over the top of each jump: a tick if it can be made, and a cross if not. */
function drawChecks(ctx: CanvasRenderingContext2D, s: Scene, arcs: readonly ArcElement[]): void {
  const px = s.tile * s.camera.zoom;
  if (!s.jumpCheck || px < DETAIL_FROM_PX) return;
  const { theme } = s;
  const r = beatRadius(px);
  for (const e of arcs) {
    const verdict = s.jumpCheck(e);
    if (!verdict) continue;
    const top = place(s, e.top);
    const c = { x: top.x, y: top.y - r - CHECK_ABOVE_PX };
    if (c.x < -20 || c.y < -20 || c.x > s.width + 20 || c.y > s.height + 20) continue;
    const yes = verdict.kind === 'yes';
    ctx.beginPath();
    ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
    ctx.fillStyle = yes ? theme.level.markup.arc : theme.level.surfaces.kill.color;
    ctx.strokeStyle = theme.canvas.background;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fill();
    const k = r * 0.42;
    ctx.beginPath();
    if (yes) {
      ctx.moveTo(c.x - k * 1.1, c.y + k * 0.1);
      ctx.lineTo(c.x - k * 0.25, c.y + k * 0.95);
      ctx.lineTo(c.x + k * 1.15, c.y - k * 0.85);
    } else {
      ctx.moveTo(c.x - k, c.y - k);
      ctx.lineTo(c.x + k, c.y + k);
      ctx.moveTo(c.x + k, c.y - k);
      ctx.lineTo(c.x - k, c.y + k);
    }
    ctx.lineWidth = Math.max(1.5, r * 0.26);
    ctx.stroke();
  }
}

function drawLines(ctx: CanvasRenderingContext2D, s: Scene, lines: readonly (ArcElement | RouteElement)[], kind: LineKind, color: string): void {
  if (lines.length === 0) return;
  const detailed = s.tile * s.camera.zoom >= DETAIL_FROM_PX;
  const p = newPath(ctx);
  const heads = newPath(ctx);
  for (const e of lines) {
    addLine(p, s, e);
    if (detailed) addArrows(heads, s, e);
  }
  const width = detailed ? WIDTHS[kind] : 1.5;
  ctx.setLineDash([]);
  ctx.globalAlpha = 0.6;
  ctx.strokeStyle = s.theme.canvas.background;
  ctx.lineWidth = width + 3;
  ctx.stroke(p);
  ctx.globalAlpha = 1;
  ctx.setLineDash([...DASHES[kind]]);
  ctx.strokeStyle = ctx.fillStyle = color;
  ctx.lineWidth = width;
  ctx.stroke(p);
  ctx.setLineDash([]);
  ctx.strokeStyle = s.theme.canvas.background;
  ctx.lineWidth = 2;
  ctx.stroke(heads);
  ctx.fill(heads);
}

function addLine(p: Path2D, s: LevelScene, e: ArcElement | RouteElement): void {
  if (e.type === 'arc') {
    const from = place(s, e.from);
    p.moveTo(from.x, from.y);
    for (const [, c, b] of arcHalves(e)) curveTo(p, s, c, b);
    return;
  }
  const curves = lineCurves(e.points);
  const start = place(s, e.points[0]!);
  p.moveTo(start.x, start.y);
  curves.forEach((c, i) => {
    const to = e.points[i + 1]!;
    if (c) return curveTo(p, s, c, to);
    const q = place(s, to);
    p.lineTo(q.x, q.y);
  });
}

function curveTo(p: Path2D, s: LevelScene, c: readonly [Vec, Vec], to: Vec): void {
  const [a, b, q] = [place(s, c[0]), place(s, c[1]), place(s, to)];
  p.bezierCurveTo(a.x, a.y, b.x, b.y, q.x, q.y);
}

/** An arrow at the end, and on a route one every so often on the way, with a dot where it starts. */
function addArrows(p: Path2D, s: LevelScene, e: ArcElement | RouteElement): void {
  const line = markupLine(e);
  const { zoom } = s.camera;
  const radius = beatRadius(s.tile * zoom);
  const size = radius * (e.type === 'arc' ? 0.88 : 1);
  // An arrow half under a badge only makes both harder to read.
  const badges = e.type === 'route' ? e.beats.map((b) => place(s, beatPlace(e, b))) : [];
  const steps = line.slice(1).map((b, i) => Math.hypot(b.x - line[i]!.x, b.y - line[i]!.y) * zoom);
  const total = steps.reduce((a, b) => a + b, 0);
  const count = e.type === 'arc' ? 0 : Math.floor(total / ARROW_EVERY_PX);
  let along = 0;
  let next = 1;
  steps.forEach((long, i) => {
    const [a, b] = [line[i]!, line[i + 1]!];
    while (long > 0 && next <= count && (total * next) / (count + 1) <= along + long) {
      const t = ((total * next) / (count + 1) - along) / long;
      const c = place(s, { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      if (!badges.some((q) => Math.hypot(q.x - c.x, q.y - c.y) < radius + size * 1.2)) head(p, c, Math.atan2(b.y - a.y, b.x - a.x), size);
      next++;
    }
    along += long;
  });
  // The last bit may be a sliver, so the way it points is taken from a little further back.
  const end = line.at(-1)!;
  const back = line.findLast((v) => Math.hypot(v.x - end.x, v.y - end.y) * zoom >= size) ?? line[0]!;
  const tip = place(s, end);
  const way = Math.atan2(end.y - back.y, end.x - back.x);
  head(p, { x: tip.x - Math.cos(way) * size * 0.6, y: tip.y - Math.sin(way) * size * 0.6 }, way, size);
  if (e.type === 'arc') return;
  const start = place(s, line[0]!);
  p.moveTo(start.x + size / 2, start.y);
  p.arc(start.x, start.y, size / 2, 0, Math.PI * 2);
}

function head(p: Path2D, c: Vec, way: number, size: number): void {
  const [x, y] = [Math.cos(way) * size, Math.sin(way) * size];
  p.moveTo(c.x + x * 0.6, c.y + y * 0.6);
  p.lineTo(c.x - x * 0.6 - y * 0.7, c.y - y * 0.6 + x * 0.7);
  p.lineTo(c.x - x * 0.6 + y * 0.7, c.y - y * 0.6 - x * 0.7);
  p.closePath();
}

/** The names of routes, and their beats: a number, and what happens there once there is room for it. */
export function drawBeats(ctx: CanvasRenderingContext2D, s: Scene, visible: readonly LevelElement[], outside: ReadonlySet<LevelElement>): void {
  const px = s.tile * s.camera.zoom;
  const routes = visible.filter(isRoute);
  if (routes.length === 0) return;
  const { theme } = s;
  const radius = beatRadius(px);
  ctx.globalAlpha = 1;
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  const text = (t: string, x: number, y: number, color: string) => {
    ctx.strokeStyle = theme.canvas.background;
    ctx.lineWidth = 4;
    ctx.strokeText(t, x, y);
    ctx.fillStyle = color;
    ctx.fillText(t, x, y);
  };
  for (const e of routes) {
    const color = outside.has(e) ? theme.overlap.color : theme.level.markup.routes[routeKind(e)];
    if (px < DETAIL_FROM_PX) {
      ctx.fillStyle = color;
      for (const b of e.beats) {
        const c = place(s, beatPlace(e, b));
        ctx.fillRect(c.x - 2, c.y - 2, 4, 4);
      }
      continue;
    }
    if (e.name) {
      const at = place(s, e.points[0]!);
      ctx.font = fontAt(theme.note.font, radius * 1.33);
      ctx.textAlign = 'left';
      text(e.name, at.x - 4, at.y - radius * 1.7, color);
    }
    beatsOf(e).forEach((b, i) => {
      const c = place(s, beatPlace(e, b));
      if (c.x < -300 || c.y < -20 || c.x > s.width + 20 || c.y > s.height + 20) return;
      if (b.id === s.selectedBeat) {
        ctx.beginPath();
        ctx.arc(c.x, c.y, radius + 4, 0, Math.PI * 2);
        ctx.fillStyle = theme.selection.color;
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(c.x, c.y, radius, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.strokeStyle = theme.canvas.background;
      ctx.lineWidth = 2;
      ctx.fill();
      ctx.stroke();
      ctx.font = fontAt(theme.note.font, radius * (i < 9 ? 1.33 : 1.1));
      ctx.textAlign = 'center';
      ctx.fillStyle = theme.canvas.background;
      ctx.fillText(String(i + 1), c.x, c.y + 0.5);
      if (!b.text || px < BEAT_TEXT_FROM_PX) return;
      ctx.font = fontAt(theme.note.font, 11);
      ctx.textAlign = 'left';
      text(b.text.length > BEAT_TEXT_MAX ? `${b.text.slice(0, BEAT_TEXT_MAX - 1).trimEnd()}…` : b.text, c.x + radius + 5, c.y + 0.5, theme.level.markup.callout.text);
    });
  }
  ctx.textAlign = 'start';
}

/** Callouts, on top of everything. The one being typed is shown as typed so far, with its text left to the text box. */
export function drawCallouts(ctx: CanvasRenderingContext2D, s: Scene, visible: readonly LevelElement[], outside: ReadonlySet<LevelElement>): void {
  const typing = s.calloutTyping;
  for (const e of visible) if (isCallout(e) && e.id !== typing?.id) drawCallout(ctx, s, e, outside.has(e), true);
  if (typing) drawCallout(ctx, s, typing, false, false);
  ctx.globalAlpha = 1;
  ctx.setLineDash([]);
  ctx.textAlign = 'start';
}

function drawCallout(ctx: CanvasRenderingContext2D, s: Scene, e: CalloutElement, outside: boolean, words: boolean): void {
  const look = s.theme.level.markup;
  const { zoom } = s.camera;
  const color = outside ? s.theme.overlap.color : e.idea ? look.idea : look.callout.line;
  const box = s.terrain.calloutBox(e);
  const at = place(s, box);
  const [w, h] = [box.width * zoom, box.height * zoom];
  const [spot, to] = [place(s, e), place(s, e.to)];
  const radius = Math.min(5, h / 4);
  ctx.globalAlpha = 1;
  ctx.setLineDash([]);
  // The leader, with a dark edge so it shows over any terrain.
  for (const [style, width] of [[s.theme.canvas.background, 4.5], [color, 1.5]] as const) {
    ctx.strokeStyle = style;
    ctx.lineWidth = width;
    if (style === color && e.idea) ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(spot.x, spot.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
  }
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(spot.x, spot.y, 3.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = look.callout.fill;
  ctx.beginPath();
  ctx.roundRect(at.x, at.y, w, h, radius);
  ctx.fill();
  ctx.stroke();
  const px = e.size * zoom;
  const first = place(s, calloutTextAt(e, box));
  const line = px * NOTE_LINE_HEIGHT;
  if (px < s.theme.note.minTextPx) {
    // Too small to read: faint bars, as on the map.
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = look.callout.text;
    if (words) box.lines.forEach((t, i) => t && ctx.fillRect(first.x, first.y + line * (i + 0.35), Math.min(w - (first.x - at.x) * 2, t.length * px * 0.5), Math.max(0.75, px * 0.3)));
    return;
  }
  ctx.save();
  ctx.translate(first.x, first.y);
  ctx.scale(px / CALLOUT_FONT_PX, px / CALLOUT_FONT_PX);
  const row = CALLOUT_FONT_PX * NOTE_LINE_HEIGHT;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  if (e.idea) {
    ctx.font = fontAt(s.theme.note.font, CALLOUT_FONT_PX * 0.72);
    ctx.fillStyle = color;
    ctx.fillText('IDEA', 0, -row * 0.5);
  }
  if (words) {
    ctx.font = fontAt(s.theme.note.font, CALLOUT_FONT_PX);
    ctx.fillStyle = look.callout.text;
    box.lines.forEach((t, i) => ctx.fillText(t, 0, row * (i + 0.5)));
  }
  ctx.restore();
}

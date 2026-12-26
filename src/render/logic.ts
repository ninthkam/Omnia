import { isArea, isTrigger, isWire, triggerKind, wireLine, wireTo } from '../model/logic';
import { isItem } from '../model/terrain';
import type { Id, LevelElement, Rect, TriggerElement, TriggerKind, Vec, WireElement } from '../model/types';
import { worldToScreen } from '../view/camera';
import { mixColor } from './color';
import { fontAt } from './items';
import type { LevelScene } from './level';
import { newPath } from './paths';
import type { TerrainScene } from './terrain';

/**
 * Logic in an open level: levers, pressure plates and areas, and the wires
 * from them to what they set off. Wires have a line of their own (long and
 * short dashes, a plug at one end and an arrow at the other), so they can be
 * told from routes and jumps without the colour.
 */

type Scene = LevelScene & TerrainScene;

/** Tiles smaller than this on screen show only the lines and simple marks. */
const DETAIL_FROM_PX = 4;
/** Tiles at least this large on screen show what wires say. */
const TEXT_FROM_PX = 10;
const TEXT_MAX = 36;
const DASH = [9, 3, 2, 3];

/** A wire being drawn: what it starts from, where the pointer is (from the level's origin), and what it would join. */
export interface WireDraft {
  from: Id;
  to: Vec;
  target: Id | null;
}

/** What a click with the Logic tool would place. Its box is measured from the level's origin. */
export interface TriggerGhost {
  kind: TriggerKind;
  box: Rect;
}

const place = (s: LevelScene, v: Vec) => worldToScreen(s.camera, { x: v.x + s.origin.x, y: v.y + s.origin.y });

function boxOnScreen(s: LevelScene, r: Rect): Rect {
  const at = place(s, r);
  return { x: at.x, y: at.y, width: r.width * s.camera.zoom, height: r.height * s.camera.zoom };
}

/** Areas among `visible`: a faint fill, a dashed edge and firm corners. Those in `outside` take the warning colour. */
export function drawAreas(ctx: CanvasRenderingContext2D, s: Scene, visible: readonly LevelElement[], outside: ReadonlySet<LevelElement>): void {
  const areas = visible.filter(isArea);
  if (areas.length === 0) return;
  drawAreaSet(ctx, s, areas.filter((e) => !outside.has(e)), s.theme.level.logic);
  drawAreaSet(ctx, s, areas.filter((e) => outside.has(e)), s.theme.overlap.color);
}

function drawAreaSet(ctx: CanvasRenderingContext2D, s: LevelScene, areas: readonly Rect[], color: string): void {
  if (areas.length === 0) return;
  const p = newPath(ctx);
  const corners = newPath(ctx);
  for (const e of areas) {
    const r = boxOnScreen(s, e);
    p.rect(r.x, r.y, r.width, r.height);
    const c = Math.min(12, r.width / 3, r.height / 3);
    for (const [x, y, dx, dy] of [[r.x, r.y, c, c], [r.x + r.width, r.y, -c, c], [r.x, r.y + r.height, c, -c], [r.x + r.width, r.y + r.height, -c, -c]] as const) {
      corners.moveTo(x + dx, y);
      corners.lineTo(x, y);
      corners.lineTo(x, y + dy);
    }
  }
  ctx.fillStyle = ctx.strokeStyle = color;
  ctx.globalAlpha = 0.09;
  ctx.fill(p, 'nonzero');
  ctx.globalAlpha = 0.8;
  ctx.lineWidth = 1.25;
  ctx.setLineDash([3, 4]);
  ctx.stroke(p);
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;
  ctx.lineWidth = 2.5;
  ctx.lineCap = 'round';
  ctx.stroke(corners);
  ctx.lineCap = 'butt';
}

/** Levers and pressure plates among `visible`. */
export function drawTriggers(ctx: CanvasRenderingContext2D, s: Scene, visible: readonly LevelElement[], outside: ReadonlySet<LevelElement>): void {
  const own = visible.filter((e): e is TriggerElement => isTrigger(e) && !isArea(e));
  if (own.length === 0) return;
  drawTriggerSet(ctx, s, own.filter((e) => !outside.has(e)), s.theme.level.logic);
  drawTriggerSet(ctx, s, own.filter((e) => outside.has(e)), s.theme.overlap.color);
}

function drawTriggerSet(ctx: CanvasRenderingContext2D, s: LevelScene, own: readonly TriggerElement[], color: string): void {
  if (own.length === 0) return;
  const solid = newPath(ctx);
  const soft = newPath(ctx);
  const sticks = newPath(ctx);
  for (const e of own) addTrigger({ solid, soft, sticks }, boxOnScreen(s, e), triggerKind(e), s.signals?.byId.get(e.id)?.on);
  ctx.globalAlpha = 1;
  ctx.setLineDash([]);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  // A dark edge, so they show over any ground.
  ctx.strokeStyle = s.theme.canvas.background;
  ctx.lineWidth = 3;
  ctx.stroke(solid);
  ctx.stroke(soft);
  const stick = Math.max(1.5, s.tile * s.camera.zoom * 0.12);
  ctx.lineWidth = stick + 3;
  ctx.stroke(sticks);
  ctx.strokeStyle = ctx.fillStyle = color;
  ctx.lineWidth = stick;
  ctx.stroke(sticks);
  ctx.fill(solid);
  ctx.fillStyle = mixColor(s.theme.canvas.background, color, 0.45);
  ctx.fill(soft);
  ctx.lineCap = 'butt';
}

function addTrigger(p: { solid: Path2D; soft: Path2D; sticks: Path2D }, r: Rect, kind: TriggerKind, on = false): void {
  const bottom = r.y + r.height;
  if (kind === 'plate') {
    // A cap that goes down into its frame.
    const h = Math.max(3, r.height);
    p.soft.rect(r.x, bottom - h * 0.45, r.width, h * 0.45);
    p.solid.rect(r.x + r.width * 0.08, bottom - h * (on ? 0.6 : 1), r.width * 0.84, h * (on ? 0.15 : 0.55));
    return;
  }
  const c = r.x + r.width / 2;
  const base = r.height * 0.26;
  // Pulled over to the other side.
  const knob = { x: c + r.width * (on ? -0.28 : 0.28), y: r.y + r.height * 0.2 };
  p.sticks.moveTo(c, bottom - base);
  p.sticks.lineTo(knob.x, knob.y);
  const k = Math.max(1.5, r.width * 0.15);
  p.solid.moveTo(knob.x + k, knob.y);
  p.solid.arc(knob.x, knob.y, k, 0, Math.PI * 2);
  p.soft.rect(r.x + r.width * 0.12, bottom - base, r.width * 0.76, base);
}

/** A plus on every item that only appears when something sets it off. */
export function drawAppearing(ctx: CanvasRenderingContext2D, s: Scene, visible: readonly LevelElement[]): void {
  const px = s.tile * s.camera.zoom;
  if (px < DETAIL_FROM_PX * 2) return;
  const disc = newPath(ctx);
  const plus = newPath(ctx);
  let any = false;
  for (const e of visible) {
    if (!isItem(e) || !s.terrain.isSetOff(e.id)) continue;
    any = true;
    const half = (e.size * s.camera.zoom) / 2;
    const c = place(s, e);
    const r = Math.max(4, Math.min(8, half * 0.36));
    const at = { x: c.x + half * 0.82, y: c.y - half * 0.82 };
    disc.moveTo(at.x + r, at.y);
    disc.arc(at.x, at.y, r, 0, Math.PI * 2);
    const arm = r * 0.55;
    plus.moveTo(at.x - arm, at.y);
    plus.lineTo(at.x + arm, at.y);
    plus.moveTo(at.x, at.y - arm);
    plus.lineTo(at.x, at.y + arm);
  }
  if (!any) return;
  ctx.globalAlpha = 1;
  ctx.setLineDash([]);
  ctx.strokeStyle = s.theme.canvas.background;
  ctx.lineWidth = 3;
  ctx.stroke(disc);
  ctx.fillStyle = s.theme.level.logic;
  ctx.fill(disc);
  ctx.lineWidth = 1.75;
  ctx.stroke(plus);
}

/** Wires among `visible`. Loose ones take the warning colour. */
export function drawWires(ctx: CanvasRenderingContext2D, s: Scene, visible: readonly LevelElement[]): void {
  const wires = visible.filter(isWire);
  if (wires.length === 0) return;
  const paths = wires.map((w) => s.terrain.wirePath(w.id)!);
  const chosen = paths.filter((w) => s.elementSelection.has(w.wire.id));
  if (chosen.length) {
    const p = newPath(ctx);
    for (const w of chosen) addLine(p, s, w.line);
    ctx.globalAlpha = 0.5;
    ctx.setLineDash([]);
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.strokeStyle = s.theme.selection.color;
    ctx.lineWidth = 9;
    ctx.stroke(p);
  }
  drawLines(ctx, s, paths.filter((w) => !w.loose).map((w) => w.line), s.theme.level.logic, true);
  drawLines(ctx, s, paths.filter((w) => w.loose).map((w) => w.line), s.theme.overlap.color, false);
  const px = s.tile * s.camera.zoom;
  for (const w of paths) if (w.wire.text && (px >= TEXT_FROM_PX || s.elementSelection.has(w.wire.id))) drawText(ctx, s, w.wire, w.line);
  ctx.globalAlpha = 1;
  ctx.textAlign = 'start';
}

function addLine(p: Path2D, s: LevelScene, line: readonly Vec[]): void {
  line.forEach((v, i) => {
    const q = place(s, v);
    if (i === 0) p.moveTo(q.x, q.y);
    else p.lineTo(q.x, q.y);
  });
}

/** Lines with a plug where they start, and an arrow where they end, or a cross for a loose end. */
function drawLines(ctx: CanvasRenderingContext2D, s: LevelScene, lines: readonly (readonly Vec[])[], color: string, joined: boolean): void {
  if (lines.length === 0) return;
  const detailed = s.tile * s.camera.zoom >= DETAIL_FROM_PX;
  const p = newPath(ctx);
  const ends = newPath(ctx);
  const crosses = newPath(ctx);
  for (const line of lines) {
    addLine(p, s, line);
    if (!detailed) continue;
    const a = place(s, line[0]!);
    ends.moveTo(a.x + 3.5, a.y);
    ends.arc(a.x, a.y, 3.5, 0, Math.PI * 2);
    const b = place(s, line.at(-1)!);
    const back = place(s, line.at(-2)!);
    const way = Math.atan2(b.y - back.y, b.x - back.x);
    if (joined) {
      const [x, y] = [Math.cos(way), Math.sin(way)];
      ends.moveTo(b.x, b.y);
      ends.lineTo(b.x - x * 9 - y * 4.5, b.y - y * 9 + x * 4.5);
      ends.lineTo(b.x - x * 9 + y * 4.5, b.y - y * 9 - x * 4.5);
      ends.closePath();
    } else {
      crosses.moveTo(b.x - 4, b.y - 4);
      crosses.lineTo(b.x + 4, b.y + 4);
      crosses.moveTo(b.x - 4, b.y + 4);
      crosses.lineTo(b.x + 4, b.y - 4);
    }
  }
  const width = detailed ? 2 : 1.25;
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'round';
  ctx.setLineDash([]);
  ctx.globalAlpha = 0.6;
  ctx.strokeStyle = s.theme.canvas.background;
  ctx.lineWidth = width + 3;
  ctx.stroke(p);
  ctx.globalAlpha = 1;
  ctx.lineWidth = 3;
  ctx.stroke(ends);
  ctx.strokeStyle = ctx.fillStyle = color;
  ctx.lineWidth = width;
  ctx.setLineDash(DASH);
  ctx.stroke(p);
  ctx.setLineDash([]);
  ctx.fill(ends);
  ctx.lineWidth = 2.5;
  ctx.stroke(crosses);
}

/** What a wire says, beside its middle. */
function drawText(ctx: CanvasRenderingContext2D, s: LevelScene, w: WireElement, line: readonly Vec[]): void {
  const at = place(s, middleOf(line));
  const t = w.text.length > TEXT_MAX ? `${w.text.slice(0, TEXT_MAX - 1).trimEnd()}…` : w.text;
  ctx.globalAlpha = 1;
  ctx.font = fontAt(s.theme.note.font, 11);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = s.theme.canvas.background;
  ctx.lineWidth = 4;
  ctx.strokeText(t, at.x, at.y + 11);
  ctx.fillStyle = s.theme.level.logic;
  ctx.fillText(t, at.x, at.y + 11);
}

/** The place half way along a line. */
function middleOf(line: readonly Vec[]): Vec {
  const steps = line.slice(1).map((b, i) => Math.hypot(b.x - line[i]!.x, b.y - line[i]!.y));
  let left = steps.reduce((a, b) => a + b, 0) / 2;
  for (let i = 0; i < steps.length; i++) {
    const long = steps[i]!;
    if (left <= long && long > 0) {
      const [a, b] = [line[i]!, line[i + 1]!];
      return { x: a.x + ((b.x - a.x) * left) / long, y: a.y + ((b.y - a.y) * left) / long };
    }
    left -= long;
  }
  return line[0]!;
}

/** The wire being drawn. Everything it could lead to lights up, and what it would join does so more. */
export function drawWireDraft(ctx: CanvasRenderingContext2D, s: Scene, draft: WireDraft, visible: readonly LevelElement[]): void {
  const from = s.terrain.boxOfEnd(draft.from);
  if (!from) return;
  const glow = newPath(ctx);
  const ids = [...visible.filter((e) => e.id !== draft.from && s.terrain.endsWires(e)).map((e) => e.id), ...s.terrain.doors.map((d) => d.id)];
  for (const id of ids) if (id !== draft.target) addRound(glow, s, s.terrain.boxOfEnd(id)!, 5);
  ctx.setLineDash([]);
  ctx.fillStyle = ctx.strokeStyle = s.theme.level.logic;
  ctx.globalAlpha = 0.22;
  ctx.fill(glow);
  ctx.globalAlpha = 0.8;
  ctx.lineWidth = 1.5;
  ctx.stroke(glow);
  const box = draft.target === null ? null : s.terrain.boxOfEnd(draft.target);
  if (box) {
    const p = newPath(ctx);
    addRound(p, s, box, 7);
    ctx.globalAlpha = 0.4;
    ctx.fill(p);
    ctx.globalAlpha = 1;
    ctx.lineWidth = 3;
    ctx.stroke(p);
  }
  drawLines(ctx, s, [box ? wireLine(from, box) : wireTo(from, draft.to)], s.theme.level.logic, true);
}

function addRound(p: Path2D, s: LevelScene, box: Rect, pad: number): void {
  const r = boxOnScreen(s, box);
  p.roundRect(r.x - pad, r.y - pad, r.width + pad * 2, r.height + pad * 2, pad);
}

/** What a click with the Logic tool would place. */
export function drawTriggerGhost(ctx: CanvasRenderingContext2D, s: LevelScene, ghost: TriggerGhost): void {
  const r = boxOnScreen(s, ghost.box);
  const p = { solid: newPath(ctx), soft: newPath(ctx), sticks: newPath(ctx) };
  addTrigger(p, r, ghost.kind);
  ctx.globalAlpha = 0.6;
  ctx.setLineDash([]);
  ctx.lineCap = 'round';
  ctx.strokeStyle = ctx.fillStyle = s.theme.level.logic;
  ctx.lineWidth = Math.max(1.5, s.tile * s.camera.zoom * 0.12);
  ctx.stroke(p.sticks);
  ctx.fill(p.solid);
  ctx.fill(p.soft);
  ctx.lineCap = 'butt';
  ctx.globalAlpha = 1;
}

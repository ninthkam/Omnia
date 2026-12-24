import { alongEdge, type EdgeCurve } from '../geometry/curves';
import { flattenLine, nearestAlong, pointAlong } from '../geometry/lines';
import { newId } from './ids';
import { estimateText, NOTE_LINE_HEIGHT, wrapText, type MeasureText } from './items';
import type { ArcElement, Beat, CalloutElement, LevelElement, MarkupElement, Rect, RouteElement, RouteKind, Vec } from './types';

/**
 * Plain helpers over the markup in a level: jump arcs, routes with their
 * beats, and callouts (no drawing). As in terrain.ts, one that is not well
 * formed counts as unknown.
 */

/** In the order of the keys 1 to 3 while the Route tool is active. */
export const ROUTE_KINDS: readonly RouteKind[] = ['intended', 'secret', 'return'];

export const ROUTE_LABELS: Record<RouteKind, string> = { intended: 'Intended', secret: 'Secret', return: 'Return' };

const num = (v: unknown) => Number.isFinite(v);
const isVec = (v: unknown): v is Vec => !!v && num((v as Vec).x) && num((v as Vec).y);

export function isArc(e: LevelElement): e is ArcElement {
  const a = e as ArcElement;
  return e.type === 'arc' && isVec(a.from) && isVec(a.top) && isVec(a.to);
}

/** Routes already checked: with hundreds selected, each is asked about many times a frame. */
const sound = new WeakSet<LevelElement>();

export function isRoute(e: LevelElement): e is RouteElement {
  if (e.type !== 'route') return false;
  if (sound.has(e)) return true;
  const r = e as RouteElement;
  const ok = Array.isArray(r.points) && r.points.length > 1 && r.points.every(isVec) && Array.isArray(r.beats) && r.beats.every((b) => !!b && num(b.at));
  if (ok) sound.add(e);
  return ok;
}

export function isCallout(e: LevelElement): e is CalloutElement {
  const c = e as CalloutElement;
  return e.type === 'callout' && isVec(c) && isVec(c.to) && num(c.size) && typeof c.text === 'string';
}

export function isMarkup(e: LevelElement): e is MarkupElement {
  return isArc(e) || isRoute(e) || isCallout(e);
}

/** What a route is for. A kind from a later version counts as intended. */
export function routeKind(e: RouteElement): RouteKind {
  return ROUTE_KINDS.includes(e.kind) ? e.kind : 'intended';
}

// ---------------------------------------------------------------- arcs --

/** A jump rises at least this many tiles, or this share of its length. */
const RISE_TILES = 2;
const RISE = 0.25;

/** A jump from one place to another, with its top where a thrown ball's would be. */
export function arcBetween(from: Vec, to: Vec, tile: number): Pick<ArcElement, 'from' | 'top' | 'to'> {
  const rise = Math.max(RISE_TILES, Math.round((Math.abs(to.x - from.x) / tile) * RISE)) * tile;
  const y = Math.min(from.y, to.y) - rise;
  const [up, down] = [Math.sqrt(from.y - y), Math.sqrt(to.y - y)];
  return { from, top: { x: from.x + ((to.x - from.x) * up) / (up + down), y }, to };
}

/** The two halves of a jump, each part of a parabola that is level at the top. */
export function arcHalves(e: ArcElement): [Vec, EdgeCurve & object, Vec][] {
  const half = (a: Vec, b: Vec): [Vec, EdgeCurve & object, Vec] => {
    const c = { x: (a.x + b.x) / 2, y: e.top.y };
    const toward = (p: Vec) => ({ x: p.x + ((c.x - p.x) * 2) / 3, y: p.y + ((c.y - p.y) * 2) / 3 });
    return [a, [toward(a), toward(b)], b];
  };
  return [half(e.from, e.top), half(e.top, e.to)];
}

/** A jump with one end moved: the top keeps its share of the way across, and its height over the higher end. */
export function moveArcEnd(e: ArcElement, end: 'from' | 'to', dx: number, dy: number): ArcElement {
  const next = { ...e, [end]: { ...e[end], x: e[end].x + dx, y: e[end].y + dy } } as ArcElement;
  const wide = e.to.x - e.from.x;
  const share = wide === 0 ? 0.5 : (e.top.x - e.from.x) / wide;
  const lift = Math.min(next.from.y, next.to.y) - Math.min(e.from.y, e.to.y);
  return { ...next, top: { ...e.top, x: wide === 0 ? e.top.x + dx / 2 : next.from.x + (next.to.x - next.from.x) * share, y: e.top.y + lift } };
}

/** "6 across, 3 up". A drop with no rise is measured down. */
export function arcText(e: ArcElement, tile: number): string {
  const fmt = (v: number) => String(Math.round((v / tile) * 10) / 10);
  const up = e.from.y - e.top.y;
  const across = `${fmt(Math.abs(e.to.x - e.from.x))} across`;
  return up > 0 || e.to.y <= e.from.y ? `${across}, ${fmt(Math.max(0, up))} up` : `${across}, ${fmt(e.to.y - e.from.y)} down`;
}

// -------------------------------------------------------------- routes --

/** The beats of a route in the order they come: the first is number 1. */
export function beatsOf(e: RouteElement): readonly Beat[] {
  return [...e.beats].sort((a, b) => a.at - b.at);
}

/** A copy with ids of its own, for its beats too. */
export function copyElement<T extends LevelElement>(e: T): T {
  const copy = { ...e, id: newId() };
  return isRoute(copy) ? { ...copy, beats: copy.beats.map((b) => ({ ...b, id: newId() })) } : copy;
}

export function beatPlace(e: RouteElement, b: Beat): Vec {
  return pointAlong(e.points, b.at);
}

/** The same route the other way: its beats stay where they are and count from the other end. */
export function reverseRoute(e: RouteElement): RouteElement {
  const last = e.points.length - 1;
  return { ...e, points: [...e.points].reverse(), beats: e.beats.map((b) => ({ ...b, at: last - b.at })) };
}

/** A route with a new point after point `after`. Beats stay as near as they can to where they were. */
export function insertRoutePoint(e: RouteElement, after: number, p: Vec): RouteElement {
  const i = Math.max(0, Math.min(e.points.length - 2, after));
  const points = [...e.points.slice(0, i + 1), { x: p.x, y: p.y, smooth: true as const }, ...e.points.slice(i + 1)];
  const beats = e.beats.map((b) => (b.at <= i ? b : b.at >= i + 1 ? { ...b, at: b.at + 1 } : { ...b, at: nearestAlong(points, beatPlace(e, b), i, i + 2).at }));
  return { ...e, points, beats };
}

/** A route without some of its points, or null if fewer than two are left. */
export function removeRoutePoints(e: RouteElement, at: ReadonlySet<number>): RouteElement | null {
  const kept = e.points.flatMap((_, i) => (at.has(i) ? [] : [i]));
  if (kept.length < 2) return null;
  const points = kept.map((i) => e.points[i]!);
  const beats = e.beats.map((b) => {
    const k = kept.findLastIndex((i) => i <= b.at);
    if (k < 0) return { ...b, at: 0 };
    const [from, to] = [kept[k]!, kept[k + 1]];
    if (to === undefined) return { ...b, at: k };
    return { ...b, at: to === from + 1 ? k + b.at - from : nearestAlong(points, beatPlace(e, b), k, k + 1).at };
  });
  return { ...e, points, beats };
}

// ------------------------------------------------------------ callouts --

/** Text is wrapped at this many times its size, and its box has this much space inside. */
const WRAP = 15;
const PAD = 0.5;

export interface CalloutBox extends Rect {
  lines: readonly string[];
}

const boxes = new WeakMap<CalloutElement, { measure: MeasureText; box: CalloutBox }>();

/** The box a callout's text is in. The leader meets it at the middle of the side that faces the spot. An idea has a line more, for its tag. */
export function calloutBox(e: CalloutElement, measure: MeasureText = estimateText): CalloutBox {
  const was = boxes.get(e);
  if (was?.measure === measure) return was.box;
  const { size, to } = e;
  const lines = wrapText(e.text, size, size * WRAP, measure);
  const width = Math.max(size * (e.idea ? 2.4 : 1), ...lines.map((l) => measure(l, size))) + size * PAD * 2;
  const height = (lines.length + (e.idea ? 1 : 0)) * size * NOTE_LINE_HEIGHT + size * PAD * 2;
  const [dx, dy] = [to.x - e.x, to.y - e.y];
  const beside = Math.abs(dx) >= Math.abs(dy);
  const box = {
    x: beside ? (dx < 0 ? to.x - width : to.x) : to.x - width / 2,
    y: beside ? to.y - height / 2 : dy < 0 ? to.y - height : to.y,
    width,
    height,
    lines,
  };
  boxes.set(e, { measure, box });
  return box;
}

/** Where the first line of a callout's text starts. */
export function calloutTextAt(e: CalloutElement, box: Rect): Vec {
  return { x: box.x + e.size * PAD, y: box.y + e.size * (PAD + (e.idea ? NOTE_LINE_HEIGHT : 0)) };
}

// ----------------------------------------------------------------- all --

const arcLines = new WeakMap<ArcElement, readonly Vec[]>();

/** What is drawn as a line: a route, a jump, or the leader of a callout, in short straight pieces. */
export function markupLine(e: MarkupElement): readonly Vec[] {
  if (e.type === 'route') return flattenLine(e.points);
  if (e.type === 'callout') return [{ x: e.x, y: e.y }, e.to];
  let line = arcLines.get(e);
  if (!line) arcLines.set(e, (line = [e.from, ...arcHalves(e).flatMap(([a, c, b]) => [...alongEdge(a, c, b), b])]));
  return line;
}

export function distanceToMarkup(e: MarkupElement, p: Vec): number {
  return distanceToLine(markupLine(e), p);
}

/** How far a point is from a line of straight pieces. */
export function distanceToLine(line: readonly Vec[], p: Vec): number {
  let best = Infinity;
  for (let i = 0; i + 1 < line.length; i++) {
    const [a, b] = [line[i]!, line[i + 1]!];
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    const long = dx * dx + dy * dy;
    const t = long ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / long)) : 0;
    best = Math.min(best, Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t));
  }
  return best;
}

/** Whether any of it is in a box. */
export function markupTouches(e: MarkupElement, r: Rect, measure?: MeasureText): boolean {
  if (e.type !== 'callout' && !meets(markupBounds(e), r)) return false;
  if (lineTouches(markupLine(e), r)) return true;
  if (e.type !== 'callout') return false;
  return meets(calloutBox(e, measure), r);
}

const meets = (a: Rect, b: Rect) => a.x <= b.x + b.width && b.x <= a.x + a.width && a.y <= b.y + b.height && b.y <= a.y + a.height;

/** Whether any of a line of straight pieces is in a box. */
export function lineTouches(line: readonly Vec[], r: Rect): boolean {
  return line.some((p, i) => i > 0 && crossesBox(line[i - 1]!, p, r));
}

/** Whether a straight piece is partly in a box. */
function crossesBox(a: Vec, b: Vec, r: Rect): boolean {
  let [t0, t1] = [0, 1];
  for (const [from, by, lo, hi] of [[a.x, b.x - a.x, r.x, r.x + r.width], [a.y, b.y - a.y, r.y, r.y + r.height]] as const) {
    if (by === 0) {
      if (from < lo || from > hi) return false;
      continue;
    }
    const [u, v] = [(lo - from) / by, (hi - from) / by];
    t0 = Math.max(t0, Math.min(u, v));
    t1 = Math.min(t1, Math.max(u, v));
  }
  return t0 <= t1;
}

const bounds = new WeakMap<MarkupElement, { measure: MeasureText; box: Rect }>();

export function markupBounds(e: MarkupElement, measure: MeasureText = estimateText): Rect {
  const was = bounds.get(e);
  // Only the text of callouts needs measuring.
  if (was && (was.measure === measure || e.type !== 'callout')) return was.box;
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const p of markupLine(e)) {
    x0 = Math.min(x0, p.x);
    y0 = Math.min(y0, p.y);
    x1 = Math.max(x1, p.x);
    y1 = Math.max(y1, p.y);
  }
  if (e.type === 'callout') {
    const b = calloutBox(e, measure);
    [x0, y0, x1, y1] = [Math.min(x0, b.x), Math.min(y0, b.y), Math.max(x1, b.x + b.width), Math.max(y1, b.y + b.height)];
  }
  const box = { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
  bounds.set(e, { measure, box });
  return box;
}

/** Where it starts, which decides the room it belongs to when rooms are split: a take-off, the start of a route, the spot a callout is about. */
export function markupStart(e: MarkupElement): Vec {
  return e.type === 'arc' ? e.from : e.type === 'route' ? e.points[0]! : { x: e.x, y: e.y };
}

export function translateMarkup<T extends MarkupElement>(e: T, dx: number, dy: number): T {
  const by = <P extends Vec>(p: P): P => ({ ...p, x: p.x + dx, y: p.y + dy });
  const moved = shifted(e, by) as T;
  // Its size is as before, so dragging hundreds at once stays quick.
  if (e.type === 'route') sound.add(moved);
  const size = bounds.get(e);
  if (size) bounds.set(moved, { ...size, box: by(size.box) });
  const text = e.type === 'callout' && boxes.get(e);
  if (text) boxes.set(moved as CalloutElement, { ...text, box: by(text.box) });
  return moved;
}

function shifted(e: MarkupElement, by: <P extends Vec>(p: P) => P): MarkupElement {
  if (e.type === 'arc') return { ...e, from: by(e.from), top: by(e.top), to: by(e.to) };
  if (e.type === 'route') return { ...e, points: e.points.map(by) };
  return { ...by(e), to: by(e.to) };
}

/** The other way round: a jump back, or a route from its end. Callouts have no direction. */
export function flipMarkup<T extends MarkupElement>(e: T): T {
  if (e.type === 'arc') return { ...e, from: e.to, to: e.from };
  return e.type === 'route' ? (reverseRoute(e) as T) : e;
}

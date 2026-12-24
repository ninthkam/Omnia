import { alongEdge } from '../geometry/curves';
import { isMarkup, copyElement } from './markup';
import { isZone } from './zones';
import type { LevelElement, Rect, TriggerElement, TriggerKind, Vec, WireElement } from './types';

/**
 * Plain helpers over the logic in a level: triggers, and the wires that lead
 * from them to what they set off (no drawing). As in terrain.ts, one that is
 * not well formed counts as unknown.
 */

/** In the order of the keys 1 to 3 while the Logic tool is active. */
export const TRIGGER_KINDS: readonly TriggerKind[] = ['lever', 'plate', 'area'];

export const TRIGGER_LABELS: Record<TriggerKind, string> = { lever: 'Lever', plate: 'Pressure plate', area: 'Area' };

const num = (v: unknown) => Number.isFinite(v);

export function isTrigger(e: LevelElement): e is TriggerElement {
  const t = e as TriggerElement;
  return e.type === 'trigger' && num(t.x) && num(t.y) && num(t.width) && num(t.height);
}

export function isWire(e: LevelElement): e is WireElement {
  const w = e as WireElement;
  return e.type === 'wire' && typeof w.from === 'string' && typeof w.to === 'string';
}

/** What a trigger is. A kind from a later version counts as an area, which only needs its box. */
export function triggerKind(e: TriggerElement): TriggerKind {
  return TRIGGER_KINDS.includes(e.kind) ? e.kind : 'area';
}

export function isArea(e: LevelElement): e is TriggerElement {
  return isTrigger(e) && triggerKind(e) === 'area';
}

/** What H hides: everything that explains a level instead of being in it. Levers and plates are real pieces, so they stay. */
export function isOverlay(e: LevelElement): boolean {
  return isMarkup(e) || isWire(e) || isArea(e) || isZone(e);
}

/** Size of a new trigger, in tiles. */
const SIZES: Record<TriggerKind, { width: number; height: number }> = {
  lever: { width: 1, height: 1 },
  plate: { width: 2, height: 0.25 },
  area: { width: 4, height: 4 },
};

export function triggerSize(kind: TriggerKind, tile: number): { width: number; height: number } {
  return { width: SIZES[kind].width * tile, height: SIZES[kind].height * tile };
}

/** The same trigger as another kind, standing in the same place. Its wires stay. */
export function withTriggerKind(e: TriggerElement, kind: TriggerKind, tile: number): TriggerElement {
  if (triggerKind(e) === kind) return e;
  const size = triggerSize(kind, tile);
  return { ...e, kind, ...size, x: e.x + (e.width - size.width) / 2, y: e.y + e.height - size.height };
}

// -------------------------------------------------------------- copies --

/** Wires among `elements` joined to the new ids of their ends. One whose ends are not both in `ids` is left out. */
export function relinkWires(elements: readonly LevelElement[], ids: ReadonlyMap<string, string>): LevelElement[] {
  return elements.flatMap((e) => {
    if (!isWire(e)) return [e];
    const [from, to] = [ids.get(e.from), ids.get(e.to)];
    return from && to ? [{ ...e, from, to } as LevelElement] : [];
  });
}

/** Copies with ids of their own. Wires come along when what they join does. */
export function copyElements(list: readonly LevelElement[]): LevelElement[] {
  const copies = list.map(copyElement);
  return copies.some(isWire) ? relinkWires(copies, new Map(list.map((e, i) => [e.id, copies[i]!.id]))) : copies;
}

/** What `ids` name, with the wires that join them to each other. */
export function withTheirWires(contents: readonly LevelElement[], ids: ReadonlySet<string>): LevelElement[] {
  return contents.filter((e) => ids.has(e.id) || (isWire(e) && ids.has(e.from) && ids.has(e.to)));
}

// --------------------------------------------------------------- lines --

/** How far a wire hangs, as a share of its length. */
const SAG = 0.12;

const centre = (r: Rect): Vec => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 });

/** Where the straight line from the middle of a box to a point leaves the box. If the point is inside, the nearest place on its edge. */
function edgeToward(r: Rect, p: Vec, clear = 0): Vec {
  const c = centre(r);
  const [dx, dy] = [p.x - c.x, p.y - c.y];
  const [w, h] = [r.width / 2, r.height / 2];
  const t = Math.max(w > 0 ? Math.abs(dx) / w : dx === 0 ? 0 : Infinity, h > 0 ? Math.abs(dy) / h : dy === 0 ? 0 : Infinity);
  if (t === 0) return w === 0 && h === 0 ? c : { x: c.x, y: r.y };
  if (t >= 1) return { x: c.x + dx / t, y: c.y + dy / t };
  const sides: [number, Vec][] = [
    [h + dy, { x: p.x, y: r.y }],
    [h - dy, { x: p.x, y: r.y + r.height }],
    [w + dx, { x: r.x, y: p.y }],
    [w - dx, { x: r.x + r.width, y: p.y }],
  ];
  const nearest = sides.reduce((a, b) => (b[0] < a[0] ? b : a));
  if (nearest[0] >= clear) return nearest[1];
  // Too close for a line to show, as for something standing on the floor of an area. From above keeps off its label.
  return (sides[0]![0] >= clear ? sides[0]! : sides.reduce((a, b) => (b[0] > a[0] ? b : a)))[1];
}

/** Where a wire starts and ends, between the boxes of what it joins. */
function wireSpan(from: Rect, to: Rect): readonly [Vec, Vec] {
  const a = edgeToward(from, centre(to), Math.max(to.width, to.height) * 1.5);
  const inside = a.x > to.x && a.x < to.x + to.width && a.y > to.y && a.y < to.y + to.height;
  return [a, inside ? centre(to) : edgeToward(to, a)];
}

/** The line a wire takes between the boxes of its ends: it hangs a little, so wires side by side can be told apart. In short straight pieces. */
export function wireLine(from: Rect, to: Rect): Vec[] {
  return hanging(...wireSpan(from, to));
}

/** The same to a loose end. */
export function wireTo(from: Rect, to: Vec): Vec[] {
  return hanging(edgeToward(from, to), to);
}

/** A box that holds the whole of a wire (to a box, or to a loose end), without working out its line. */
export function wireBounds(from: Rect, to: Rect | Vec): Rect {
  const [a, b] = 'width' in to ? wireSpan(from, to) : [edgeToward(from, to), to];
  const [c, d] = pulls(a, b);
  const [x, y] = [Math.min(a.x, b.x, c.x, d.x), Math.min(a.y, b.y, c.y, d.y)];
  return { x, y, width: Math.max(a.x, b.x, c.x, d.x) - x, height: Math.max(a.y, b.y, c.y, d.y) - y };
}

/** What pulls the curve of a wire down, square to it on its lower side. */
function pulls(a: Vec, b: Vec): readonly [Vec, Vec] {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const way = dx < 0 ? -1 : 1;
  const [nx, ny] = [-dy * way * SAG, dx * way * SAG];
  const at = (t: number) => ({ x: a.x + dx * t + nx, y: a.y + dy * t + ny });
  return [at(1 / 3), at(2 / 3)];
}

function hanging(a: Vec, b: Vec): Vec[] {
  return [a, ...alongEdge(a, pulls(a, b), b), b];
}

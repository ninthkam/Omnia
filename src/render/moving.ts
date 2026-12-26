import { aimPoint, bodyBox, hasPath, isDrone, isLoop, isMoving, isThin, legsOf } from '../model/moving';
import type { LevelElement, MovingElement, Rect, Vec } from '../model/types';
import { stateOf } from '../play/signals';
import { worldToScreen } from '../view/camera';
import { mixColor } from './color';
import type { LevelScene } from './level';
import { newPath } from './paths';
import { platformPx } from './terrain';

/**
 * Moving things in an open level, shown still: each where it starts, with its
 * path as a dashed line, arrows for the way it goes, and a faint copy at
 * every stop. While the level is played they are where they are now, with only
 * a faint line for the path. Things of one colour share their paths, so
 * thousands stay quick.
 */

/** Tiles smaller than this on screen show only the things themselves. */
const DETAIL_FROM_PX = 4;

interface Paths {
  /** Dashed: paths, swings and launches. */
  lines: Path2D;
  arrows: Path2D;
  ghosts: Path2D;
  /** Thin things are drawn solid, the rest filled softly with an edge. */
  bars: Path2D;
  bodies: Path2D;
  /** Lines on the things themselves. */
  marks: Path2D;
  /** Solid, on top of the bodies. */
  over: Path2D;
}

/** Draws the moving things among `visible`; those in `outside` take the warning colour, and patrol drones that of danger. */
export function drawMoving(ctx: CanvasRenderingContext2D, s: LevelScene, visible: readonly LevelElement[], outside: ReadonlySet<LevelElement>): void {
  const moving = visible.filter(isMoving);
  if (moving.length === 0) return;
  const { signals } = s;
  for (const [own, color] of [[moving.filter((e) => !isDrone(e)), s.theme.level.moving], [moving.filter(isDrone), s.theme.level.surfaces.kill.color]] as const) {
    if (signals) {
      // What waits for a trigger is dim.
      const waits = (e: LevelElement) => stateOf(signals, e.id) === 'waits';
      drawSet(ctx, s, own.filter(waits), mixColor(s.theme.canvas.background, color, 0.5));
      drawSet(ctx, s, own.filter((e) => !waits(e)), color);
    } else drawSet(ctx, s, own.filter((e) => !outside.has(e)), color);
  }
  drawSet(ctx, s, moving.filter((e) => outside.has(e)), s.theme.overlap.color);
  ctx.globalAlpha = 1;
}

function drawSet(ctx: CanvasRenderingContext2D, s: LevelScene, things: readonly MovingElement[], color: string): void {
  if (things.length === 0) return;
  const p: Paths = { lines: newPath(ctx), arrows: newPath(ctx), ghosts: newPath(ctx), bars: newPath(ctx), bodies: newPath(ctx), marks: newPath(ctx), over: newPath(ctx) };
  const detailed = s.tile * s.camera.zoom >= DETAIL_FROM_PX;
  for (const e of things) {
    if (detailed) addTravel(p, s, e);
    addBody(p, s, e);
  }
  ctx.lineJoin = 'round';
  ctx.fillStyle = ctx.strokeStyle = color;
  ctx.globalAlpha = 0.22;
  ctx.fill(p.ghosts);
  ctx.globalAlpha = 0.5;
  ctx.lineWidth = 1;
  ctx.stroke(p.ghosts);
  ctx.globalAlpha = s.moved ? 0.35 : 0.85;
  ctx.lineWidth = 1.5;
  ctx.setLineDash([5, 4]);
  ctx.stroke(p.lines);
  ctx.setLineDash([]);
  ctx.globalAlpha = s.moved ? 0.5 : 1;
  ctx.fill(p.arrows);
  ctx.globalAlpha = 1;
  ctx.fill(p.bars);
  ctx.fillStyle = mixColor(s.theme.canvas.background, color, s.theme.level.movingMix);
  ctx.lineWidth = 2;
  ctx.fill(p.bodies);
  ctx.stroke(p.bodies);
  ctx.lineWidth = 1.5;
  ctx.stroke(p.marks);
  ctx.fillStyle = color;
  ctx.fill(p.over);
}

const place = (s: LevelScene, v: Vec) => worldToScreen(s.camera, { x: v.x + s.origin.x, y: v.y + s.origin.y });

function boxOnScreen(s: LevelScene, r: Rect): Rect {
  const at = place(s, r);
  return { x: at.x, y: at.y, width: r.width * s.camera.zoom, height: r.height * s.camera.zoom };
}

/** Everything about a thing but the thing itself. */
function addTravel(p: Paths, s: LevelScene, e: MovingElement): void {
  const zoom = s.camera.zoom;
  const size = Math.max(4, Math.min(9, s.tile * zoom * 0.4));
  if (s.moved && e.type === 'trapDoor') return;
  if (s.moved && hasPath(e)) {
    for (const [a, b] of legsOf(e)) {
      const [from, to] = [place(s, a), place(s, b)];
      p.lines.moveTo(from.x, from.y);
      p.lines.lineTo(to.x, to.y);
    }
    return;
  }
  if (hasPath(e)) {
    const both = e.type !== 'roller' && !isLoop(e);
    for (const [a, b] of legsOf(e)) addLeg(p, place(s, a), place(s, b), size, both);
    for (const stop of e.path.slice(1)) addShape(p.ghosts, s, e, stop);
    return;
  }
  if (e.type === 'trapDoor') {
    const right = e.hinge === 'right';
    const hinge = place(s, { x: right ? e.x + e.width : e.x, y: e.y });
    const long = e.width * zoom;
    const thick = platformPx(s);
    p.ghosts.rect(right ? hinge.x - thick : hinge.x, hinge.y, thick, long);
    const r = long * 0.8;
    p.lines.moveTo(hinge.x + (right ? -r : r), hinge.y);
    p.lines.arc(hinge.x, hinge.y, r, right ? Math.PI : 0, Math.PI / 2, right);
    // Half way through the swing.
    const k = Math.SQRT1_2;
    addHead(p.arrows, { x: hinge.x + (right ? -r : r) * k, y: hinge.y + r * k }, { x: right ? k : -k, y: k }, size);
    return;
  }
  const box = bodyBox(e);
  const from = place(s, { x: box.x + box.width / 2, y: box.y });
  const to = place(s, aimPoint(e as Extract<MovingElement, { type: 'launchPad' }>));
  const way = unit(from, to);
  if (!way) return;
  p.lines.moveTo(from.x, from.y);
  p.lines.lineTo(to.x - way.x * size, to.y - way.y * size);
  addHead(p.arrows, { x: to.x - way.x * size, y: to.y - way.y * size }, way, size * 1.4);
}

/** One leg of a path, with an arrow (two, for there and back) near its middle. */
function addLeg(p: Paths, a: Vec, b: Vec, size: number, both: boolean): void {
  const way = unit(a, b);
  if (!way) return;
  p.lines.moveTo(a.x, a.y);
  p.lines.lineTo(b.x, b.y);
  const long = Math.hypot(b.x - a.x, b.y - a.y);
  if (long < size * 5) return;
  // Clear of the middle, where the dot that adds a stop is.
  const at = (along: number) => ({ x: (a.x + b.x) / 2 + way.x * along, y: (a.y + b.y) / 2 + way.y * along });
  addHead(p.arrows, at(size * 1.6), way, size);
  if (both) addHead(p.arrows, at(-size * 1.6), { x: -way.x, y: -way.y }, size);
}

function unit(a: Vec, b: Vec): Vec | null {
  const long = Math.hypot(b.x - a.x, b.y - a.y);
  return long < 1 ? null : { x: (b.x - a.x) / long, y: (b.y - a.y) / long };
}

/** A solid arrowhead centred on a point. */
function addHead(p: Path2D, c: Vec, way: Vec, size: number): void {
  const [fx, fy, sx, sy] = [way.x * size, way.y * size, -way.y * size * 0.75, way.x * size * 0.75];
  p.moveTo(c.x + fx * 0.6, c.y + fy * 0.6);
  p.lineTo(c.x - fx * 0.6 + sx, c.y - fy * 0.6 + sy);
  p.lineTo(c.x - fx * 0.6 - sx, c.y - fy * 0.6 - sy);
  p.closePath();
}

/** The outline of something with a path when it is at a stop. */
function addShape(p: Path2D, s: LevelScene, e: MovingElement, at?: Vec): void {
  const r = boxOnScreen(s, bodyBox(e, at));
  if (e.type === 'roller') {
    p.moveTo(r.x + r.width, r.y + r.height / 2);
    p.arc(r.x + r.width / 2, r.y + r.height / 2, r.width / 2, 0, Math.PI * 2);
  } else if (e.type === 'drone') addHexagon(p, r);
  else p.rect(r.x, r.y, r.width, isThin(e) ? platformPx(s) : r.height);
}

/** The body of a drone. */
function addHexagon(p: Path2D, r: Rect): void {
  const [cx, cy, half] = [r.x + r.width / 2, r.y + r.height / 2, r.width / 2];
  for (let i = 0; i < 6; i++) {
    const [x, y] = [cx + Math.cos((i * Math.PI) / 3) * half, cy + Math.sin((i * Math.PI) / 3) * half];
    if (i === 0) p.moveTo(x, y);
    else p.lineTo(x, y);
  }
  p.closePath();
}

function addBody(p: Paths, s: LevelScene, e: MovingElement): void {
  const now = s.moved?.(e.id) ?? null;
  const at = now && hasPath(e) ? { x: now.x * s.tile, y: now.y * s.tile } : undefined;
  const r = boxOnScreen(s, bodyBox(e, at));
  if (e.type === 'launchPad') {
    const inset = r.width * 0.14;
    p.bodies.moveTo(r.x, r.y + r.height);
    p.bodies.lineTo(r.x + inset, r.y);
    p.bodies.lineTo(r.x + r.width - inset, r.y);
    p.bodies.lineTo(r.x + r.width, r.y + r.height);
    p.bodies.closePath();
    const plate = Math.max(2, r.height * 0.4);
    p.bars.rect(r.x + inset * 0.4, r.y - plate, r.width - inset * 0.8, plate);
    return;
  }
  if (now && e.type === 'trapDoor') addSwung(p.bars, r, platformPx(s), e.hinge === 'right', now.open);
  else addShape(isThin(e) ? p.bars : p.bodies, s, e, at);
  if (e.type === 'trapDoor') {
    const x = e.hinge === 'right' ? r.x + r.width : r.x;
    const radius = Math.max(2.5, platformPx(s) * 0.7);
    p.bodies.moveTo(x + radius, r.y + platformPx(s) / 2);
    p.bodies.arc(x, r.y + platformPx(s) / 2, radius, 0, Math.PI * 2);
  } else if (e.type === 'roller') {
    const [cx, cy, k] = [r.x + r.width / 2, r.y + r.height / 2, r.width * 0.3];
    const turn = now?.turn ?? 0;
    const [dx, dy] = [Math.cos(turn) * k, Math.sin(turn) * k];
    p.marks.moveTo(cx - dx, cy - dy);
    p.marks.lineTo(cx + dx, cy + dy);
    p.marks.moveTo(cx + dy, cy - dx);
    p.marks.lineTo(cx - dy, cy + dx);
  } else if (e.type === 'drone') {
    // An eye.
    const [cx, cy, k] = [r.x + r.width / 2, r.y + r.height / 2, r.width * 0.17];
    p.over.moveTo(cx + k, cy);
    p.over.arc(cx, cy, k, 0, Math.PI * 2);
  }
}

/** A trap door some of the way open, hanging down inside the hole when it is all the way. `r` is where it is when shut. */
function addSwung(p: Path2D, r: Rect, thick: number, right: boolean, open: number): void {
  const way = right ? -1 : 1;
  const [cos, sin] = [Math.cos((open * Math.PI) / 2), Math.sin((open * Math.PI) / 2)];
  const [x, y] = [(right ? r.x + r.width : r.x) + thick * sin * way, r.y];
  const [lx, ly, tx, ty] = [cos * r.width * way, sin * r.width, -sin * thick * way, cos * thick];
  p.moveTo(x, y);
  p.lineTo(x + lx, y + ly);
  p.lineTo(x + lx + tx, y + ly + ty);
  p.lineTo(x + tx, y + ty);
  p.closePath();
}

/** The outline of a moving thing on the world map: just where it starts. `at` places a point of the level. */
export function addMapOutline(p: Path2D, e: MovingElement, at: (x: number, y: number) => Vec, zoom: number): void {
  const b = bodyBox(e);
  const c = at(b.x, b.y);
  if (e.type === 'roller' || e.type === 'drone') {
    const r = (b.width / 2) * zoom;
    p.moveTo(c.x + r * 2, c.y + r);
    p.arc(c.x + r, c.y + r, r, 0, Math.PI * 2);
  } else if (isThin(e)) {
    p.moveTo(c.x, c.y);
    p.lineTo(c.x + b.width * zoom, c.y);
  } else p.rect(c.x, c.y, b.width * zoom, b.height * zoom);
}

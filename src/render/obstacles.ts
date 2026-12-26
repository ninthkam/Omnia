import { isMine, isWind, WIND_SPEED, windSpeed, windWay } from '../model/obstacles';
import type { LevelElement, MineElement, Side, Vec, WindElement } from '../model/types';
import type { Mine } from '../play/hazards';
import { stateOf } from '../play/signals';
import { visibleWorldRect, worldToScreen } from '../view/camera';
import { mixColor } from './color';
import type { LevelScene } from './level';
import { newPath } from './paths';

/**
 * Mines and wind in an open level. A mine is a ball with spikes; one that is
 * safe until it is touched is a ring with a dot. Wind is a faint box with
 * lines along the way it blows, closer together the stronger it is; they move
 * while the level is played. Patrol drones are drawn in moving.ts. Things of one colour share their paths, so thousands stay quick.
 */

/** Tiles smaller than this on screen show no spikes and no lines of wind. */
const DETAIL_FROM_PX = 4;
const SPIKES = 8;

const TURN: Record<Side, readonly [number, number]> = { e: [1, 0], w: [-1, 0], n: [0, -1], s: [0, 1] };

/** Whether something waits for a trigger while the level is played. */
const waits = (s: LevelScene, e: LevelElement) => !!s.signals && stateOf(s.signals, e.id) === 'waits';

/** Draws the wind among `visible`; that in `outside` takes the warning colour, and what waits for a trigger is dim. */
export function drawWind(ctx: CanvasRenderingContext2D, s: LevelScene, visible: readonly LevelElement[], outside: ReadonlySet<LevelElement>): void {
  const winds = visible.filter(isWind);
  if (winds.length === 0) return;
  const inside = winds.filter((e) => !outside.has(e));
  drawWindSet(ctx, s, inside.filter((e) => !waits(s, e)), s.theme.level.wind, 1);
  drawWindSet(ctx, s, inside.filter((e) => waits(s, e)), s.theme.level.wind, 0.35);
  drawWindSet(ctx, s, winds.filter((e) => outside.has(e)), s.theme.overlap.color, 1);
}

function drawWindSet(ctx: CanvasRenderingContext2D, s: LevelScene, winds: readonly WindElement[], color: string, strength: number): void {
  if (winds.length === 0) return;
  const zoom = s.camera.zoom;
  const boxes = newPath(ctx);
  const lines = newPath(ctx);
  const detailed = s.tile * zoom >= DETAIL_FROM_PX;
  for (const e of winds) {
    const at = worldToScreen(s.camera, { x: e.x + s.origin.x, y: e.y + s.origin.y });
    boxes.rect(at.x, at.y, e.width * zoom, e.height * zoom);
    // What waits does not blow.
    if (detailed) addLines(lines, s, e, strength === 1 ? (s.time ?? 0) : 0);
  }
  ctx.fillStyle = ctx.strokeStyle = color;
  ctx.setLineDash([]);
  ctx.globalAlpha = 0.08 * strength;
  ctx.fill(boxes, 'nonzero');
  // The edge matters while editing, and only distracts in play.
  ctx.globalAlpha = (s.moved ? 0.15 : 0.45) * strength;
  ctx.lineWidth = 1;
  ctx.stroke(boxes);
  ctx.globalAlpha = 0.6 * strength;
  ctx.lineWidth = Math.max(1, Math.min(2, s.tile * zoom * 0.09));
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.stroke(lines);
  ctx.lineCap = 'butt';
  ctx.globalAlpha = 1;
}

/** Repeatable, and different for each row of lines. */
const scatter = (n: number) => {
  const v = Math.sin(n * 12.9898) * 43758.5453;
  return v - Math.floor(v);
};

/** Lines along the wind, in rows, for the part of its box that is in view. */
function addLines(p: Path2D, s: LevelScene, e: WindElement, time: number): void {
  const { tile } = s;
  const zoom = s.camera.zoom;
  const [ux, uy] = TURN[windWay(e)];
  const speed = windSpeed(e);
  const strong = Math.sqrt(speed / WIND_SPEED.start);
  const flat = uy === 0;
  const [long, wide] = (flat ? [e.width, e.height] : [e.height, e.width]).map((v) => v / tile) as [number, number];
  const row = Math.max(0.7, Math.min(3, 1.5 / strong), 10 / (tile * zoom));
  const line = Math.min(4, 1.8 * strong);
  const every = line + 3;
  // From the edge the wind comes in at.
  const start = { x: ux < 0 ? e.x + e.width : e.x, y: uy < 0 ? e.y + e.height : e.y };
  const at = (along: number, across: number): Vec => worldToScreen(s.camera, { x: s.origin.x + start.x + (ux * along + (flat ? 0 : across)) * tile, y: s.origin.y + start.y + (uy * along + (flat ? across : 0)) * tile });
  const view = visibleWorldRect(s.camera, { width: s.width, height: s.height });
  const [vx, vy] = [(view.x - s.origin.x - start.x) / tile, (view.y - s.origin.y - start.y) / tile];
  const [vw, vh] = [view.width / tile, view.height / tile];
  const sides = flat ? [vy, vy + vh] : [vx, vx + vw];
  const ends = (flat ? [vx * ux, (vx + vw) * ux] : [vy * uy, (vy + vh) * uy]).sort((a, b) => a - b);
  const [from, to] = [Math.max(0, ends[0]!), Math.min(long, ends[1]!)];
  const rows = Math.max(1, Math.round(wide / row));
  const gap = wide / rows;
  const head = Math.min(0.35, gap * 0.3);
  for (let i = Math.max(0, Math.floor(sides[0]! / gap) - 1); i < Math.min(rows, sides[1]! / gap + 1); i++) {
    const across = (i + 0.5) * gap;
    const shift = (scatter(i + 1) * every + time * speed) % every;
    for (let a = Math.floor((from - shift) / every) * every + shift; a < to; a += every) {
      const [b, c] = [Math.max(0.1, a), Math.min(long - 0.1, a + line)];
      if (c - b < 0.3) continue;
      const [q, r] = [at(b, across), at(c, across)];
      p.moveTo(q.x, q.y);
      p.lineTo(r.x, r.y);
      // A line cut off by the end of the box has no arrow.
      if (c < a + line) continue;
      const [l, m] = [at(c - head, across - head), at(c - head, across + head)];
      p.moveTo(l.x, l.y);
      p.lineTo(r.x, r.y);
      p.lineTo(m.x, m.y);
    }
  }
}

interface MinePaths {
  bodies: Path2D;
  spikes: Path2D;
  rings: Path2D;
  dots: Path2D;
}

/** Draws the mines among `visible`, in the same way. */
export function drawMines(ctx: CanvasRenderingContext2D, s: LevelScene, visible: readonly LevelElement[], outside: ReadonlySet<LevelElement>): void {
  const mines = visible.filter(isMine);
  if (mines.length === 0) return;
  const color = s.theme.level.surfaces.kill.color;
  const inside = mines.filter((e) => !outside.has(e));
  drawMineSet(ctx, s, inside.filter((e) => !waits(s, e)), color);
  drawMineSet(ctx, s, inside.filter((e) => waits(s, e)), mixColor(s.theme.canvas.background, color, 0.4));
  drawMineSet(ctx, s, mines.filter((e) => outside.has(e)), s.theme.overlap.color);
}

function drawMineSet(ctx: CanvasRenderingContext2D, s: LevelScene, mines: readonly MineElement[], color: string): void {
  if (mines.length === 0) return;
  const p: MinePaths = { bodies: newPath(ctx), spikes: newPath(ctx), rings: newPath(ctx), dots: newPath(ctx) };
  const detailed = s.tile * s.camera.zoom >= DETAIL_FROM_PX;
  for (const e of mines) {
    const c = worldToScreen(s.camera, { x: e.x + s.origin.x, y: e.y + s.origin.y });
    const now = s.hazards?.byId.get(e.id) as Mine | undefined;
    addMine(p, c, (e.size / 2) * s.camera.zoom, e.toggle === true && !now?.armed, now?.touched === true, detailed);
  }
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;
  ctx.fillStyle = ctx.strokeStyle = color;
  ctx.fill(p.spikes);
  ctx.fill(p.dots);
  ctx.lineWidth = Math.max(1.5, s.tile * s.camera.zoom * 0.09);
  ctx.stroke(p.rings);
  ctx.stroke(p.bodies);
  ctx.fillStyle = mixColor(s.theme.canvas.background, color, 0.45);
  ctx.fill(p.bodies);
}

/** `safe` is one that is not armed yet, and `stirs` whether it is about to be. */
function addMine(p: MinePaths, c: Vec, r: number, safe: boolean, stirs: boolean, detailed: boolean): void {
  const round = (path: Path2D, radius: number) => {
    path.moveTo(c.x + radius, c.y);
    path.arc(c.x, c.y, radius, 0, Math.PI * 2);
  };
  if (!detailed) return round(p.dots, Math.max(1, r * 0.8));
  if (safe) {
    round(p.rings, r * 0.62);
    round(p.dots, r * (stirs ? 0.4 : 0.2));
    return;
  }
  round(p.bodies, r * 0.6);
  for (let i = 0; i < SPIKES; i++) {
    const a = ((i + 0.5) / SPIKES) * Math.PI * 2;
    const tip = (turn: number, far: number): [number, number] => [c.x + Math.cos(a + turn) * r * far, c.y + Math.sin(a + turn) * r * far];
    p.spikes.moveTo(...tip(-0.24, 0.62));
    p.spikes.lineTo(...tip(0, 1));
    p.spikes.lineTo(...tip(0.24, 0.62));
    p.spikes.closePath();
  }
}

import { isCrusher, isSeer, sightBox, sightOf, STEP, wayOf } from '../model/obstacles';
import type { LevelElement, SeerElement, Vec } from '../model/types';
import { BURST_SHOWN } from '../play/hunters';
import { stateOf } from '../play/signals';
import { worldToScreen } from '../view/camera';
import { mixColor } from './color';
import type { LevelScene } from './level';
import { newPath } from './paths';

/**
 * Crushers, chase drones and rocket turrets. What is deadly is in the colour
 * of danger, and what is only solid or harmless in that of moving things. While
 * a level is edited, a faint outline shows how far each sees.
 */

/** Tiles smaller than this on screen show only plain shapes. */
const DETAIL_FROM_PX = 4;

interface Paths {
  /** Solid blocks, and the bodies of turrets. */
  blocks: Path2D;
  /** The bodies of chase drones. */
  bodies: Path2D;
  /** Solid, in the colour of danger: the teeth of crushers, eyes and barrels. */
  teeth: Path2D;
  barrels: Path2D;
}

/** How far each one among `all` sees. Those selected stand out. */
export function drawSight(ctx: CanvasRenderingContext2D, s: LevelScene & { elementSelection: ReadonlySet<string> }, all: readonly LevelElement[]): void {
  const seers = all.filter(isSeer);
  if (seers.length === 0) return;
  const { zoom } = s.camera;
  const faint = newPath(ctx);
  const chosen = newPath(ctx);
  for (const e of seers) {
    const p = s.elementSelection.has(e.id) ? chosen : faint;
    if (isCrusher(e)) {
      const b = sightBox(e, s.tile);
      const at = place(s, b);
      if (offScreen(s, at.x, at.y, b.width * zoom, b.height * zoom)) continue;
      p.rect(at.x, at.y, b.width * zoom, b.height * zoom);
    } else {
      const c = place(s, e);
      const r = sightOf(e) * s.tile * zoom;
      if (offScreen(s, c.x - r, c.y - r, r * 2, r * 2)) continue;
      p.moveTo(c.x + r, c.y);
      p.arc(c.x, c.y, r, 0, Math.PI * 2);
    }
  }
  ctx.save();
  ctx.strokeStyle = s.theme.level.surfaces.kill.color;
  ctx.lineWidth = 1;
  ctx.setLineDash([2, 5]);
  ctx.globalAlpha = 0.35;
  ctx.stroke(faint);
  ctx.setLineDash([6, 4]);
  ctx.lineWidth = 1.5;
  ctx.globalAlpha = 0.85;
  ctx.stroke(chosen);
  ctx.restore();
}

/** Draws those among `list`, where they are now; those in `outside` take the warning colour, and what waits for a trigger is dim. */
export function drawSeers(ctx: CanvasRenderingContext2D, s: LevelScene, list: readonly LevelElement[], outside: ReadonlySet<LevelElement>): void {
  const seers = list.filter(isSeer);
  if (seers.length === 0) return;
  const { theme, signals } = s;
  const dim = (color: string) => mixColor(theme.canvas.background, color, 0.45);
  const [danger, solid] = [theme.level.surfaces.kill.color, theme.level.moving];
  const waits = (e: LevelElement) => !!signals && stateOf(signals, e.id) === 'waits';
  const inside = seers.filter((e) => !outside.has(e));
  drawSet(ctx, s, inside.filter((e) => !waits(e)), danger, solid);
  drawSet(ctx, s, inside.filter(waits), dim(danger), dim(solid));
  drawSet(ctx, s, seers.filter((e) => outside.has(e)), theme.overlap.color, theme.overlap.color);
  drawRockets(ctx, s, danger);
}

function drawSet(ctx: CanvasRenderingContext2D, s: LevelScene, seers: readonly SeerElement[], danger: string, solid: string): void {
  if (seers.length === 0) return;
  const zoom = s.camera.zoom;
  const p: Paths = { blocks: newPath(ctx), bodies: newPath(ctx), teeth: newPath(ctx), barrels: newPath(ctx) };
  for (const e of seers) {
    const now = s.moved?.(e.id);
    const c = place(s, now ? { x: now.x * s.tile, y: now.y * s.tile } : e);
    const half = (e.size / 2) * zoom;
    if (!offScreen(s, c.x - half, c.y - half, half * 2, half * 2)) addSeer(p, s, e, c, half);
  }
  const { background } = s.theme.canvas;
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;
  ctx.lineJoin = ctx.lineCap = 'round';
  ctx.strokeStyle = danger;
  ctx.lineWidth = Math.max(2, s.tile * zoom * 0.16);
  ctx.stroke(p.barrels);
  ctx.lineCap = 'butt';
  ctx.lineWidth = 2;
  ctx.strokeStyle = solid;
  ctx.fillStyle = mixColor(background, solid, s.theme.level.movingMix);
  ctx.fill(p.blocks);
  ctx.stroke(p.blocks);
  ctx.strokeStyle = danger;
  ctx.fillStyle = mixColor(background, danger, s.theme.level.movingMix);
  ctx.fill(p.bodies);
  ctx.stroke(p.bodies);
  ctx.fillStyle = danger;
  ctx.fill(p.teeth);
}

function addSeer(p: Paths, s: LevelScene, e: SeerElement, c: Vec, half: number): void {
  const detailed = s.tile * s.camera.zoom >= DETAIL_FROM_PX;
  const dot = (r: number, x = c.x, y = c.y) => {
    p.teeth.moveTo(x + r, y);
    p.teeth.arc(x, y, r, 0, Math.PI * 2);
  };
  if (isCrusher(e)) {
    p.blocks.rect(c.x - half, c.y - half, half * 2, half * 2);
    const way = STEP[wayOf(e)];
    /** From its middle: out to its face, and along it, as shares of half its size. */
    const at = (out: number, along: number): [number, number] => [c.x + (way.x * out + way.y * along) * half, c.y + (way.y * out - way.x * along) * half];
    const tiles = e.size / s.tile;
    const teeth = detailed ? Math.max(2, Math.min(12, Math.round(tiles * 2))) : 1;
    const deep = Math.min(0.5, 0.9 / tiles);
    for (let i = 0; i < teeth; i++) {
      const [a, b] = [-1 + (2 * i) / teeth, -1 + (2 * (i + 1)) / teeth];
      p.teeth.moveTo(...at(1 - deep, a));
      p.teeth.lineTo(...at(1, (a + b) / 2));
      p.teeth.lineTo(...at(1 - deep, b));
      p.teeth.closePath();
    }
    return;
  }
  const now = s.hunters?.byId.get(e.id);
  if (e.type === 'chaser') {
    // A pointed body, with an eye that opens once it follows.
    for (const [i, [x, y]] of ([[0, -1], [1, 0], [0, 1], [-1, 0]] as const).entries()) p.bodies[i === 0 ? 'moveTo' : 'lineTo'](c.x + x * half * 1.1, c.y + y * half * 1.1);
    p.bodies.closePath();
    const awake = now && 'trail' in now && (now.doing === 'chase' || now.doing === 'search' || now.doing === 'wait');
    if (detailed) dot(half * (awake ? 0.42 : 0.22));
    return;
  }
  // A round base, with a barrel to where it last saw the character.
  const aim = (now && 'aim' in now && now.aim) || { x: 0, y: -1 };
  p.barrels.moveTo(c.x, c.y);
  p.barrels.lineTo(c.x + aim.x * half * 1.35, c.y + aim.y * half * 1.35);
  p.blocks.moveTo(c.x + half * 0.72, c.y);
  p.blocks.arc(c.x, c.y, half * 0.72, 0, Math.PI * 2);
  const aims = now && 'aim' in now && now.seen > 0;
  if (detailed) dot(half * (aims ? 0.4 : 0.2));
}

function drawRockets(ctx: CanvasRenderingContext2D, s: LevelScene, color: string): void {
  if (!s.hunters) return;
  const t = s.tile * s.camera.zoom;
  const ago = 1 - (s.share ?? 1);
  const at = (x: number, y: number) => place(s, { x: x * s.tile, y: y * s.tile });
  const rockets = newPath(ctx);
  const smoke = newPath(ctx);
  for (const { rocket: r } of s.hunters.turrets) {
    if (!r) continue;
    const c = at(r.x - r.dx * ago, r.y - r.dy * ago);
    const [x, y] = [Math.cos(r.angle), Math.sin(r.angle)];
    const tip = (out: number, side: number): [number, number] => [c.x + (x * out - y * side) * t, c.y + (y * out + x * side) * t];
    rockets.moveTo(...tip(0.4, 0));
    rockets.lineTo(...tip(-0.3, 0.2));
    rockets.lineTo(...tip(-0.18, 0));
    rockets.lineTo(...tip(-0.3, -0.2));
    rockets.closePath();
    smoke.moveTo(...tip(-0.35, 0));
    smoke.lineTo(...tip(-0.35 - Math.min(1, r.age * 4), 0));
  }
  ctx.fillStyle = ctx.strokeStyle = color;
  ctx.setLineDash([]);
  ctx.globalAlpha = 0.45;
  ctx.lineWidth = Math.max(1, t * 0.12);
  ctx.stroke(smoke);
  ctx.globalAlpha = 1;
  ctx.fill(rockets);
  for (const b of s.hunters.bursts) {
    const share = b.age / BURST_SHOWN;
    const c = at(b.x, b.y);
    ctx.globalAlpha = 1 - share;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(c.x, c.y, t * (0.2 + 0.6 * share), 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

const place = (s: LevelScene, v: Vec): Vec => worldToScreen(s.camera, { x: v.x + s.origin.x, y: v.y + s.origin.y });
const offScreen = (s: LevelScene, x: number, y: number, w: number, h: number) => x + w < -4 || y + h < -4 || x > s.width + 4 || y > s.height + 4;

import type { Attempt } from '../play/trail';
import { worldToScreen, type Camera } from '../view/camera';
import type { Theme } from '../themes/theme';
import type { Vec } from '../model/types';

/** The ways the character went, as lines over the level: the newest is the clearest, and a cross marks where one died. */

export interface TrailScene {
  camera: Camera;
  theme: Theme;
  tile: number;
  origin: Vec;
}

/** How clear the newest and the oldest line are. */
const [NEW, OLD] = [0.85, 0.22];
/** Half the size of a cross, on screen. */
const CROSS = 6;

/** Finished attempts never change, so their lines are made only once. */
const lines = new WeakMap<Attempt, { path: Path2D; long: number }>();

/** A line in tiles. */
export function lineOf(a: Attempt): Path2D {
  const known = lines.get(a);
  if (known && known.long === a.points.length) return known.path;
  const path = new Path2D();
  for (let i = 0; i < a.points.length; i += 2) path[i === 0 ? 'moveTo' : 'lineTo'](a.points[i]!, a.points[i + 1]!);
  lines.set(a, { path, long: a.points.length });
  return path;
}

/** How clear a line is, by how many came after it. */
export const trailAlpha = (age: number): number => Math.max(OLD, NEW * 0.62 ** age);

/** Draws a line that starts from a place on screen, at a scale. */
export function strokeTrail(ctx: CanvasRenderingContext2D, theme: Theme, path: Path2D, zero: Vec, scale: number): void {
  ctx.save();
  ctx.lineJoin = ctx.lineCap = 'round';
  ctx.translate(zero.x, zero.y);
  ctx.scale(scale, scale);
  ctx.strokeStyle = theme.icon.halo;
  ctx.lineWidth = 4 / scale;
  ctx.stroke(path);
  ctx.strokeStyle = theme.level.figure;
  ctx.lineWidth = 2 / scale;
  ctx.stroke(path);
  ctx.restore();
}

/** Crosses at places on screen. They stay clearer than old lines. */
export function drawCrosses(ctx: CanvasRenderingContext2D, theme: Theme, at: readonly Vec[], size: number, alpha: number): void {
  if (at.length === 0) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.globalAlpha = Math.max(0.5, alpha);
  ctx.beginPath();
  for (const { x, y } of at) {
    ctx.moveTo(x - size, y - size);
    ctx.lineTo(x + size, y + size);
    ctx.moveTo(x + size, y - size);
    ctx.lineTo(x - size, y + size);
  }
  for (const [color, width] of [[theme.icon.halo, 6], [theme.level.surfaces.kill.color, 3]] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }
  ctx.restore();
}

/** `share` makes all of them fainter, for a level next door. */
export function drawTrails(ctx: CanvasRenderingContext2D, s: TrailScene, attempts: readonly Attempt[], share = 1): void {
  if (attempts.length === 0) return;
  const scale = s.tile * s.camera.zoom;
  const zero = worldToScreen(s.camera, s.origin);
  ctx.save();
  attempts.forEach((a, i) => {
    const alpha = trailAlpha(attempts.length - 1 - i) * share;
    ctx.globalAlpha = alpha;
    strokeTrail(ctx, s.theme, lineOf(a), zero, scale);
    if (a.died) drawCrosses(ctx, s.theme, [{ x: zero.x + a.points.at(-2)! * scale, y: zero.y + a.points.at(-1)! * scale }], CROSS, alpha);
  });
  ctx.restore();
}

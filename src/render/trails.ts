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

function lineOf(a: Attempt): Path2D {
  const known = lines.get(a);
  if (known && known.long === a.points.length) return known.path;
  const path = new Path2D();
  for (let i = 0; i < a.points.length; i += 2) path[i === 0 ? 'moveTo' : 'lineTo'](a.points[i]!, a.points[i + 1]!);
  lines.set(a, { path, long: a.points.length });
  return path;
}

export function drawTrails(ctx: CanvasRenderingContext2D, s: TrailScene, attempts: readonly Attempt[]): void {
  if (attempts.length === 0) return;
  const { theme } = s;
  const scale = s.tile * s.camera.zoom;
  const zero = worldToScreen(s.camera, s.origin);
  ctx.save();
  ctx.lineJoin = ctx.lineCap = 'round';
  attempts.forEach((a, i) => {
    const age = attempts.length - 1 - i;
    ctx.globalAlpha = Math.max(OLD, NEW * 0.62 ** age);
    ctx.save();
    ctx.translate(zero.x, zero.y);
    ctx.scale(scale, scale);
    const path = lineOf(a);
    ctx.strokeStyle = theme.icon.halo;
    ctx.lineWidth = 4 / scale;
    ctx.stroke(path);
    ctx.strokeStyle = theme.level.figure;
    ctx.lineWidth = 2 / scale;
    ctx.stroke(path);
    ctx.restore();
    if (!a.died) return;
    const [x, y] = [zero.x + a.points.at(-2)! * scale, zero.y + a.points.at(-1)! * scale];
    ctx.globalAlpha = Math.max(0.5, ctx.globalAlpha);
    for (const [color, width] of [[theme.icon.halo, 6], [theme.level.surfaces.kill.color, 3]] as const) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(x - CROSS, y - CROSS);
      ctx.lineTo(x + CROSS, y + CROSS);
      ctx.moveTo(x + CROSS, y - CROSS);
      ctx.lineTo(x - CROSS, y + CROSS);
      ctx.stroke();
    }
  });
  ctx.restore();
}

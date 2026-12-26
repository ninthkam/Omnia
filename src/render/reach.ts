import type { Reach } from '../play/jumps';
import { worldToScreen } from '../view/camera';
import type { TrailScene } from './trails';

/** Where the character could land from the take-off of the arc being drawn, lit up, with a faint outline round everywhere it can get. */

/** Places this close to each other are one stretch of ground, in tiles. */
const JOINED = 0.8;
/** The steepest ground between two of them. */
const STEEP = 1.3;

export function drawReach(ctx: CanvasRenderingContext2D, s: TrailScene, reach: Reach): void {
  if (reach.passed.size === 0) return;
  const scale = s.tile * s.camera.zoom;
  const zero = worldToScreen(s.camera, s.origin);
  const { arc } = s.theme.level.markup;
  ctx.save();
  ctx.lineJoin = ctx.lineCap = 'round';
  ctx.save();
  ctx.translate(zero.x, zero.y);
  ctx.scale(scale / 2, scale / 2);
  const { area, edge } = outlineOf(reach);
  ctx.fillStyle = ctx.strokeStyle = arc;
  ctx.globalAlpha = 0.07;
  ctx.fill(area);
  ctx.globalAlpha = 0.45;
  ctx.lineWidth = 3 / scale;
  ctx.stroke(edge);
  ctx.restore();

  ctx.save();
  ctx.translate(zero.x, zero.y);
  ctx.scale(scale, scale);
  const ground = groundOf(reach);
  ctx.strokeStyle = arc;
  for (const [alpha, width] of [[0.3, 11], [1, 4]] as const) {
    ctx.globalAlpha = alpha;
    ctx.lineWidth = width / scale;
    ctx.stroke(ground);
  }
  ctx.restore();
  ctx.restore();
}

/** The places it lands on, joined up along the ground. */
function groundOf(reach: Reach): Path2D {
  const path = new Path2D();
  const lands = [...reach.lands.values()].sort((a, b) => a.x - b.x);
  lands.forEach((a, i) => {
    path.moveTo(a.x - 0.15, a.y);
    path.lineTo(a.x + 0.15, a.y);
    for (let k = i + 1; k < lands.length && lands[k]!.x - a.x <= JOINED; k++) {
      const b = lands[k]!;
      if (b.x === a.x || Math.abs(b.y - a.y) > (b.x - a.x) * STEEP) continue;
      path.moveTo(a.x, a.y);
      path.lineTo(b.x, b.y);
      break;
    }
  });
  return path;
}

/** Everywhere it went, without the holes: what cannot be reached from around it is inside. In half tiles. */
function outlineOf(reach: Reach): { area: Path2D; edge: Path2D } {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of reach.passed.values()) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  // One more all round, to start from outside.
  const [w, h] = [x1 - x0 + 3, y1 - y0 + 3];
  const cells = new Uint8Array(w * h);
  for (const [x, y] of reach.passed.values()) cells[(y - y0 + 1) * w + x - x0 + 1] = 1;
  const OUT = 2;
  const todo = [0];
  cells[0] = OUT;
  while (todo.length > 0) {
    const i = todo.pop()!;
    const x = i % w;
    for (const [n, ok] of [[i - 1, x > 0], [i + 1, x < w - 1], [i - w, i >= w], [i + w, i + w < w * h]] as const) {
      if (!ok || cells[n] !== 0) continue;
      cells[n] = OUT;
      todo.push(n);
    }
  }
  const [area, edge] = [new Path2D(), new Path2D()];
  const line = (ax: number, ay: number, bx: number, by: number) => {
    edge.moveTo(ax, ay);
    edge.lineTo(bx, by);
  };
  for (let i = 0; i < w * h; i++) {
    if (cells[i] === OUT) continue;
    const [x, y] = [(i % w) + x0 - 1, Math.floor(i / w) + y0 - 1];
    area.rect(x, y, 1, 1);
    if (cells[i - 1] === OUT) line(x, y, x, y + 1);
    if (cells[i + 1] === OUT) line(x + 1, y, x + 1, y + 1);
    if (cells[i - w] === OUT) line(x, y, x + 1, y);
    if (cells[i + w] === OUT) line(x, y + 1, x + 1, y + 1);
  }
  return { area, edge };
}

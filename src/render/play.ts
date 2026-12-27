import type { Opening } from '../geometry/openings';
import { RESTED, type Character } from '../play/character';
import { HURT_SHOWN, type PlayFrame } from '../play/session';
import type { Rect, Vec } from '../model/types';
import type { Theme } from '../themes/theme';
import { worldToScreen, type Camera } from '../view/camera';
import { fontAt } from './items';
import { renderLevel, type LevelScene } from './level';
import { openingNow } from './openings';
import { exitWords, lockWords, touchWords, type Names } from './playWords';
import type { TerrainScene } from './terrain';
import { drawTrails } from './trails';

/** Draws a level being played: the level itself, then the character, with everything outside one camera view covered. */
export interface PlayScene {
  level: LevelScene & TerrainScene;
  frame: PlayFrame;
  /** The openings of the room. */
  openings: readonly Opening[];
  /** What pulls a lever, for the hint over one. */
  useKey: string;
  names: Names;
}

export function renderPlay(ctx: CanvasRenderingContext2D, s: PlayScene): void {
  const { level, frame } = s;
  const { camera, theme, tile, origin } = level;
  renderLevel(ctx, level);
  drawBarriers(ctx, level, s.openings, frame.doors);
  drawTrails(ctx, level, frame.attempts);
  const at = (p: Vec) => worldToScreen(camera, { x: p.x * tile + origin.x, y: p.y * tile + origin.y });
  const tall = level.player * camera.zoom;
  if (frame.death) drawDeath(ctx, at(frame.death), tall, frame.death.age, theme);
  drawRunner(ctx, at(frame), tall, frame.character, theme);
  if (frame.lever) drawKey(ctx, at({ x: (frame.lever.x0 + frame.lever.x1) / 2, y: Math.min(frame.lever.y0, frame.y - level.player / tile) }), s.useKey, theme);

  // Only what the camera shows.
  const { x, y, width, height } = viewOnScreen(level, frame.view);
  ctx.fillStyle = '#000000';
  ctx.beginPath();
  ctx.rect(0, 0, level.width, level.height);
  ctx.rect(x, y, width, height);
  ctx.fill('evenodd');
  if (frame.fade > 0) {
    ctx.globalAlpha = frame.fade;
    ctx.fillRect(x, y, width, height);
    ctx.globalAlpha = 1;
  }
  if (frame.health) drawHealth(ctx, { x, y }, frame.health, theme);
  if (frame.stamina) drawStamina(ctx, { x, y }, frame.health ? 1 : 0, frame.stamina, theme);
  drawWords(ctx, { x, y, width, height }, wordsNow(s), at(frame), theme);
}

/** What to say now, at most two lines. */
export function wordsNow({ frame, openings, names }: Pick<PlayScene, 'frame' | 'openings' | 'names'>): string[] {
  const { touched, lock, exit } = frame;
  // An open door needs no words, as the character is through it at once.
  const now = exit && frame.doors.get(exit.id);
  const door = exit && !now?.passes && openings.find((o) => o.door.id === exit.id);
  const here = lock ? lockWords(lock, names) : door ? exitWords(...openingNow(door, frame.doors), names, now?.why) : null;
  return [touched && touchWords(touched, names), here].filter((t) => t !== null);
}

/** Lines of text at the foot of the view, or at the top when the character is standing there. */
function drawWords(ctx: CanvasRenderingContext2D, view: Rect, lines: readonly string[], feet: Vec, theme: Theme): void {
  if (lines.length === 0) return;
  const size = 15;
  const step = size + 7;
  ctx.save();
  ctx.font = fontAt(theme.labels.roomFont, size);
  const w = Math.min(view.width - 16, Math.max(...lines.map((t) => ctx.measureText(t).width)) + 28);
  const h = lines.length * step + 12;
  const [x, foot] = [view.x + (view.width - w) / 2, view.y + view.height - h - 16];
  const y = feet.y > foot && feet.x > x - 20 && feet.x < x + w + 20 ? view.y + 16 : foot;
  ctx.fillStyle = theme.measure.background;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 6);
  ctx.fill();
  ctx.fillStyle = theme.measure.text;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  lines.forEach((t, i) => ctx.fillText(t, x + w / 2, y + 6 + step * (i + 0.5) + 0.5, w - 16));
  ctx.restore();
}

/** A key to press, just over a place. */
function drawKey(ctx: CanvasRenderingContext2D, at: Vec, key: string, theme: Theme): void {
  const size = 26;
  const [x, y] = [at.x - size / 2, at.y - size - 12];
  ctx.save();
  ctx.fillStyle = theme.measure.background;
  ctx.strokeStyle = theme.level.logic;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(x, y, size, size, 6);
  ctx.fill();
  ctx.stroke();
  ctx.font = fontAt(theme.labels.roomFont, 15);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = theme.measure.text;
  ctx.fillText(key, at.x, y + size / 2 + 1);
  ctx.restore();
}

const BAR = { width: 160, height: 10, inset: 16, between: 10 };

/** An empty bar in the corner of the view, the second one under the first. `fill` draws a stretch of it, from one share to another. */
function drawBar(ctx: CanvasRenderingContext2D, corner: Vec, row: number, theme: Theme, draw: (fill: (from: number, to: number, color: string, opacity?: number) => void) => void): void {
  const { width, height, inset, between } = BAR;
  const [x, y] = [corner.x + inset, corner.y + inset + row * (height + between)];
  ctx.save();
  ctx.fillStyle = theme.icon.halo;
  ctx.globalAlpha = 0.75;
  ctx.fillRect(x - 3, y - 3, width + 6, height + 6);
  draw((from, to, color, opacity = 1) => {
    ctx.globalAlpha = opacity;
    ctx.fillStyle = color;
    ctx.fillRect(x + width * from, y, width * (to - from), height);
  });
  ctx.restore();
}

/** What the last hit took fades out of the bar. */
function drawHealth(ctx: CanvasRenderingContext2D, corner: Vec, health: NonNullable<PlayFrame['health']>, theme: Theme): void {
  drawBar(ctx, corner, 0, theme, (fill) => {
    fill(health.now, health.before, theme.level.surfaces.kill.color, Math.max(0, 1 - health.age / HURT_SHOWN));
    fill(0, health.now, theme.level.figure);
  });
}

/** In the colour of climbable ground, or of water while it is air. While the character is tired it is faint, with a line where it will have rested enough; with no air left the last moment runs out in red. */
function drawStamina(ctx: CanvasRenderingContext2D, corner: Vec, row: number, stamina: NonNullable<PlayFrame['stamina']>, theme: Theme): void {
  const { climbable, water, kill } = theme.level.surfaces;
  const { now, tired, under, drowning } = stamina;
  drawBar(ctx, corner, row, theme, (fill) => {
    if (drowning > 0) fill(0, 1 - drowning, kill.color);
    else fill(0, now, under ? water.color : climbable.color, tired && !under ? 0.45 : 1);
    if (tired && !under) fill(RESTED - 0.006, RESTED + 0.006, theme.level.figure);
  });
}

function viewOnScreen(s: Pick<LevelScene, 'camera' | 'tile' | 'origin'>, view: Rect): Rect {
  const p = worldToScreen(s.camera, { x: view.x * s.tile + s.origin.x, y: view.y * s.tile + s.origin.y });
  const k = s.tile * s.camera.zoom;
  return { x: p.x, y: p.y, width: view.width * k, height: view.height * k };
}

/** The camera that shows a view (in tiles) as large as fits, in the middle of the canvas. Whole pixels, so walls do not shimmer as it moves. */
export function cameraFor(view: Rect, tile: number, origin: Vec, canvas: { width: number; height: number }, dpr: number): Camera {
  const zoom = Math.min(canvas.width / (view.width * tile), canvas.height / (view.height * tile));
  const px = 1 / (zoom * dpr);
  const start = (from: number, size: number, room: number) => Math.round((from - (room / zoom - size) / 2) / px) * px;
  return {
    zoom,
    x: start(view.x * tile + origin.x, view.width * tile, canvas.width),
    y: start(view.y * tile + origin.y, view.height * tile, canvas.height),
  };
}

/** A dashed line across each open door that the character cannot go through, or that holds it from below. */
function drawBarriers(ctx: CanvasRenderingContext2D, s: LevelScene, openings: readonly Opening[], doors: PlayFrame['doors']): void {
  ctx.save();
  ctx.strokeStyle = s.theme.level.figure;
  ctx.globalAlpha = 0.45;
  ctx.lineWidth = 2;
  ctx.setLineDash([3, 5]);
  ctx.beginPath();
  for (const [o, state] of openings.map((o) => openingNow(o, doors))) {
    if (!o.onWall || o.door.type !== 'open' || state === 'shut' || doors.get(o.door.id)?.passes) continue;
    const [a, b] = [worldToScreen(s.camera, o.seg.a), worldToScreen(s.camera, o.seg.b)];
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
  }
  ctx.stroke();
  ctx.restore();
}

/** One step of the walk, in tiles for a character two tiles tall. */
const STEP = 1.5;

type Limb = readonly [number, number];

/** Where hands and feet are while it slides, glides, dashes, climbs or swims. It looks to the right here. */
const POSES: Record<NonNullable<Character['pose']>, { legs: readonly [Limb, Limb]; arms: readonly [Limb, Limb] }> = {
  slide: { legs: [[0.17, 0.2], [0.13, 0.03]], arms: [[0.14, 0.88], [0.15, 0.6]] },
  glide: { legs: [[0.05, 0.04], [-0.12, 0.08]], arms: [[0.36, 0.88], [-0.36, 0.88]] },
  dash: { legs: [[-0.1, 0.1], [-0.3, 0.2]], arms: [[-0.12, 0.5], [-0.24, 0.56]] },
  swim: { legs: [[0.09, 0.03], [-0.09, 0.03]], arms: [[0.24, 0.62], [-0.2, 0.55]] },
  climb: { legs: [[0.16, 0.18], [0.16, 0.18]], arms: [[0.17, 0.82], [0.17, 0.82]] },
};

/** The stick figure of the Player tool, with arms and legs that move. `h` is its height on screen. */
export function drawRunner(ctx: CanvasRenderingContext2D, feet: Vec, h: number, c: Character, theme: Theme): void {
  const moving = c.grounded ? Math.min(1, Math.hypot(c.vx, c.vy) / 8) : 0;
  const swing = c.grounded ? Math.sin((c.stride / STEP) * Math.PI) * 0.24 * moving : 0;
  const airborne = !c.grounded;
  // Leans the way it is going.
  const lean = c.pose === 'dash' ? 0.32 * c.facing : c.pose === 'slide' || c.pose === 'climb' ? 0.05 * c.facing : Math.max(-0.1, Math.min(0.1, c.vx * 0.007));
  // A swimmer turns to lie along the way it goes, less so with its head out.
  const speed = Math.hypot(c.vx, c.vy);
  const turn = c.pose === 'swim' && speed > 1e-6 ? Math.atan2(c.vx * c.facing, -c.vy) * Math.min(1, speed / 6) * (c.under ? 0.9 : 0.5) : 0;
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  const p = (px: number, py: number): [number, number] => {
    const [x, y] = [px * cos + (py - 0.45) * sin, (py - 0.45) * cos - px * sin + 0.45];
    return [feet.x + (x * c.facing + lean * y) * h, feet.y - y * h];
  };
  const still = airborne ? 0 : 1 - moving;
  const pose = c.pose && POSES[c.pose];
  // Hand over hand, with the feet the other way round.
  const reach = c.pose === 'climb' ? Math.sin((c.stride / STEP) * Math.PI * 1.5 + 0.9) * 0.15 : c.pose === 'swim' ? Math.sin((c.stride / STEP) * Math.PI * 2) * 0.13 : 0;
  const shift = ([[x1, y1], [x2, y2]]: readonly [Limb, Limb], by: number): readonly Limb[] => [[x1, y1 + by], [x2, y2 - by]];
  const kick = c.pose === 'swim' ? reach : 0;
  const legs: readonly Limb[] = pose ? shift(pose.legs, -Math.abs(kick) - (c.pose === 'climb' ? reach : 0)).map(([x, y], i): Limb => [x + (i ? -kick : kick), Math.max(0.02, y)]) : airborne ? [[0.2, 0.14], [-0.16, 0.05]] : [[0.15 * still + swing, 0.02 + Math.max(0, -swing) * 0.3], [-0.15 * still - swing, 0.02 + Math.max(0, swing) * 0.3]];
  const arms: readonly Limb[] = pose ? shift(pose.arms, reach) : airborne ? [[0.2, 0.72], [-0.2, 0.7]] : [[0.18 * still - swing * 0.9, 0.46], [-0.18 * still + swing * 0.9, 0.46]];
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(...p(...legs[0]!));
  ctx.lineTo(...p(0, 0.38));
  ctx.lineTo(...p(...legs[1]!));
  ctx.moveTo(...p(0, 0.38));
  ctx.lineTo(...p(0, 0.72));
  ctx.moveTo(...p(...arms[0]!));
  ctx.lineTo(...p(0, 0.64));
  ctx.lineTo(...p(...arms[1]!));
  const [hx, hy] = p(0.02, 0.85);
  ctx.moveTo(hx + h * 0.12, hy);
  ctx.arc(hx, hy, h * 0.12, 0, Math.PI * 2);
  if (c.pose === 'glide') {
    // Something to hang from.
    ctx.moveTo(...p(-0.42, 0.86));
    ctx.quadraticCurveTo(...p(0, 1.4), ...p(0.42, 0.86));
  }
  if (c.pose === 'swim' && c.burst > 0) {
    for (const [x, long] of [[0.18, 0.5], [0, 0.75], [-0.18, 0.55]] as const) {
      ctx.moveTo(...p(x, -0.12));
      ctx.lineTo(...p(x, -0.12 - long));
    }
  }
  if (c.pose === 'dash') {
    for (const [y, long] of [[0.75, 0.5], [0.5, 0.75], [0.25, 0.55]] as const) {
      ctx.moveTo(...p(-0.35, y));
      ctx.lineTo(...p(-0.35 - long, y));
    }
  }
  const w = Math.max(1.5, h * 0.06);
  ctx.strokeStyle = theme.icon.halo;
  ctx.lineWidth = w + 4;
  ctx.stroke();
  ctx.strokeStyle = theme.level.figure;
  ctx.lineWidth = w;
  ctx.stroke();
  ctx.restore();
}

/** A ring that opens where the character died. */
function drawDeath(ctx: CanvasRenderingContext2D, feet: Vec, h: number, age: number, theme: Theme): void {
  const t = Math.min(1, age / 0.45);
  ctx.save();
  ctx.globalAlpha = 1 - t;
  ctx.strokeStyle = theme.level.surfaces.kill.color;
  ctx.lineWidth = Math.max(2, h * 0.08);
  ctx.beginPath();
  ctx.arc(feet.x, feet.y - h / 2, h * (0.3 + t * 0.7), 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

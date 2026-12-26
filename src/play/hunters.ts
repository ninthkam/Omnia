import { isCrusher, isSeer, seerSpeed, sightOf, STEP, wayOf } from '../model/obstacles';
import type { LevelElement, Vec } from '../model/types';
import type { Body } from './body';
import type { Edge, PlayWorld } from './playWorld';
import { clearFor, hitOnWay, roomAhead, slideOut } from './sight';
import { settle, type Mover, type Shown, type Travel } from './travel';

/**
 * Obstacles that act once they see the character: crushers, chase drones and
 * rocket turrets. One sees as far as its range, with nothing in between (see
 * sight.ts). A crusher is also one of the movers in travel.ts, so it is solid
 * like them; here is only how it moves. Measured in tiles and seconds.
 */

export interface Crusher {
  readonly block: Mover;
  readonly way: Vec;
  readonly range: number;
  readonly speed: number;
  readonly home: Vec;
  /** The deadly side, a little shorter than the block so its corners do not count. */
  readonly face: Edge;
  doing: 'rest' | 'charge' | 'hold' | 'back';
  /** How long it still holds. */
  left: number;
}

export interface Chaser {
  readonly id: string;
  readonly radius: number;
  readonly range: number;
  readonly speed: number;
  readonly home: Vec;
  /** Off while it waits for a trigger. */
  on: boolean;
  x: number;
  y: number;
  /** How far it moved in the last tick. */
  dx: number;
  dy: number;
  doing: 'rest' | 'chase' | 'search' | 'wait' | 'back';
  /** Where it last saw the character. */
  last: Vec;
  left: number;
  /** How long it has been getting nowhere. */
  stuck: number;
  /** The way it came, so it always finds back. */
  readonly trail: Vec[];
}

export interface Turret {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly range: number;
  readonly speed: number;
  on: boolean;
  /** How long it has had a clear view, and how long until it can fire again. */
  seen: number;
  left: number;
  rocket: Rocket | null;
  /** The way it looks, once it has seen the character. */
  aim: Vec | null;
}

export interface Rocket {
  readonly radius: number;
  x: number;
  y: number;
  dx: number;
  dy: number;
  angle: number;
  age: number;
}

/** Where a rocket went off, for a moment afterwards. */
export interface Burst {
  readonly x: number;
  readonly y: number;
  age: number;
}

export interface Hunters {
  readonly crushers: readonly Crusher[];
  readonly chasers: readonly Chaser[];
  readonly turrets: readonly Turret[];
  readonly byId: ReadonlyMap<string, Chaser | Turret>;
  /** The furthest any of them sees. */
  readonly range: number;
  bursts: Burst[];
  /** Drones and rockets near enough to touch the character, and crushers whose face is. */
  near: readonly (Chaser | Rocket)[];
  faces: readonly Edge[];
}

/** How long a crusher holds where it stopped, and how fast it goes back. */
export const CRUSHER_HOLD = 0.5;
export const CRUSHER_BACK = 3;
/** How long a chase drone looks round where it lost the character. */
export const CHASER_WAIT = 2;
/** How long a turret needs a clear view, and how long after a rocket went off it can fire again. */
export const TURRET_AIM = 0.5;
export const TURRET_WAIT = 1.5;
/** How large a rocket is, how quickly it turns (radians a second), and how long it flies. */
const ROCKET = 0.2;
export const ROCKET_TURN = 2.2;
export const ROCKET_LIFE = 6;
export const BURST_SHOWN = 0.35;

/** Between one mark of a drone's trail and the next. */
const CRUMB = 0.5;
/** Getting nowhere for this long counts as being there. */
const STUCK = 0.4;
/** What is this near can touch the character within a tick or two. */
const NEAR = 3;
/** Moving blocks this far past what can be seen still count. */
const COVER = 8;
/** The corners of a crusher's face that do no harm. */
const CORNER = 0.15;

/** `tile` is the size of a tile in map units. */
export function huntersOf(elements: readonly LevelElement[], travel: Travel, tile: number): Hunters {
  const seers = elements.filter(isSeer);
  const crushers = seers.filter(isCrusher).map((e): Crusher => {
    const block = travel.byId.get(e.id) as Mover;
    const way = STEP[wayOf(e)];
    const c: Crusher = { block, way, range: sightOf(e), speed: seerSpeed(e), home: { x: block.x, y: block.y }, face: { ax: 0, ay: 0, bx: 0, by: 0, nx: way.x, ny: way.y, piece: block }, doing: 'rest', left: 0 };
    settleFace(c);
    return c;
  });
  const chasers: Chaser[] = [];
  const turrets: Turret[] = [];
  for (const e of seers) {
    const base = { id: e.id, x: e.x / tile, y: e.y / tile, range: sightOf(e), speed: seerSpeed(e), on: true, left: 0 };
    if (e.type === 'chaser') chasers.push({ ...base, radius: e.size / tile / 2, home: { x: base.x, y: base.y }, dx: 0, dy: 0, doing: 'rest', last: { x: base.x, y: base.y }, stuck: 0, trail: [] });
    if (e.type === 'turret') turrets.push({ ...base, seen: 0, rocket: null, aim: null });
  }
  return { crushers, chasers, turrets, byId: new Map([...chasers, ...turrets].map((h) => [h.id, h])), range: Math.max(0, ...seers.map(sightOf)), bursts: [], near: chasers, faces: crushers.map((c) => c.face) };
}

/** Puts a crusher's deadly side where the block is now. */
function settleFace(c: Crusher): void {
  const { block: b, way, face } = c;
  const [x, y] = [b.x + (way.x * b.width) / 2, b.y + (way.y * b.height) / 2];
  const half = Math.max(b.width / 2 - Math.min(CORNER, b.width / 8), 0);
  const [ox, oy] = [Math.abs(way.y) * half, Math.abs(way.x) * half];
  [face.ax, face.ay, face.bx, face.by] = [x - ox, y - oy, x + ox, y + oy];
}

/** One tick of all of them. `at` is where the character's feet are. It comes before the other movers' tick. */
export function stepHunters(world: PlayWorld, dt: number, at: Vec, body: Body): void {
  const h = world.hunters;
  if (h.crushers.length + h.chasers.length + h.turrets.length === 0) return;
  const target = { x: at.x, y: at.y - body.height / 2 };
  const far = h.range + COVER;
  const cover = world.travel.movers.filter((m) => m.height > 0 && Math.abs(m.x - at.x) < far + m.width / 2 && Math.abs(m.y - at.y) < far + m.height / 2);
  for (const c of h.crushers) stepCrusher(world, cover, c, dt, target, body);
  for (const c of h.chasers) stepChaser(world, cover, c, dt, target);
  for (const t of h.turrets) stepTurret(world, cover, t, dt, target, h.bursts);
  for (const b of h.bursts) b.age += dt;
  if (h.bursts.some((b) => b.age >= BURST_SHOWN)) h.bursts = h.bursts.filter((b) => b.age < BURST_SHOWN);
  const reach = NEAR + body.height;
  const close = (x: number, y: number, r: number) => Math.abs(x - target.x) < reach + r && Math.abs(y - target.y) < reach + r;
  h.near = [...h.chasers.filter((c) => c.on && close(c.x, c.y, c.radius)), ...h.turrets.flatMap((t) => (t.rocket && close(t.rocket.x, t.rocket.y, ROCKET) ? [t.rocket] : []))];
  h.faces = h.crushers.filter((c) => c.block.on && close(c.block.x, c.block.y, c.block.width / 2)).map((c) => c.face);
}

function sees(world: PlayWorld, cover: readonly Mover[], from: Vec, range: number, target: Vec): boolean {
  const [dx, dy] = [target.x - from.x, target.y - from.y];
  return dx * dx + dy * dy <= range * range && hitOnWay(world, cover, from, target) === null;
}

function stepCrusher(world: PlayWorld, cover: readonly Mover[], c: Crusher, dt: number, target: Vec, body: Body): void {
  const { block: b, way } = c;
  const move = (far: number) => {
    [b.dx, b.dy] = [way.x * far, way.y * far];
    [b.x, b.y] = [b.x + b.dx, b.y + b.dy];
    settle(b);
    settleFace(c);
  };
  if (!b.on) {
    b.dx = b.dy = 0;
    return;
  }
  const others = () => cover.filter((m) => m !== b);
  if (c.doing === 'rest') {
    b.dx = b.dy = 0;
    if (inFront(c, target, body)) {
      // From the place on its face that is nearest.
      const half = (b.width / 2) * 0.9;
      const level = (v: number, mid: number) => Math.max(mid - half, Math.min(mid + half, v));
      const from = way.x !== 0 ? { x: b.x + (way.x * b.width) / 2, y: level(target.y, b.y) } : { x: level(target.x, b.x), y: b.y + (way.y * b.height) / 2 };
      if (hitOnWay(world, others(), from, target) === null) c.doing = 'charge';
    }
    if (c.doing === 'rest') return;
  }
  if (c.doing === 'charge') {
    const step = c.speed * dt;
    const far = roomAhead(world, others(), b, way, step);
    move(far);
    if (far < step - 1e-9) [c.doing, c.left] = ['hold', CRUSHER_HOLD];
  } else if (c.doing === 'hold') {
    b.dx = b.dy = 0;
    c.left -= dt;
    if (c.left <= 1e-9) c.doing = 'back';
  } else {
    const gone = (b.x - c.home.x) * way.x + (b.y - c.home.y) * way.y;
    const step = Math.min(gone, CRUSHER_BACK * dt);
    move(-step);
    if (gone - step <= 1e-9) c.doing = 'rest';
  }
}

/** Whether the character is in the strip before a crusher's face, and near enough. */
function inFront(c: Crusher, target: Vec, body: Body): boolean {
  const { block: b, way } = c;
  const along = (target.x - b.x) * way.x + (target.y - b.y) * way.y - b.width / 2;
  if (along <= 0 || along > c.range) return false;
  return way.x !== 0 ? Math.abs(target.y - b.y) < b.height / 2 + body.height / 2 : Math.abs(target.x - b.x) < b.width / 2 + body.radius;
}

function stepChaser(world: PlayWorld, cover: readonly Mover[], c: Chaser, dt: number, target: Vec): void {
  c.dx = c.dy = 0;
  if (!c.on) return;
  if (sees(world, cover, c, c.range, target)) {
    c.doing = 'chase';
    c.last = target;
    c.stuck = 0;
  } else if (c.doing === 'chase') c.doing = 'search';
  if (c.doing === 'rest') return;
  if (c.doing === 'wait') {
    c.left -= dt;
    if (c.left <= 1e-9) c.doing = 'back';
    return;
  }
  const step = c.speed * dt;
  const [x, y] = [c.x, c.y];
  if (c.doing === 'back') {
    goBack(world, cover, c, step);
  } else {
    if (c.trail.length === 0) c.trail.push({ ...c.home });
    toward(c, c.last, step);
    slideOut(world, cover, c, c.radius);
    leaveTrail(c);
    if (c.doing === 'search') {
      c.stuck = Math.hypot(c.x - x, c.y - y) < step * 0.2 ? c.stuck + dt : 0;
      if (c.stuck > STUCK || Math.hypot(c.last.x - c.x, c.last.y - c.y) < step) [c.doing, c.left, c.stuck] = ['wait', CHASER_WAIT, 0];
    }
  }
  [c.dx, c.dy] = [c.x - x, c.y - y];
}

/** Goes straight to a point, no further than a step. Returns whether it got there. */
function toward(c: Chaser, to: Vec, step: number): boolean {
  const [dx, dy] = [to.x - c.x, to.y - c.y];
  const far = Math.hypot(dx, dy);
  if (far <= step) {
    [c.x, c.y] = [to.x, to.y];
    return true;
  }
  c.x += (dx / far) * step;
  c.y += (dy / far) * step;
  return false;
}

function leaveTrail(c: Chaser): void {
  const was = c.trail.at(-1)!;
  if (Math.hypot(c.x - was.x, c.y - was.y) < CRUMB) return;
  // Where it has been before, it need not go round again.
  const again = c.trail.findIndex((p) => Math.hypot(p.x - c.x, p.y - c.y) < Math.min(CRUMB, c.radius));
  if (again >= 0) c.trail.length = again + 1;
  else c.trail.push({ x: c.x, y: c.y });
}

/** The way it came, or straight home as soon as that is free. */
function goBack(world: PlayWorld, cover: readonly Mover[], c: Chaser, step: number): void {
  if (c.trail.length > 1 && clearFor(world, cover, c, c.home, c.radius)) c.trail.length = 1;
  if (!toward(c, c.trail.at(-1) ?? c.home, step)) return;
  c.trail.pop();
  if (c.trail.length === 0) c.doing = 'rest';
}

function stepTurret(world: PlayWorld, cover: readonly Mover[], t: Turret, dt: number, target: Vec, bursts: Burst[]): void {
  if (t.rocket && !fly(world, cover, t.rocket, t.speed, dt, target)) {
    bursts.push({ x: t.rocket.x, y: t.rocket.y, age: 0 });
    t.rocket = null;
    t.left = TURRET_WAIT;
  } else if (t.left > 0) t.left -= dt;
  if (!t.on || !sees(world, cover, t, t.range, target)) {
    t.seen = 0;
    return;
  }
  const far = Math.hypot(target.x - t.x, target.y - t.y) || 1;
  t.aim = { x: (target.x - t.x) / far, y: (target.y - t.y) / far };
  t.seen += dt;
  if (t.rocket || t.left > 1e-9 || t.seen < TURRET_AIM - 1e-9) return;
  t.rocket = { radius: ROCKET, x: t.x, y: t.y, dx: 0, dy: 0, angle: Math.atan2(t.aim.y, t.aim.x), age: 0 };
}

/** One tick of a rocket, which keeps turning to the character. Returns false once it goes off. */
function fly(world: PlayWorld, cover: readonly Mover[], r: Rocket, speed: number, dt: number, target: Vec): boolean {
  r.age += dt;
  const off = Math.atan2(target.y - r.y, target.x - r.x) - r.angle;
  const turn = Math.atan2(Math.sin(off), Math.cos(off));
  r.angle += Math.max(-ROCKET_TURN * dt, Math.min(ROCKET_TURN * dt, turn));
  const [x, y] = [Math.cos(r.angle), Math.sin(r.angle)];
  const step = speed * dt;
  const ahead = step + r.radius;
  const hit = hitOnWay(world, cover, r, { x: r.x + x * ahead, y: r.y + y * ahead });
  const far = hit === null ? step : Math.min(step, hit * ahead);
  [r.dx, r.dy] = [x * far, y * far];
  [r.x, r.y] = [r.x + r.dx, r.y + r.dy];
  return hit === null && r.age < ROCKET_LIFE;
}

/** Everything back to where it starts. The blocks of crushers are put back with the other movers. What waits for a trigger is left to that. */
export function resetHunters(h: Hunters): void {
  for (const c of h.crushers) {
    [c.block.x, c.block.y] = [c.home.x, c.home.y];
    [c.doing, c.left] = ['rest', 0];
    settleFace(c);
  }
  for (const c of h.chasers) {
    [c.x, c.y, c.dx, c.dy, c.left, c.stuck] = [c.home.x, c.home.y, 0, 0, 0, 0];
    c.doing = 'rest';
    c.trail.length = 0;
  }
  for (const t of h.turrets) [t.seen, t.left, t.rocket, t.aim] = [0, 0, null, null];
  h.bursts = [];
  h.near = h.chasers;
  h.faces = h.crushers.map((c) => c.face);
}

/** A chase drone as it is some share of the way from the last tick to this one, or null if it is none. */
export function chaserAt(h: Hunters, id: string, share: number): Shown | null {
  const c = h.byId.get(id);
  return c && 'trail' in c ? { x: c.x - c.dx * (1 - share), y: c.y - c.dy * (1 - share), turn: 0, open: 0 } : null;
}

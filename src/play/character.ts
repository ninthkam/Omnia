import { canStand, catching, deepest, footing, touchesDeadly, walls, wedged, type Body, type Contact } from './body';
import { climb, grab } from './climb';
import { windOn } from './hazards';
import { smash, tread, type Piece, type Touched } from './pieces';
import type { PlayWorld } from './playWorld';
import { harmOf, jumpNumbers, type Moves } from './profile';
import { leverAt } from './signals';
import { settle, type Mover } from './travel';
import { atSurface, burst, currentOn, headUnder, inDeep, leapSpeed, startBurst, swim } from './swim';

/**
 * The test character: how it stands, runs, jumps, falls, slides, dashes, glides,
 * wades, breathes and tires (climbing and swimming are in climb.ts and swim.ts).
 * One call of `stepCharacter` is one tick of a fixed length, and depends on nothing
 * but its arguments, so the same controls always give the same run.
 * Measured in tiles and seconds; y grows downwards.
 */

/** The length of a tick. */
export const TICK = 1 / 120;

/** What the player is holding. `move` runs from -1 (left) to 1 (right). */
export interface Controls {
  move: number;
  run: boolean;
  jump: boolean;
  /** Lets go of thin platforms, and of walls. Climbs down. */
  down: boolean;
  dash: boolean;
  /** Holds on to climbable ground. */
  grab: boolean;
  /** Climbs up. With `upJumps` it also jumps, except where it climbs. */
  up: boolean;
  upJumps: boolean;
  /** Pulls a lever. */
  use: boolean;
  /** How far a stick is tilted up (1) or down (-1), for swimming; 0 when it is up and down that say so. */
  tilt: number;
}

export const NO_CONTROLS: Controls = { move: 0, run: false, jump: false, down: false, dash: false, grab: false, up: false, upJumps: false, use: false, tilt: 0 };

export interface Character {
  /** Where the feet are. */
  x: number;
  y: number;
  vx: number;
  vy: number;
  grounded: boolean;
  /** The normal of the ground it stands on. */
  nx: number;
  ny: number;
  /** Which way it looks: 1 is right. */
  facing: 1 | -1;
  /** Time left in which a jump still counts after leaving the ground. */
  coyote: number;
  /** Time left in which a jump pressed too early still counts. */
  buffer: number;
  /** In a jump that rises further while the button is held. */
  rising: boolean;
  jumpHeld: boolean;
  upHeld: boolean;
  /** How far it has gone along the ground, for drawing its steps. */
  stride: number;
  /** The highest it has been since it left the ground. */
  peak: number;
  /** From 1 (all of it) to 0. */
  health: number;
  /** The share of the stamina bar left, and whether it ran out and has not come back enough yet. */
  stamina: number;
  tired: boolean;
  /** What it is doing in place of falling or running, for drawing it. */
  pose: 'slide' | 'glide' | 'dash' | 'climb' | 'swim' | null;

  /** The wall it touches, or just left (-1 is on its left), and the time left in which it can still jump off it. */
  wallSide: Side;
  wallTime: number;
  /** The last wall touched since it landed. */
  lastWall: Side;
  /** The wall it last jumped off since it landed or reached a facing one, and how high up. It can only do so again from there or below. */
  kickSide: Side;
  kickY: number;
  /** Time left after jumping off a wall in which it cannot steer back. */
  lock: number;
  /** Whether the second jump, and the dash in the air, are used up. */
  doubled: boolean;
  dashed: boolean;
  /** Whether jump was pressed in the air and is still held, which is what glides. */
  floating: boolean;
  /** Ticks left of a dash, which way it goes, the speed it had before, and the time until the next one. */
  dash: number;
  dashDir: 1 | -1;
  dashFrom: number;
  dashWait: number;
  dashHeld: boolean;

  /** The side it holds on to climbable ground on, and the ledge it is pulling itself up to. */
  hold: Side;
  ledge: { x: number; y: number } | null;
  /** It let go by jumping: the grab button does nothing more until it is pressed again. */
  letGo: boolean;

  useHeld: boolean;
  /** The mover it stands on. Its speed is then measured from there. */
  ride: Mover | null;
  /** Time left of the way a launch pad throws it, which it cannot steer. */
  thrown: number;

  /** Whether it is deep enough in water to swim, and whether its head is under. */
  wet: boolean;
  under: boolean;
  /** Leaping out of the water: until it is out, or falls back, the water does not hold it. */
  leaping: boolean;
  /** How long it has been under water without air. */
  drowning: number;
  /** Ticks left of a swim dash, and the way it goes. */
  burst: number;
  burstX: number;
  burstY: number;
}

type Side = -1 | 0 | 1;

export function characterAt(x: number, y: number, facing: 1 | -1 = 1): Character {
  return {
    x, y, vx: 0, vy: 0, grounded: false, nx: 0, ny: -1, facing, coyote: 0, buffer: 0, rising: false, jumpHeld: false, upHeld: false, stride: 0, peak: y, health: 1, stamina: 1, tired: false,
    pose: null, wallSide: 0, wallTime: 0, lastWall: 0, kickSide: 0, kickY: 0, lock: 0, doubled: false, dashed: false, floating: false, dash: 0, dashDir: 1, dashFrom: 0, dashWait: 0, dashHeld: false,
    hold: 0, ledge: null, letGo: false,
    useHeld: false, ride: null, thrown: 0,
    wet: false, under: false, leaping: false, drowning: 0, burst: 0, burstX: 0, burstY: 0,
  };
}

/** A jump counts for this long after walking off an edge, and when pressed this long before landing. */
const COYOTE = 0.09;
const BUFFER = 0.12;
/** Letting go of jump early makes gravity this much stronger until the top. */
const CUT = 2.6;
/** Nothing goes faster, unless its own running jumps come near it. */
const MAX_SPEED = 30;
const AIR_ACCELERATION = 36;
const AIR_DRAG = 6;
/** Speed above what is asked for (from a slope, say) wears off this slowly. */
const MOMENTUM_LOSS = 12;
/** Turning round on the ground is quicker than starting. */
const TURN = 1.6;
/** How much a slope helps or hinders. */
const GRADE = 0.35;
/** The share of a fall's speed that carries on along a slope. */
const LANDING = 0.5;
/** A runner leaves the ground when, this long from now, it would be this far above it (less is needed off the top of a ramp). */
const FLIGHT_TIME = 0.12;
const FLIGHT_GAP = 0.35;
const RAMP_GAP = 0.05;
/** The body stays this close to the ground without falling, and may be this deep in it. */
const SKIN = 0.004;
const SLACK = 1e-4;
/** Longest move at once, as a share of the body's radius, so nothing thin is passed through. */
const STRIDE = 0.35;

/** A jump off a wall still counts this long after leaving it. It goes away from the wall at this share of the run speed. */
const WALL_COYOTE = 0.09;
const KICK = 0.85;
/** After jumping off a wall it cannot steer for this long, or for this share of a short jump. */
const KICK_LOCK = 0.15;
const KICK_SHARE = 0.2;
/** How quickly sliding and gliding slow a fall down. */
const GRIP = 110;
/** About how fast a dash goes, and the rest between two of them. */
export const DASH_SPEED = 34;
export const DASH_WAIT = 0.15;

/** How high a flat bumper throws a character of ordinary weight. */
const BUMP = 6;
/** The share of its speed it keeps as it falls through ground it breaks. */
const BREAK_KEEP = 0.5;
/** A fall may be this much short of the break height, as a place on a ledge is never exact. */
const BREAK_SLACK = 0.05;

/** Squeezed by more than this many tiles, it is crushed. */
const CRUSH = 0.15;
/** A launch pad throws at least this high, and at least this share of how far it throws. */
const RISE = 1;
const RISE_SHARE = 0.25;

/** Once the bar is empty it tires until this share of it is back. */
export const RESTED = 0.2;

/** Without swimming, in water it moves at this share of its speed, jumps this share of its height, is pulled down this much less and sinks this fast. */
const WADE = 0.5;
const WADE_JUMP = 0.5;
const WADE_PULL = 0.25;
const SINK = 4;
/** How quickly water takes away the speed of a fall. */
const DRAG = 3.5;
/** Wind from below that is this strong holds a falling character of ordinary weight in the air. */
export const HOVER = 14;
/** How much of the wind is felt on the ground, how quickly it takes along someone who does nothing in the air, and slows a fall. */
const GROUND_WIND = 0.25;
const WIND_PUSH = 22;
const LIFT = 45;
/** With no air left it lasts this long. */
export const LAST_BREATH = 1;

const toward = (v: number, to: number, by: number) => (v < to ? Math.min(to, v + by) : Math.max(to, v - by));

/** What happened during a tick. */
export type Outcome = 'alive' | 'dead';

/** Moves the character on by one tick. Changes `c`. */
export function stepCharacter(c: Character, input: Controls, world: PlayWorld, body: Body, profile: Moves): Outcome {
  const { gravity, jumpSpeed } = jumpNumbers(profile);
  const secondSpeed = Math.sqrt(2 * gravity * profile.doubleJumpHeight);
  const dashTicks = Math.max(1, Math.round(profile.dashLength / (DASH_SPEED * TICK)));
  const dashSpeed = profile.dashLength / (dashTicks * TICK);
  const move = Math.max(-1, Math.min(1, input.move));
  const runs = input.run && profile.canRun && !c.tired;

  if (!carry(c, input, world, body, profile)) return 'dead';
  if (input.use && !c.useHeld) {
    const lever = leverAt(world.signals, c, body);
    if (lever) lever.on = !lever.on;
  }
  c.useHeld = input.use;
  c.wet = inDeep(c, world, body);
  c.under = headUnder(c, world, body);
  if (c.leaping && (!c.wet || c.vy >= 0)) c.leaping = false;
  const swims = c.wet && profile.canSwim && !c.leaping;
  const wades = c.wet && !profile.canSwim;
  if (c.wet) {
    // Water breaks a fall, and gives back what landing does.
    c.peak = c.y;
    c.doubled = c.dashed = false;
    c.lastWall = c.kickSide = 0;
  }
  if (!c.wet && c.hold === 0) launch(c, world, gravity);
  // A current carries along whoever cannot swim, and lifts them when it is strong enough.
  const current = c.wet ? currentOn(c, world, body) : null;
  const drift = wades && current ? current : null;
  const sink = SINK * Math.sqrt(profile.weight) + (drift?.y ?? 0);
  if (drift && sink < 0) c.grounded = false;
  // Wind takes a heavy character along less, and nobody under water or holding on.
  const wind = !c.wet && c.hold === 0 ? windOn(world.hazards, c, body) : null;
  const heft = Math.sqrt(profile.weight);
  const gust = wind && { x: wind.x / heft, up: -wind.y / heft };
  if (gust && gust.up > HOVER) c.grounded = false;
  const asked = move * (runs ? profile.runSpeed : profile.walkSpeed) * (wades ? WADE : 1);
  const target = asked + (drift?.x ?? 0) + (gust ? gust.x * (c.grounded ? GROUND_WIND : 1) : 0);

  if (!input.grab) c.letGo = false;
  const mayHold = profile.canClimb && !c.tired;
  if (c.hold !== 0 && !c.ledge && !(mayHold && input.grab)) c.hold = 0;
  // From the ground it takes up as well, and on the way up in a jump it waits until that slows down.
  else if (c.hold === 0 && mayHold && input.grab && !c.letGo && c.dash === 0 && c.burst === 0 && c.lock <= 0 && (input.up || (!c.grounded && c.vy >= -profile.climbSpeed))) grab(c, world, body, move);
  // Up is for climbing while it holds on, and may be a jump otherwise.
  const upJumps = input.up && input.upJumps && c.hold === 0;
  const jumping = input.jump || upJumps;

  const jumpPressed = (input.jump && !c.jumpHeld) || (upJumps && !c.upHeld);
  const dashPressed = input.dash && !c.dashHeld;
  c.buffer = jumpPressed ? BUFFER : Math.max(0, c.buffer - TICK);
  c.jumpHeld = input.jump;
  c.upHeld = input.up;
  c.dashHeld = input.dash;
  c.coyote = c.grounded ? COYOTE : Math.max(0, c.coyote - TICK);
  c.dashWait = Math.max(0, c.dashWait - TICK);
  if (!jumping) c.floating = false;

  const beside = feelWalls(c, world, body, move);
  if (move !== 0 && c.lock <= 0 && c.dash === 0 && c.hold === 0) c.facing = move > 0 ? 1 : -1;

  if (dashPressed && profile.canDash && !c.wet && !c.ledge && c.dash === 0 && c.dashWait <= 0 && !(c.dashed && !c.grounded)) {
    // From a wall it goes away from it, unless it can break through.
    if (c.hold !== 0 || (!c.grounded && (c.facing === 1 ? beside.right : beside.left) && !breaksAhead(c, world, body))) c.facing = c.facing === 1 ? -1 : 1;
    c.dashDir = c.facing;
    c.dashFrom = Math.max(0, along(c) * c.dashDir);
    c.dash = dashTicks;
    c.dashed = !c.grounded;
    c.rising = c.floating = false;
    c.lock = c.thrown = 0;
    c.hold = 0;
  }

  if (c.burst > 0 && !swims) {
    // Through the surface it leaps, straight on.
    if (!c.wet) {
      const v = leapSpeed(c, world, body, profile, gravity);
      leave(c, c.burstY * v);
      c.vx = c.burstX * v;
      c.rising = false;
      c.peak = c.y;
    }
    c.burst = 0;
  } else if (dashPressed && swims && profile.canSwimDash && !c.ledge && c.burst === 0 && c.dashWait <= 0) startBurst(c, input, jumping, profile);

  if (c.hold !== 0 && !(c.buffer > 0 && !c.ledge && profile.canJump)) {
    const { stride } = c;
    climb(c, input, world, body, profile, TICK);
    c.pose = 'climb';
    return breathe(c, profile, c.stride === stride ? 'hold' : 'climb') || touchesDeadly(world, body, c.x, c.y) ? 'dead' : 'alive';
  }

  if (swims && c.hold === 0) {
    if (c.dash > 0) endDash(c, target);
    if (c.burst === 0 && c.buffer > 0 && profile.canJump && atSurface(c, world, body)) {
      leave(c, -jumpSpeed);
      c.leaping = true;
    } else {
      c.grounded = c.rising = c.floating = false;
      c.lock = c.wallTime = 0;
      if (c.burst > 0) burst(c, input, world, body, profile);
      else swim(c, input, jumping, world, body, profile, current!, TICK);
      c.pose = 'swim';
      return breathe(c, profile, 'rest') || touchesDeadly(world, body, c.x, c.y) ? 'dead' : 'alive';
    }
  }

  if (c.dash > 0) setSpeed(c, c.dashDir * dashSpeed);
  else if (c.grounded) walk(c, target, profile, gust !== null && asked === 0);
  else if (c.lock > 0) c.lock = Math.max(0, c.lock - TICK);
  else if (c.thrown > 0) c.thrown = Math.max(0, c.thrown - TICK);
  else {
    const over = !wades && target !== 0 && !(gust && asked === 0) && Math.sign(target) === Math.sign(c.vx) && Math.abs(c.vx) > Math.abs(target);
    if (!over) c.vx = toward(c.vx, target, (target === 0 ? AIR_DRAG : gust && asked === 0 ? WIND_PUSH : AIR_ACCELERATION) * TICK);
  }

  if (c.hold !== 0) {
    if (profile.canWallJump && !c.wet) {
      // Holding on it can always kick off, but never higher than one jump above where it last did.
      const above = c.kickSide === c.hold ? Math.max(0, c.kickY - c.y) : 0;
      c.wallSide = c.hold;
      kick(c, profile, -Math.sqrt(2 * gravity * Math.max(0, profile.jumpHeight - above)));
    } else {
      c.letGo = true;
      c.buffer = 0;
    }
    c.hold = 0;
  } else if (c.buffer > 0 && c.coyote > 0 && profile.canJump) {
    if (c.dash > 0) endDash(c, target);
    // On top of the speed it has, so running up a slope jumps higher; running down one does not make it lower.
    leave(c, wades ? -Math.sqrt(2 * gravity * WADE_PULL * profile.jumpHeight * WADE_JUMP) : Math.min(0, c.vy) - jumpSpeed);
  } else if (c.buffer > 0 && !c.grounded && !c.wet && c.wallTime > 0 && profile.canWallJump && (c.kickSide !== c.wallSide || c.y >= c.kickY - KICK_SLACK)) {
    if (c.dash > 0) endDash(c, target);
    kick(c, profile, -jumpSpeed);
  } else if (jumpPressed && !c.grounded && !c.wet) {
    if (profile.canDoubleJump && !c.doubled) {
      if (c.dash > 0) endDash(c, target);
      leave(c, Math.min(c.vy, -secondSpeed));
      c.doubled = true;
    }
    c.floating = true;
  }
  if (!c.grounded) dismount(c);
  if (c.vy >= 0 || c.grounded) c.rising = false;

  // Down a wall, or on the air, it falls no faster than so much.
  const falling = !c.grounded && c.dash === 0 && c.vy >= 0 && !c.wet;
  const sliding = falling && profile.canWallSlide && !input.down && ((move > HOLD && beside.right) || (move < -HOLD && beside.left));
  // Wind from below can carry it up on its glide.
  const lift = !c.grounded && !c.wet && c.dash === 0 && c.thrown <= 0 ? (gust?.up ?? 0) : 0;
  const gliding = (falling || (lift > 0 && !c.rising)) && !sliding && profile.canGlide && c.floating;
  c.pose = c.dash > 0 ? 'dash' : sliding ? 'slide' : gliding ? 'glide' : null;
  let pull = c.dash > 0 ? 0 : gravity * (c.vy < 0 && c.rising && !jumping ? CUT : 1);
  if (sliding || gliding) {
    const limit = sliding ? profile.slideSpeed : profile.glideSpeed - Math.max(0, lift);
    if (c.vy > limit) [c.vy, pull] = [Math.max(limit, c.vy - GRIP * TICK), 0];
    else pull = Math.min(pull, (limit - c.vy) / TICK);
    // Once it has slowed down, the fall so far no longer counts.
    if (c.vy <= limit) c.peak = c.y;
  }

  if (lift !== 0 && !sliding && !gliding) {
    // A jump goes higher in wind from below, and lower in wind from above.
    if (c.vy < 0 || lift < 0) pull *= Math.max(0.3, 1 - lift / HOVER / 2);
    if (lift > 0) {
      const limit = HOVER - lift;
      pull = c.vy > limit ? Math.max(-LIFT, (limit - c.vy) / TICK) : Math.min(pull, (limit - c.vy) / TICK);
      // It lands as hard as it falls, however far that was.
      c.peak = Math.max(c.peak, c.y - Math.max(0, c.vy) ** 2 / (2 * gravity));
    }
  }

  if (wades && !c.grounded && c.dash === 0) {
    pull *= WADE_PULL;
    if (c.vy > sink) [c.vy, pull] = [sink + (c.vy - sink) * Math.exp(-DRAG * TICK), 0];
    else pull = Math.min(pull, (sink - c.vy) / TICK);
  }

  const top = Math.max(MAX_SPEED, Math.hypot(profile.runSpeed, jumpSpeed, profile.canDoubleJump ? secondSpeed : 0) * 1.25, Math.hypot(profile.runSpeed, bumpSpeed(profile)), profile.canSwimDash ? Math.sqrt(2 * gravity * (profile.leapHeight + body.height)) : 0, c.dash > 0 ? dashSpeed : 0, c.thrown > 0 ? Math.hypot(c.vx, c.vy) : 0);
  const speed = Math.hypot(c.vx, c.vy) + pull * TICK;
  const n = Math.max(1, Math.ceil((speed * TICK) / (body.radius * STRIDE)));
  for (let i = 0; i < n; i++) {
    if (c.grounded) moveOnGround(c, input, world, body, profile, gravity, TICK / n);
    else moveInAir(c, input, world, body, profile, pull, top, TICK / n);
    if (c.health <= 1e-9 || touchesDeadly(world, body, c.x, c.y)) return 'dead';
  }

  if (!c.grounded) dismount(c);
  // A bumper may have ended it on the way.
  if (c.dash > 0) {
    const blocked = along(c) * c.dashDir < dashSpeed * DASH_STOP;
    if (--c.dash === 0 || blocked) endDash(c, blocked ? null : target);
  }
  // Running is what tires, not standing at a run button, nor being in the air.
  const doing = !c.grounded ? 'air' : runs && c.dash === 0 && Math.abs(asked) > profile.walkSpeed && Math.abs(along(c)) > profile.walkSpeed / 2 ? 'run' : 'rest';
  return breathe(c, profile, doing) ? 'dead' : 'alive';
}

/** What a tick takes from the stamina bar, or gives back. Under water it is air, whatever it does, unless it breathes there. Returns whether it drowned. */
function breathe(c: Character, p: Moves, doing: 'run' | 'climb' | 'hold' | 'rest' | 'air'): boolean {
  if (!p.stamina) {
    c.stamina = 1;
    c.tired = false;
    c.drowning = 0;
    return false;
  }
  const { size, run, climb, air, refill } = p.stamina;
  const drowns = c.under && !p.canBreathe;
  const change = drowns ? -air : { run: -run, climb: -climb, hold: -climb / 2, rest: refill, air: 0 }[doing];
  c.stamina = Math.max(0, Math.min(1, c.stamina + (change * TICK) / size));
  if (c.stamina === 0) c.tired = true;
  else if (c.stamina >= RESTED) c.tired = false;
  // An empty bar leaves a moment to reach air.
  c.drowning = drowns && c.stamina === 0 ? c.drowning + TICK : 0;
  return c.drowning >= LAST_BREATH;
}

/** How far the stick must lean towards a wall to hold on to it. */
const HOLD = 0.3;
/** How squarely a dash must hit something to break it, and how near a wall counts as in front. */
const CHARGE = 0.3;
const AHEAD = 0.06;
/** Coming back to the same height on a wall need not be exact. */
const KICK_SLACK = 0.02;
/** A dash ends when something takes away all but this share of its speed. */
const DASH_STOP = 0.3;

/** Speed to the right: along the ground, or across the air. */
const along = (c: Character) => (c.grounded ? c.vx * -c.ny + c.vy * c.nx : c.vx);

/** Sets the speed to the right, along the ground or straight across the air. */
function setSpeed(c: Character, v: number): void {
  [c.vx, c.vy] = c.grounded ? [v * -c.ny, v * c.nx] : [v, 0];
}

/** Ends a dash at the speed it started with, or the one asked for; with null, at a stop. */
function endDash(c: Character, target: number | null): void {
  setSpeed(c, target === null ? 0 : c.dashDir * Math.max(c.dashFrom, target * c.dashDir));
  c.dash = 0;
  c.dashWait = DASH_WAIT;
}

/** Jumps up and away from the wall at `wallSide`. */
function kick(c: Character, p: Moves, vy: number): void {
  c.kickY = c.kickSide === c.wallSide ? Math.max(c.kickY, c.y) : c.y;
  c.kickSide = c.wallSide;
  c.facing = c.wallSide === 1 ? -1 : 1;
  c.vx = c.facing * (p.canRun ? Math.max(p.walkSpeed, p.runSpeed * KICK) : p.walkSpeed);
  c.lock = Math.min(KICK_LOCK, (p.jumpDistance / p.runSpeed) * KICK_SHARE);
  c.wallTime = 0;
  leave(c, vy);
}

/** Starts a jump of any kind. */
function leave(c: Character, vy: number): void {
  c.vy = vy;
  c.grounded = false;
  c.rising = true;
  c.floating = false;
  c.coyote = 0;
  c.buffer = 0;
  c.thrown = 0;
}

/** How fast something it stands on goes. */
const speedOn = (m: Mover | null) => (m ? { x: m.dx / TICK, y: m.dy / TICK } : { x: 0, y: 0 });

/** Now stands on this. Its speed over the level stays the same. */
function mount(c: Character, on: Touched | null): void {
  const next = on?.kind === 'mover' ? on : null;
  if (next === c.ride) return;
  c.vx += speedOn(c.ride).x - speedOn(next).x;
  c.ride = next;
}

/** Leaves what it stood on, and takes its speed along. One that goes down does not make a jump lower. */
export function dismount(c: Character): void {
  if (!c.ride) return;
  const v = speedOn(c.ride);
  c.vx += v.x;
  c.vy += Math.min(0, v.y);
  c.ride = null;
}

/** What movers did to it in this tick: they carry whoever stands on them, lift, and push aside. Returns false if it was crushed. */
function carry(c: Character, input: Controls, world: PlayWorld, body: Body, p: Moves): boolean {
  if (!c.grounded) c.ride = null;
  const near = world.travel.nearMovers;
  if (near.length === 0) return true;
  if (c.ride) {
    c.x += c.ride.dx;
    c.y += c.ride.dy;
  } else if (c.hold === 0 && !input.down) {
    // A thin platform on its way up takes along whoever it passes, unless they rise faster.
    for (const m of near) {
      if (!m.ledge || m.dy >= 0 || c.y <= m.y || c.y > m.y - m.dy + SKIN * 2 || !(c.grounded || c.vy >= m.dy / TICK) || !catching(world, body, c.x, m.y, m.y)) continue;
      c.y = m.y;
      if (!c.grounded) land(c, 0, -1, p, world, m);
      break;
    }
  }
  // Fast blocks come in smaller steps, so they never skip past a small body.
  const far = near.reduce((most, m) => (m.ledge ? most : Math.max(most, Math.hypot(m.dx, m.dy))), 0);
  const steps = c.ride ? 1 : Math.max(1, Math.ceil(far / (body.radius * STRIDE)));
  for (let i = steps - 1; i >= 0; i--) {
    if (steps > 1) for (const m of near) if (!m.ledge) settle(m, i / steps);
    pushOut(c, world, body);
  }
  return deepest(world, body, c.x, c.y, CRUSH) === null;
}

/** Out of whatever has moved into it. */
function pushOut(c: Character, world: PlayWorld, body: Body): void {
  for (let i = 0; i < 14; i++) {
    const hit = deepest(world, body, c.x, c.y, SLACK);
    if (!hit) break;
    if (c.grounded && canStand(hit.ny)) c.y -= hit.depth / -hit.ny;
    else [c.x, c.y] = [c.x + hit.nx * hit.depth, c.y + hit.ny * hit.depth];
  }
}

/** Steps on a launch pad: thrown so that its feet get to the tip of the arrow, at the top of its flight if that is high enough. */
function launch(c: Character, world: PlayWorld, gravity: number): void {
  if (!c.grounded && c.vy < 0) return;
  const pad = world.travel.pads.find((q) => q.on && c.x >= q.x0 && c.x <= q.x1 && c.y <= q.foot + SKIN * 4 && c.y + Math.max(0, c.vy) * TICK >= q.top);
  if (!pad) return;
  const across = pad.tip.x - c.x;
  const up = c.y - pad.tip.y;
  const high = Math.max(up, RISE, Math.abs(across) * RISE_SHARE);
  const time = Math.sqrt((2 * high) / gravity) + Math.sqrt((2 * (high - up)) / gravity);
  c.ride = null;
  leave(c, -Math.sqrt(2 * gravity * high));
  c.vx = across / time;
  if (Math.abs(c.vx) > 0.1) c.facing = c.vx > 0 ? 1 : -1;
  freshen(c);
  c.lock = 0;
  c.thrown = time;
}

/** Thrown into the air by something: it gives back what landing does, and the fall starts here. It goes as high however briefly jump is pressed. */
function freshen(c: Character): void {
  c.rising = c.doubled = c.dashed = false;
  c.lastWall = c.kickSide = 0;
  c.wallTime = 0;
  if (c.dash > 0) c.dashWait = DASH_WAIT;
  c.dash = c.burst = 0;
  c.peak = c.y;
}

const OPEN = { left: false, right: false };

/** Notices the walls beside it, and what landing or reaching one gives back. */
function feelWalls(c: Character, world: PlayWorld, body: Body, move: number): { left: boolean; right: boolean } {
  if (c.grounded) {
    c.peak = c.y;
    c.lastWall = c.kickSide = 0;
    c.wallTime = c.lock = 0;
    c.doubled = c.dashed = c.floating = false;
    return OPEN;
  }
  const beside = walls(world, body, c.x, c.y);
  if (!beside.left && !beside.right) {
    c.wallTime = Math.max(0, c.wallTime - TICK);
    return beside;
  }
  const both = beside.left && beside.right;
  const side: Side = both ? (move !== 0 ? (move > 0 ? 1 : -1) : c.facing) : beside.right ? 1 : -1;
  // A facing wall gives back the second jump, and leaves it free to jump off either.
  if (both || c.lastWall === -side) {
    c.doubled = false;
    c.kickSide = 0;
    c.lock = 0;
  }
  c.lastWall = c.wallSide = side;
  c.wallTime = WALL_COYOTE;
  if (c.dash === 0) c.dashed = false;
  return beside;
}

/** Speeds up or slows down along the ground. `idle` is whether it only goes where it is pushed. */
function walk(c: Character, target: number, p: Moves, idle = false): void {
  const [tx, ty] = [-c.ny, c.nx];
  const v = c.vx * tx + c.vy * ty;
  // Downhill is faster, and uphill slower.
  const goal = target * (1 + GRADE * ty * Math.sign(target));
  const same = goal !== 0 && Math.sign(goal) === Math.sign(v);
  const by = goal === 0 || (idle && same && Math.abs(v) > Math.abs(goal)) ? p.friction : same && Math.abs(v) > Math.abs(goal) ? MOMENTUM_LOSS : p.acceleration * (goal * v < 0 ? TURN : 1);
  const next = toward(v, goal, by * TICK);
  c.vx = next * tx;
  c.vy = next * ty;
}

function moveOnGround(c: Character, input: Controls, world: PlayWorld, body: Body, p: Moves, gravity: number, dt: number): void {
  const [x0, y0] = [c.x, c.y];
  let bump: { nx: number; ny: number } | null = null;
  const along = c.vx * -c.ny + c.vy * c.nx;
  c.x += c.vx * dt;
  c.y += c.vy * dt;
  const far = Math.abs(along) * dt;

  let stopped = false;
  for (let i = 0; i < 10; i++) {
    const hit = deepest(world, body, c.x, c.y, SLACK);
    if (!hit) break;
    if (charges(c, hit)) {
      smash(world, hit.piece);
      continue;
    }
    if (hit.piece?.kind === 'bumper' && c.vx * hit.nx + c.vy * hit.ny < -1e-6) bump = { nx: hit.nx, ny: hit.ny };
    // Ground lifts the feet straight up, so standing on a slope never creeps. Anything else is a wall.
    if (canStand(hit.ny)) c.y -= hit.depth / -hit.ny;
    else {
      const across = hit.depth / Math.abs(hit.nx);
      if (across <= far * 2 + 0.01) c.x += Math.sign(hit.nx) * across;
      else [c.x, c.y] = [c.x + hit.nx * hit.depth, c.y + hit.ny * hit.depth];
      if (hit.nx * along < 0) stopped = true;
    }
  }
  if (!clear(world, body, c)) {
    [c.x, c.y] = [x0, y0];
    stopped = true;
  }
  if (bump) return bounce(c, bump.nx, bump.ny, p);

  const ground = footing(world, body, c.x, c.y - SKIN, far * 2.5 + SKIN * 4, !input.down);
  if (!ground || !canStand(ground.ny)) {
    if (stopped) c.vx = c.vy = 0;
    if (wedged(world, body, c.x, c.y + SKIN)) [c.nx, c.ny, c.vy] = [0, -1, 0];
    else c.grounded = false;
    return;
  }
  const fall = ground.drop - SKIN;
  if (fall > SKIN && !stopped && leaps(c, world, body, p, gravity, input)) {
    c.grounded = false;
    return;
  }
  c.y += fall;
  if (!clear(world, body, c)) c.y -= fall;
  if (ground.piece?.kind === 'bumper') return bounce(c, ground.nx, ground.ny, p);
  tread(world, ground.piece, p.weight);
  [c.nx, c.ny] = [ground.nx, ground.ny];
  const v = stopped ? 0 : along;
  c.vx = v * -c.ny;
  c.vy = v * c.nx;
  mount(c, ground.piece);
  c.stride += Math.abs(c.x - x0);
}

/** Whether a runner flies off where the ground drops away, instead of following it down. Walking always follows. */
function leaps(c: Character, world: PlayWorld, body: Body, p: Moves, gravity: number, input: Controls): boolean {
  if (Math.hypot(c.vx, c.vy) < p.walkSpeed * 1.25) return false;
  const x = c.x + c.vx * FLIGHT_TIME;
  const y = c.y + c.vy * FLIGHT_TIME + (gravity * FLIGHT_TIME * FLIGHT_TIME) / 2;
  const gap = c.vy < 0 ? RAMP_GAP : FLIGHT_GAP;
  if (deepest(world, body, x, y, SLACK)) return false;
  const below = footing(world, body, x, y, gap, !input.down);
  return below === null;
}

function moveInAir(c: Character, input: Controls, world: PlayWorld, body: Body, p: Moves, pull: number, top: number, dt: number): void {
  const [x0, y0] = [c.x, c.y];
  c.x += c.vx * dt;
  c.y += c.vy * dt + (pull * dt * dt) / 2;
  c.vy += pull * dt;
  const speed = Math.hypot(c.vx, c.vy);
  if (speed > top) [c.vx, c.vy] = [(c.vx / speed) * top, (c.vy / speed) * top];
  c.peak = Math.min(c.peak, c.y);

  // Thin platforms catch the feet on their way down.
  if (c.y > y0 && !input.down) {
    const ledge = catching(world, body, c.x, y0, c.y);
    if (ledge) {
      const y = c.y;
      c.y = ledge.y;
      if (clear(world, body, c)) {
        if (!breaks(c, ledge.piece, 0, -1, p)) return land(c, 0, -1, p, world, ledge.piece);
        fallThrough(c, world, ledge.piece);
      }
      c.y = y;
    }
  }

  for (let i = 0; i < 10; i++) {
    const hit = deepest(world, body, c.x, c.y, SLACK);
    if (!hit) break;
    if (charges(c, hit)) {
      smash(world, hit.piece);
      continue;
    }
    const into = c.vx * hit.nx + c.vy * hit.ny;
    if (into < 0 && canStand(hit.ny) && breaks(c, hit.piece, hit.nx, hit.ny, p)) {
      fallThrough(c, world, hit.piece);
      continue;
    }
    c.x += hit.nx * hit.depth;
    c.y += hit.ny * hit.depth;
    if (into < 0) {
      if (hit.piece?.kind === 'bumper') bounce(c, hit.nx, hit.ny, p);
      else if (canStand(hit.ny)) {
        if (!clear(world, body, c)) continue;
        return land(c, hit.nx, hit.ny, p, world, hit.piece);
      } else stop(c, hit, into);
    }
  }
  if (!clear(world, body, c)) {
    [c.x, c.y] = [x0, y0];
    c.vx = c.vy = 0;
  }
  // Held from both sides it cannot fall any further, and may jump out.
  if (c.vy >= 0 && c.y - y0 < SKIN && wedged(world, body, c.x, c.y + SKIN)) land(c, 0, -1, p, world, null);
}

/** Takes away the speed going into a surface, and keeps the speed along it. */
function stop(c: Character, hit: Contact, into: number): void {
  c.vx -= into * hit.nx;
  c.vy -= into * hit.ny;
  c.thrown = 0;
}

/** How hard a landing is, as the height of a straight fall. It is softer on ground that runs along with it: a runner glides on to a slope. */
function impact(c: Character, nx: number, ny: number): number {
  const into = c.vy > 1e-6 ? Math.min(1, Math.abs(c.vx * nx + c.vy * ny) / c.vy) : 1;
  return (c.y - c.peak) * into * into;
}

/** Whether landing on a piece breaks it. */
const breaks = (c: Character, piece: Touched | null, nx: number, ny: number, p: Moves): piece is Piece => piece?.kind === 'breakable' && impact(c, nx, ny) >= p.breakHeight - BREAK_SLACK;

/** Falls on through ground it breaks. That takes the force out of the fall, so it does no harm and the next one starts here. */
function fallThrough(c: Character, world: PlayWorld, piece: Piece): void {
  smash(world, piece);
  c.vy *= BREAK_KEEP;
  c.peak = c.y;
}

/** Whether it dashes into something it can break. */
export function charges(c: Character, hit: Contact): hit is Contact & { piece: Piece } {
  if (hit.piece?.kind !== 'breakable') return false;
  if (c.dash > 0) return !canStand(hit.ny) && hit.nx * c.dashDir < -CHARGE;
  return c.burst > 0 && hit.nx * c.burstX + hit.ny * c.burstY < -CHARGE;
}

/** Whether there is a breakable wall right in front of it. */
function breaksAhead(c: Character, world: PlayWorld, body: Body): boolean {
  return deepest(world, body, c.x + c.facing * AHEAD, c.y, SLACK)?.piece?.kind === 'breakable';
}

/** How fast a bumper throws it. */
const bumpSpeed = (p: Moves) => Math.sqrt((2 * jumpNumbers(p).gravity * BUMP) / p.weight);

/** Thrown off a bumper, straight away from its surface. The speed along it is kept, and it gives back what landing does. */
export function bounce(c: Character, nx: number, ny: number, p: Moves): void {
  const more = bumpSpeed(p) - (c.vx * nx + c.vy * ny);
  leave(c, c.vy + more * ny);
  c.vx += more * nx;
  freshen(c);
  c.lock = Math.abs(nx) > 0.5 ? KICK_LOCK : 0;
}

function land(c: Character, nx: number, ny: number, p: Moves, world: PlayWorld, piece: Touched | null): void {
  c.health = Math.max(0, c.health - harmOf(impact(c, nx, ny), p.fall));
  tread(world, piece, p.weight);
  const [tx, ty] = [-ny, nx];
  const v = c.vx * tx + c.vy * ty * LANDING;
  [c.nx, c.ny] = [nx, ny];
  c.vx = v * tx;
  c.vy = v * ty;
  c.grounded = true;
  c.rising = false;
  c.thrown = 0;
  mount(c, piece);
}

/** Whether the body is where it may be. A little depth is allowed, as pushing out of one surface can press into another. */
function clear(world: PlayWorld, body: Body, c: Character): boolean {
  return deepest(world, body, c.x, c.y, SKIN) === null;
}

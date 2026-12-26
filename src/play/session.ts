import type { Rect, Vec } from '../model/types';
import { bodyOf, type Body } from './body';
import { characterAt, LAST_BREATH, NO_CONTROLS, stepCharacter, TICK, type Character, type Controls } from './character';
import { aim, type CameraZone } from './playCamera';
import { exitAt, type Exit } from './exits';
import type { Hazards } from './hazards';
import { chaserAt, type Hunters } from './hunters';
import { hasNow, type Items, type PlayItem, type Touch } from './items';
import { keepWorld, resetWorld, stepWorld, type Piece } from './pieces';
import type { PlayWorld } from './playWorld';
import type { Kit, Moves } from './profile';
import { leverAt, type Signals, type Trigger } from './signals';
import { nearestFit, standingFit } from './spawn';
import { Trail, type Attempt } from './trail';
import { shownAt, type Shown } from './travel';

/**
 * One go at playing a level. It holds everything that changes while playing
 * and never touches the document. Time moves in ticks of a fixed length, and
 * what the player does is applied at the tick it happened in, so a run does
 * not depend on how often the screen is drawn. Measured in tiles; times
 * given to it are in milliseconds.
 */

const TICK_MS = TICK * 1000;
/** After a hitch longer than this the level carries on from where it was, instead of catching up. */
const LONGEST_FRAME = 100;
/** How quickly the camera catches up (a share of the distance, each second). */
const CAMERA_EASE = 9;

export interface PlaySetup {
  world: PlayWorld;
  /** What the player brings, and how the character moves with it; `setKit` changes it later. */
  kit: Kit;
  /** The doors in the walls. */
  exits: readonly Exit[];
  /** The character's height. */
  height: number;
  /** One camera view. */
  screen: { width: number; height: number };
  zones: readonly CameraZone[];
  /** Where the feet start. */
  start: Vec;
}

/** What is drawn at one moment. */
export interface PlayFrame {
  /** The character's feet. */
  x: number;
  y: number;
  character: Character;
  /** What the camera shows. */
  view: Rect;
  /** Ground that is shaking or gone. */
  changed: ReadonlySet<Piece>;
  /** Where a moving thing is, by its id. */
  moved: (id: string) => Shown | null;
  signals: Signals;
  /** The lever it could pull now. */
  lever: Trigger | null;
  items: Items;
  hazards: Hazards;
  hunters: Hunters;
  /** How far it is from the last tick to the next, from 0 to 1. */
  share: number;
  /** How long this go has lasted, in seconds. */
  time: number;
  /** The ways it went in the last few attempts, the oldest first. */
  attempts: readonly Attempt[];
  /** The save point it goes back to. */
  savedAt: string | null;
  /** The item last touched to some effect, for a moment afterwards. */
  touched: Touch | null;
  /** The door it has reached, and the lock it is at but has no key for. */
  exit: Exit | null;
  lock: PlayItem | null;
  /** Where the character last died, and how long ago (seconds), for a moment afterwards. */
  death: (Vec & { age: number }) | null;
  /** The character's health while falls can hurt, and what it was before the last hit, for a moment afterwards. */
  health: { now: number; before: number; age: number } | null;
  /** The stamina bar, unless nothing uses it. */
  stamina: { now: number; tired: boolean; under: boolean; drowning: number } | null;
}

const DEATH_SHOWN = 0.45;
/** How long it is said what was found. */
const TOUCH_SHOWN = 2.5;
/** How long the bar shows what a hit took. */
export const HURT_SHOWN = 0.7;

export class PlaySession {
  readonly body: Body;
  character: Character;
  spawn: Vec;
  /** How many ticks have passed. */
  ticks = 0;
  deaths = 0;
  readonly trail = new Trail();
  private was: { x: number; y: number };
  private camera: Vec;
  private cameraWas: Vec;
  private controls: Controls = NO_CONTROLS;
  private queue: { at: number; controls: Controls }[] = [];
  /** The time the level has been played up to; null until it starts, and after a pause. */
  private clock: number | null = null;
  private ahead = 0;
  private kit: Kit;
  private moves: Moves;
  private readonly levers: boolean;
  /** The save point reached last, and how to put the level back as it was then. */
  private saved: { id: string; restore: () => void } | null = null;
  private touched: { touch: Touch; tick: number } | null = null;
  private hurt: { before: number; tick: number } | null = null;
  private death: { x: number; y: number; tick: number } | null = null;

  constructor(readonly setup: PlaySetup) {
    this.body = bodyOf(setup.height);
    this.kit = setup.kit;
    setup.world.items.brings = setup.kit.brings;
    this.moves = setup.kit.moves(this.has);
    this.levers = setup.world.signals.triggers.some((t) => t.kind === 'lever');
    this.spawn = { ...setup.start };
    this.character = characterAt(this.spawn.x, this.spawn.y);
    this.was = { ...this.spawn };
    this.camera = this.target();
    this.cameraWas = this.camera;
  }

  /** Whether the player has a key or ability now. */
  readonly has = (id: string): boolean => hasNow(this.setup.world.items, id);

  /** The character's profile, or what the player has, changed in the middle of a run. */
  setKit(kit: Kit): void {
    this.kit = kit;
    this.setup.world.items.brings = kit.brings;
    this.retune();
  }

  private retune(): void {
    const moves = this.kit.moves(this.has);
    // Without fall damage there is no health to lose, so it is whole again when that is switched back on.
    if (!moves.fall) {
      this.character.health = 1;
      this.hurt = null;
    }
    if (!moves.stamina) [this.character.stamina, this.character.tired, this.character.drowning] = [1, false, 0];
    this.moves = moves;
  }

  /** What the character can do now. */
  get can(): Moves {
    return this.moves;
  }

  /** What the bar over the level mentions only when there is a use for it. */
  get uses(): Record<'dash' | 'climb' | 'swim' | 'use', boolean> {
    return { dash: this.moves.canDash || (this.moves.canSwimDash && this.setup.world.wet), climb: this.moves.canClimb && this.setup.world.climbs, swim: this.moves.canSwim && this.setup.world.wet, use: this.levers };
  }

  /** The player's controls changed. */
  control(at: number, controls: Controls): void {
    this.queue.push({ at, controls });
  }

  /** Plays on to a time. */
  advance(now: number): void {
    this.clock = Math.max(this.clock ?? now, now - LONGEST_FRAME);
    while (this.clock + TICK_MS <= now) {
      this.clock += TICK_MS;
      this.takeControls(this.clock);
      this.tick();
    }
    this.ahead = (now - this.clock) / TICK_MS;
  }

  /** Stops the clock and lets go of everything. The next `advance` carries on. */
  pause(): void {
    this.clock = null;
    this.queue = [];
    this.controls = NO_CONTROLS;
  }

  private takeControls(now: number): void {
    while (this.queue.length > 0 && this.queue[0]!.at <= now) {
      const next = this.queue.shift()!.controls;
      const { controls } = this;
      const tapped = next.jump !== controls.jump || next.dash !== controls.dash || next.up !== controls.up || next.use !== controls.use;
      this.controls = next;
      // A tap shorter than a tick must still be seen: letting go waits for the next one.
      if (tapped) return;
    }
  }

  private tick(): void {
    const { world } = this.setup;
    const c = this.character;
    this.was = { x: c.x, y: c.y };
    this.cameraWas = this.camera;
    this.ticks++;
    const { health } = c;
    const touched = stepWorld(world, TICK, c, this.body);
    for (const touch of touched) this.touched = { touch, tick: this.ticks };
    if (touched.some((t) => t.fresh)) this.retune();
    const outcome = stepCharacter(c, this.controls, world, this.body, this.moves);
    if (c.health < health) this.hurt = { before: health, tick: this.ticks };
    if (outcome === 'dead') {
      this.deaths++;
      this.death = { x: c.x, y: c.y, tick: this.ticks };
      this.trail.end({ x: c.x, y: c.y - this.body.height / 2 });
      this.respawn();
      return;
    }
    this.trail.mark(c.x, c.y - this.body.height / 2);
    const save = touched.find((t) => t.item.role === 'save');
    if (save) this.save(save.item);
    const to = this.target();
    const share = 1 - Math.exp(-CAMERA_EASE * TICK);
    this.camera = { x: this.camera.x + (to.x - this.camera.x) * share, y: this.camera.y + (to.y - this.camera.y) * share };
  }

  /** From now on it comes back here, with the level as it is now. */
  private save(at: PlayItem): void {
    const { world } = this.setup;
    this.spawn = standingFit(world, this.body, { x: (at.x0 + at.x1) / 2, y: at.y1 }) ?? { x: this.character.x, y: this.character.y };
    this.saved = { id: at.id, restore: keepWorld(world) };
  }

  /** Back to the last save point with the level as it was there, or else to where this go started with everything as it was. */
  respawn(): void {
    this.trail.end(null);
    if (this.saved) this.saved.restore();
    else resetWorld(this.setup.world);
    this.touched = null;
    this.retune();
    const { facing, jumpHeld, upHeld, dashHeld, useHeld } = this.character;
    // A button still held does not make it jump or dash as it appears.
    this.character = { ...characterAt(this.spawn.x, this.spawn.y, facing), jumpHeld, upHeld, dashHeld, useHeld };
    this.was = { ...this.spawn };
    this.hurt = null;
    this.camera = this.target();
    this.cameraWas = this.camera;
  }

  /** Starts afresh from a spot: puts the character as near to it as it fits, and makes that where it respawns. Returns false if there is no room anywhere. */
  place(at: Vec): boolean {
    // The level is put back first, so it is not put inside ground that was broken.
    resetWorld(this.setup.world);
    const spot = nearestFit(this.setup.world, this.body, at);
    if (!spot) return false;
    this.spawn = spot;
    this.saved = null;
    this.death = null;
    this.respawn();
    return true;
  }

  private target(): Vec {
    const { zones, world, screen } = this.setup;
    const { x, y } = this.character;
    return aim(x, y - this.body.height / 2, zones, world.bounds, screen);
  }

  /** What to draw now: part of the way from the last tick to this one, so movement is smooth on any screen. */
  frame(): PlayFrame {
    const { width, height } = this.setup.screen;
    const c = this.character;
    const share = Math.min(1, this.ahead);
    const mix = (a: number, b: number) => a + (b - a) * share;
    const hurtAge = this.hurt ? (this.ticks - this.hurt.tick) * TICK : Infinity;
    const age = this.death ? (this.ticks - this.death.tick) * TICK : Infinity;
    return {
      x: mix(this.was.x, c.x),
      y: mix(this.was.y, c.y),
      character: c,
      changed: this.setup.world.changed,
      moved: (id) => shownAt(this.setup.world.travel, id, share) ?? chaserAt(this.setup.world.hunters, id, share),
      signals: this.setup.world.signals,
      lever: leverAt(this.setup.world.signals, c, this.body),
      items: this.setup.world.items,
      hazards: this.setup.world.hazards,
      hunters: this.setup.world.hunters,
      share,
      time: this.ticks * TICK + this.ahead * TICK,
      attempts: this.trail.attempts,
      savedAt: this.saved?.id ?? null,
      touched: this.touched && (this.ticks - this.touched.tick) * TICK < TOUCH_SHOWN ? this.touched.touch : null,
      exit: exitAt(this.setup.exits, c, this.body),
      lock: this.setup.world.items.list.find((i) => i.role === 'lock' && i.near && !i.on) ?? null,
      view: { x: mix(this.cameraWas.x, this.camera.x) - width / 2, y: mix(this.cameraWas.y, this.camera.y) - height / 2, width, height },
      death: this.death && age < DEATH_SHOWN ? { x: this.death.x, y: this.death.y, age } : null,
      stamina: this.moves.stamina && (this.moves.canRun || this.uses.climb || this.setup.world.wet) ? { now: c.stamina, tired: c.tired, under: c.under && !this.moves.canBreathe, drowning: c.drowning / LAST_BREATH } : null,
      health: this.moves.fall ? { now: c.health, before: hurtAge < HURT_SHOWN ? this.hurt!.before : c.health, age: hurtAge } : null,
    };
  }
}

import type { Rect, Vec } from '../model/types';
import { bodyOf, type Body } from './body';
import { characterAt, LAST_BREATH, NO_CONTROLS, stepCharacter, TICK, type Character, type Controls } from './character';
import { aim, type CameraZone } from './playCamera';
import { resetWorld, stepWorld, type Piece } from './pieces';
import type { PlayWorld } from './playWorld';
import type { Moves } from './profile';
import { leverAt, type Signals, type Trigger } from './signals';
import { nearestFit } from './spawn';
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
  /** How the character moves at the start; `setMoves` changes it later. */
  moves: Moves;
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
  /** Where the character last died, and how long ago (seconds), for a moment afterwards. */
  death: (Vec & { age: number }) | null;
  /** The character's health while falls can hurt, and what it was before the last hit, for a moment afterwards. */
  health: { now: number; before: number; age: number } | null;
  /** The stamina bar, unless nothing uses it. */
  stamina: { now: number; tired: boolean; under: boolean; drowning: number } | null;
}

const DEATH_SHOWN = 0.45;
/** How long the bar shows what a hit took. */
export const HURT_SHOWN = 0.7;

export class PlaySession {
  readonly body: Body;
  character: Character;
  spawn: Vec;
  /** How many ticks have passed. */
  ticks = 0;
  deaths = 0;
  private was: { x: number; y: number };
  private camera: Vec;
  private cameraWas: Vec;
  private controls: Controls = NO_CONTROLS;
  private queue: { at: number; controls: Controls }[] = [];
  /** The time the level has been played up to; null until it starts, and after a pause. */
  private clock: number | null = null;
  private ahead = 0;
  private moves: Moves;
  private hurt: { before: number; tick: number } | null = null;
  private death: { x: number; y: number; tick: number } | null = null;

  constructor(readonly setup: PlaySetup) {
    this.body = bodyOf(setup.height);
    this.moves = setup.moves;
    this.spawn = { ...setup.start };
    this.character = characterAt(this.spawn.x, this.spawn.y);
    this.was = { ...this.spawn };
    this.camera = this.target();
    this.cameraWas = this.camera;
  }

  /** The character's profile or abilities changed, in the middle of a run. */
  setMoves(moves: Moves): void {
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
    return { dash: this.moves.canDash || (this.moves.canSwimDash && this.setup.world.wet), climb: this.moves.canClimb && this.setup.world.climbs, swim: this.moves.canSwim && this.setup.world.wet, use: this.setup.world.signals.triggers.some((t) => t.kind === 'lever') };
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
    stepWorld(world, TICK, c, this.body);
    const outcome = stepCharacter(c, this.controls, world, this.body, this.moves);
    if (c.health < health) this.hurt = { before: health, tick: this.ticks };
    if (outcome === 'dead') {
      this.deaths++;
      this.death = { x: c.x, y: c.y, tick: this.ticks };
      this.respawn();
      return;
    }
    const to = this.target();
    const share = 1 - Math.exp(-CAMERA_EASE * TICK);
    this.camera = { x: this.camera.x + (to.x - this.camera.x) * share, y: this.camera.y + (to.y - this.camera.y) * share };
  }

  /** Back to where this go started, at once, with the level as it was. */
  respawn(): void {
    resetWorld(this.setup.world);
    const { facing, jumpHeld, upHeld, dashHeld, useHeld } = this.character;
    // A button still held does not make it jump or dash as it appears.
    this.character = { ...characterAt(this.spawn.x, this.spawn.y, facing), jumpHeld, upHeld, dashHeld, useHeld };
    this.was = { ...this.spawn };
    this.hurt = null;
    this.camera = this.target();
    this.cameraWas = this.camera;
  }

  /** Puts the character as near to a spot as it fits, and makes that where it respawns. Returns false if there is no room anywhere. */
  place(at: Vec): boolean {
    // The level is put back first, so it is not put inside ground that was broken.
    resetWorld(this.setup.world);
    const spot = nearestFit(this.setup.world, this.body, at);
    if (!spot) return false;
    this.spawn = spot;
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
      moved: (id) => shownAt(this.setup.world.travel, id, share),
      signals: this.setup.world.signals,
      lever: leverAt(this.setup.world.signals, c, this.body),
      view: { x: mix(this.cameraWas.x, this.camera.x) - width / 2, y: mix(this.cameraWas.y, this.camera.y) - height / 2, width, height },
      death: this.death && age < DEATH_SHOWN ? { x: this.death.x, y: this.death.y, age } : null,
      stamina: this.moves.stamina && (this.moves.canRun || this.uses.climb || this.setup.world.wet) ? { now: c.stamina, tired: c.tired, under: c.under && !this.moves.canBreathe, drowning: c.drowning / LAST_BREATH } : null,
      health: this.moves.fall ? { now: c.health, before: hurtAge < HURT_SHOWN ? this.hurt!.before : c.health, age: hurtAge } : null,
    };
  }
}

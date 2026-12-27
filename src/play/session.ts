import type { Rect, Vec } from '../model/types';
import { bodyOf, type Body } from './body';
import { characterAt, LAST_BREATH, NO_CONTROLS, stepCharacter, TICK, type Character, type Controls } from './character';
import { aim, type CameraZone } from './playCamera';
import { exitAt, isFlat, outward, type Exit } from './exits';
import type { Hazards } from './hazards';
import { chaserAt, type Hunters } from './hunters';
import { hasNow, type Items, type PlayItem, type Touch } from './items';
import { keepWorld, resetWorld, stepWorld, type Piece } from './pieces';
import type { PlayWorld } from './playWorld';
import type { Kit, Moves } from './profile';
import { carriedTo, Rooms, type Arrival, type DoorNow, type PlayRoom, type RoomSource } from './rooms';
import { leverAt, type Signals, type Trigger } from './signals';
import { nearestFit, standingFit } from './spawn';
import { Trails, type Attempt, type Trail } from './trail';
import { shownAt, type Shown } from './travel';

/**
 * One go at playing, in a level and those its doors lead to. It holds everything that changes while playing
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
  /** The room it starts in, and where its level is on the map. */
  room?: string;
  origin?: Vec;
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
  /** The rooms behind the doors. Without them every door stays shut. */
  rooms?: RoomSource;
}

/** What is drawn at one moment. */
export interface PlayFrame {
  /** The room it is in, and how dark it is on the way to another one, from 0 to 1. */
  room: string;
  fade: number;
  doors: ReadonlyMap<string, DoorNow>;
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
  /** The ways it went in this room, the last few times, the oldest first. */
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

/** Ticks it takes to go through a door. Everything holds still meanwhile, and in the middle it is dark and the rooms change. */
export const CROSSING = 40;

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
  /** The ways it went, in every room. */
  readonly trails: Trails;
  readonly rooms: Rooms;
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
  /** The save point reached last, or the door last come in by, and how to put the level back as it was then. */
  private saved: { id: string | null; restore: () => void; held: string | null } | null = null;
  /** On the way to another room, with the ticks left. */
  private crossing: { to: Arrival; left: number } | null = null;
  private touched: { touch: Touch; tick: number } | null = null;
  private hurt: { before: number; tick: number } | null = null;
  private death: { x: number; y: number; tick: number } | null = null;

  constructor(readonly setup: PlaySetup) {
    this.body = bodyOf(setup.height);
    this.kit = setup.kit;
    setup.world.items.brings = setup.kit.brings;
    this.rooms = new Rooms({ id: setup.room ?? '', world: setup.world, exits: setup.exits, zones: setup.zones, origin: setup.origin ?? { x: 0, y: 0 } }, setup.rooms ?? null, this.body);
    this.trails = new Trails(this.room.id);
    this.moves = setup.kit.moves(this.has);
    this.spawn = { ...setup.start };
    this.character = characterAt(this.spawn.x, this.spawn.y);
    this.was = { ...this.spawn };
    this.camera = this.target();
    this.cameraWas = this.camera;
  }

  /** The room it is in. */
  get room(): PlayRoom {
    return this.rooms.now;
  }

  /** The way it goes in this room. */
  get trail(): Trail {
    return this.trails.now;
  }

  private get world(): PlayWorld {
    return this.rooms.now.world;
  }

  /** Whether the player has a key or ability now. */
  readonly has = (id: string): boolean => hasNow(this.world.items, id);

  /** The character's profile, or what the player has, changed in the middle of a run. */
  setKit(kit: Kit): void {
    this.kit = kit;
    this.world.items.brings = kit.brings;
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
    const { moves, world } = this;
    return { dash: moves.canDash || (moves.canSwimDash && world.wet), climb: moves.canClimb && world.climbs, swim: moves.canSwim && world.wet, use: world.signals.triggers.some((t) => t.kind === 'lever') };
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
    const { world } = this;
    const c = this.character;
    this.was = { x: c.x, y: c.y };
    this.cameraWas = this.camera;
    this.ticks++;
    if (this.crossing) return this.cross(this.crossing);
    const { health } = c;
    const touched = stepWorld(world, TICK, c, this.body);
    for (const touch of touched) this.touched = { touch, tick: this.ticks };
    if (touched.some((t) => t.fresh)) this.retune();
    this.rooms.update(c, this.controls.down);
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
    const exit = this.rooms.through(c);
    if (exit) this.leave(exit);
    const to = this.target();
    const share = 1 - Math.exp(-CAMERA_EASE * TICK);
    this.camera = { x: this.camera.x + (to.x - this.camera.x) * share, y: this.camera.y + (to.y - this.camera.y) * share };
  }

  /** Starts on the way through a door, or stops at it if there is no space behind it. */
  private leave(exit: Exit): void {
    const c = this.character;
    const to = this.rooms.behind(exit, c);
    if (to) {
      this.trail.add(c.x, c.y - this.body.height / 2);
      this.crossing = { to, left: CROSSING };
      return;
    }
    const { radius, height } = this.body;
    if (isFlat(exit.side)) [c.y, c.vy] = [exit.side === 's' ? exit.line : exit.line + height, 0];
    else [c.x, c.vx] = [exit.line - outward(exit.side) * radius, 0];
  }

  /** One tick of going through a door. */
  private cross(now: { to: Arrival; left: number }): void {
    now.left--;
    if (now.left === CROSSING / 2) this.enter(now.to);
    if (now.left <= 0) this.crossing = null;
  }

  /** It is in the other room now, and comes back to this door when it dies. */
  private enter(to: Arrival): void {
    const { x, y } = this.character;
    const [from, into] = [this.room.origin, to.room.origin];
    this.trails.enter(to.room.id, { x: x + from.x - into.x, y: y - this.body.height / 2 + from.y - into.y });
    this.rooms.enter(to);
    this.character = carriedTo(this.character, to.at);
    this.was = { ...to.at };
    this.spawn = { ...to.at };
    this.saved = { id: null, restore: keepWorld(this.world), held: this.rooms.held };
    this.death = null;
    this.retune();
    this.camera = this.target();
    this.cameraWas = this.camera;
  }

  /** From now on it comes back here, with the level as it is now. */
  private save(at: PlayItem): void {
    const { world } = this;
    this.spawn = standingFit(world, this.body, { x: (at.x0 + at.x1) / 2, y: at.y1 }) ?? { x: this.character.x, y: this.character.y };
    this.saved = { id: at.id, restore: keepWorld(world), held: null };
  }

  /** Back to the door it came in by, or a save point since, with this level as it was then. Before either, to where this go started with everything as it was. */
  respawn(): void {
    this.trail.end(null);
    this.crossing = null;
    if (this.saved) this.saved.restore();
    else resetWorld(this.world);
    this.rooms.back(this.saved?.held ?? null);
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

  /** Starts afresh from a spot in this room, with every room as it was at first: puts the character as near to it as it fits, and makes that where it respawns. Returns false if there is no room anywhere. */
  place(at: Vec): boolean {
    // The level is put back first, so it is not put inside ground that was broken.
    this.crossing = null;
    this.rooms.restart();
    const spot = nearestFit(this.world, this.body, at);
    if (!spot) return false;
    this.spawn = spot;
    this.saved = null;
    this.death = null;
    this.respawn();
    return true;
  }

  private target(): Vec {
    const { zones, world } = this.room;
    const { x, y } = this.character;
    return aim(x, y - this.body.height / 2, zones, world.bounds, this.setup.screen);
  }

  /** What to draw now: part of the way from the last tick to this one, so movement is smooth on any screen. */
  frame(): PlayFrame {
    const { width, height } = this.setup.screen;
    const { world } = this;
    const c = this.character;
    const share = Math.min(1, this.ahead);
    const mix = (a: number, b: number) => a + (b - a) * share;
    const hurtAge = this.hurt ? (this.ticks - this.hurt.tick) * TICK : Infinity;
    const age = this.death ? (this.ticks - this.death.tick) * TICK : Infinity;
    return {
      room: this.room.id,
      fade: this.crossing ? 1 - Math.abs(this.crossing.left - CROSSING / 2) / (CROSSING / 2) : 0,
      doors: this.rooms.doors,
      x: mix(this.was.x, c.x),
      y: mix(this.was.y, c.y),
      character: c,
      changed: world.changed,
      moved: (id) => shownAt(world.travel, id, share) ?? chaserAt(world.hunters, id, share),
      signals: world.signals,
      lever: leverAt(world.signals, c, this.body),
      items: world.items,
      hazards: world.hazards,
      hunters: world.hunters,
      share,
      time: this.ticks * TICK + this.ahead * TICK,
      attempts: this.trail.attempts,
      savedAt: this.saved?.id ?? null,
      touched: this.touched && (this.ticks - this.touched.tick) * TICK < TOUCH_SHOWN ? this.touched.touch : null,
      exit: exitAt(this.room.exits, c, this.body),
      lock: world.items.list.find((i) => i.role === 'lock' && i.near && !i.on) ?? null,
      view: { x: mix(this.cameraWas.x, this.camera.x) - width / 2, y: mix(this.cameraWas.y, this.camera.y) - height / 2, width, height },
      death: this.death && age < DEATH_SHOWN ? { x: this.death.x, y: this.death.y, age } : null,
      stamina: this.moves.stamina && (this.moves.canRun || this.uses.climb || world.wet) ? { now: c.stamina, tired: c.tired, under: c.under && !this.moves.canBreathe, drowning: c.drowning / LAST_BREATH } : null,
      health: this.moves.fall ? { now: c.health, before: hurtAge < HURT_SHOWN ? this.hurt!.before : c.health, age: hurtAge } : null,
    };
  }
}

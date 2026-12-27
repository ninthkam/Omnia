import type { Vec } from '../model/types';
import { fits, type Body } from './body';
import { dismount, type Character } from './character';
import { setOpen } from './doorways';
import { exitAt, isFlat, isThrough, type Exit } from './exits';
import { hasNow } from './items';
import { breakBefore, refreshWorld, resetWorld } from './pieces';
import type { CameraZone } from './playCamera';
import type { PlayWorld } from './playWorld';
import { stateOf } from './signals';

/**
 * The rooms of one go. Each room keeps its own level as the character left
 * it, and what the player has picked up goes along from room to room. This
 * decides which doors let the character through, and where it comes out on
 * the other side. Measured in tiles.
 */

/** A room as it is played. */
export interface PlayRoom {
  readonly id: string;
  readonly world: PlayWorld;
  readonly exits: readonly Exit[];
  readonly zones: readonly CameraZone[];
  /** Where its level is measured from, on the map. */
  readonly origin: Vec;
}

/** Where rooms come from. */
export interface RoomSource {
  /** Works out a room, as it is before anything was done in it. */
  load: (id: string) => PlayRoom | null;
  /** Whether something in a room has to set a door off. */
  waits: (id: string, doorId: string) => boolean;
}

/** How a door is drawn: shut while it waits for a trigger, open once something opened it, or as it is when that is null. */
export type DoorState = 'shut' | 'open' | null;

/** Why a door that would be open does not let the character through. */
export type Hindrance = 'nowhere' | 'held' | 'blocked' | 'small';

export interface DoorNow {
  state: DoorState;
  /** It lets the character through. */
  passes: boolean;
  why: Hindrance | null;
}

/** Another room, and where in it the character comes out. */
export interface Arrival {
  room: PlayRoom;
  exit: Exit;
  at: Vec;
}

/** Steps between the places looked at for coming out of a door. */
const STEP = 0.05;
const SLACK = 1e-3;

export class Rooms {
  /** Every door of the room it is in, by its id. */
  readonly doors = new Map<string, DoorNow>();
  /** The door it came in by, which always lets it back. */
  private entered: string | null = null;
  /** The door in the floor it came up through. It holds until the character steps off it. */
  held: string | null = null;
  /** A door with no space behind it, until the character leaves it. */
  private blocked: string | null = null;
  /** Where the go started. */
  first: PlayRoom;
  private visited: Map<string, PlayRoom>;
  /** The keys that lie in each room, as its level says. */
  private keys = new Map<string, ReadonlySet<string>>();
  private waiting = new Map<string, boolean>();

  constructor(
    public now: PlayRoom,
    private readonly source: RoomSource | null,
    private readonly body: Body,
  ) {
    this.first = now;
    this.visited = new Map([[now.id, now]]);
    this.keys.set(now.id, now.world.items.here);
    this.refresh();
  }

  /** Decides which doors are open. `at` is the character. */
  update(at: Vec, down: boolean): void {
    if (this.held !== null) {
      const exit = this.exit(this.held);
      if (!exit || down || at.x < exit.from || at.x > exit.to) this.held = null;
    }
    if (this.blocked !== null && exitAt(this.now.exits, at, this.body)?.id !== this.blocked) this.blocked = null;
    this.refresh();
  }

  private refresh(): void {
    const { world, exits } = this.now;
    for (const e of exits) this.doors.set(e.id, this.doorNow(e));
    for (const d of world.doorways) setOpen(d, this.doors.get(d.exit.id)!.passes);
  }

  private exit(id: string): Exit | undefined {
    return this.now.exits.find((e) => e.id === id);
  }

  private doorNow(e: Exit): DoorNow {
    const state = this.stateOf(e);
    const unlocked = state === 'open' || (state === null && (e.type === 'open' || e.type === 'secret' || e.type === 'oneWay'));
    const why = !e.leads || !this.source ? 'nowhere' : this.held === e.id ? 'held' : this.blocked === e.id ? 'blocked' : tooSmall(e, this.body) ? 'small' : null;
    return { state, passes: unlocked && !e.inOnly && why === null, why };
  }

  private stateOf(e: Exit): DoorState {
    if (e.type === 'breakable' && this.isBroken(this.now, e.id)) return 'open';
    const wired = this.wireOf(e);
    if (e.id === this.entered && (wired === 'waits' || e.type !== 'open')) return 'open';
    if (wired !== null) return wired === 'on' ? 'open' : 'shut';
    return (e.type === 'locked' || e.type === 'gate') && e.needs && hasNow(this.now.world.items, e.needs) ? 'open' : null;
  }

  /** What wires say about a door, in this room and in the one behind it: either is enough to open it. */
  private wireOf(e: Exit): 'on' | 'waits' | null {
    const here = stateOf(this.now.world.signals, e.id);
    if (here === 'on' || !e.leads || !this.source) return here;
    const other = this.visited.get(e.leads);
    return (other ? stateOf(other.world.signals, e.id) : this.waitsThere(e.leads, e.id) ? 'waits' : null) ?? here;
  }

  private waitsThere(room: string, door: string): boolean {
    let waits = this.waiting.get(door);
    if (waits === undefined) this.waiting.set(door, (waits = this.source!.waits(room, door)));
    return waits;
  }

  private isBroken(room: PlayRoom, id: string): boolean {
    const gate = room.world.doorways.find((d) => d.exit.id === id)?.gate;
    return gate?.kind === 'breakable' && room.world.changed.has(gate);
  }

  /** The door the character has just gone through, if any. */
  through(at: Vec): Exit | null {
    return this.now.world.doorways.find((d) => d.gate.gone && isThrough(d.exit, at, this.body))?.exit ?? null;
  }

  /** The room behind a door, ready to go into. If there is no space for the character there, the door stays shut. */
  behind(exit: Exit, c: Character): Arrival | null {
    const room = this.ready(exit.leads!);
    const other = room?.exits.find((e) => e.id === exit.id);
    if (room && other) {
      const { origin: a } = this.now;
      const at = comeOut(room.world, other, this.body, { x: c.x + a.x - room.origin.x, y: c.y + a.y - room.origin.y });
      if (at) return { room, exit: other, at };
    }
    this.blocked = exit.id;
    this.refresh();
    return null;
  }

  private ready(id: string): PlayRoom | null {
    const { items } = this.now.world;
    let room = this.visited.get(id) ?? null;
    if (room) refreshWorld(room.world);
    else {
      room = this.source!.load(id);
      if (!room) return null;
      this.visited.set(id, room);
      this.keys.set(id, room.world.items.here);
      // What the player has goes along. Which keys must be found was settled where the go started.
      [room.world.items.got, room.world.items.here] = [items.got, items.here];
    }
    room.world.items.brings = items.brings;
    // A door that was broken from the other side is broken here too.
    for (const d of room.world.doorways) {
      const other = this.visited.get(d.exit.leads!);
      if (d.gate.kind === 'breakable' && other && this.isBroken(other, d.exit.id)) breakBefore(room.world, d.gate);
    }
    return room;
  }

  enter({ room, exit }: Arrival): void {
    this.now = room;
    this.doors.clear();
    this.entered = exit.id;
    this.held = exit.side === 's' ? exit.id : null;
    this.blocked = null;
    this.refresh();
  }

  /** The character is put back in the room it is in. `held` is the door in the floor that holds it. */
  back(held: string | null): void {
    this.held = held;
    this.blocked = null;
    this.refresh();
  }

  /** Forgets every other room, and what was done in this one, as if the go started here. */
  restart(): void {
    const { id, world } = this.now;
    resetWorld(world);
    world.items.here = this.keys.get(id)!;
    this.first = this.now;
    this.visited = new Map([[id, this.now]]);
    this.entered = null;
    this.back(null);
  }
}

const tooSmall = (e: Exit, body: Body): boolean => e.to - e.from < (isFlat(e.side) ? body.radius * 2 : body.height) - SLACK;

/** Where the character comes out of a door: all of it inside, level with where it went in, or as near to that as there is space beside the door. */
function comeOut(world: PlayWorld, e: Exit, body: Body, from: Vec): Vec | null {
  const flat = isFlat(e.side);
  const [low, high] = flat ? [e.from + body.radius, e.to - body.radius] : [e.from + body.height, e.to];
  const start = Math.max(low, Math.min(high, flat ? from.x : from.y));
  const place = (v: number): Vec => (flat ? { x: v, y: e.side === 'n' ? e.line + body.height : e.line } : { x: e.line + (e.side === 'w' ? body.radius : -body.radius), y: v });
  for (let d = 0; d <= high - low + STEP; d += STEP) {
    // Up first: ground on the other side is most often a little higher.
    for (const v of d === 0 ? [start] : [start - d, start + d]) {
      if (v < low - SLACK || v > high + SLACK) continue;
      const at = place(v);
      if (fits(world, body, at.x, at.y)) return at;
    }
  }
  return null;
}

/** The character on the other side: as fast and as tired as it was, and as far into a fall, but no longer on or beside anything. */
export function carriedTo(c: Character, at: Vec): Character {
  const out = { ...c };
  dismount(out);
  return { ...out, x: at.x, y: at.y, peak: at.y - Math.max(0, c.y - c.peak), hold: 0, ledge: null, wallSide: 0, wallTime: 0, lastWall: 0, kickSide: 0, lock: 0 };
}


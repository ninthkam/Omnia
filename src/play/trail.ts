import type { Vec } from '../model/types';

/**
 * The ways the character went, room by room. A pass lasts from coming in or
 * coming back to leaving or dying. It is part of a run and never of the
 * document. Measured in tiles, from where the level of the room is measured.
 */

export interface Attempt {
  /** Where the middle of the body was, as x and y in turn. */
  readonly points: readonly number[];
  /** Whether it died at the last one. */
  readonly died: boolean;
}

interface Pass extends Attempt {
  points: number[];
  died: boolean;
  /** Its place among the passes of every room. */
  nr: number;
}

/** How many passes a room keeps, with the one that goes on. */
export const ATTEMPTS = 5;
/** Ticks from one mark to the next, and how long a pass can get: the last minute of moving. */
const EVERY = 4;
export const LONGEST = 60 * 30;
/** Standing still leaves no marks. */
const MOVED = 0.02;
/** How far a finished line may be from where the character was, to need fewer points. */
const NEAR = 0.03;
/** A line is looked at in stretches of this many points, as a long jagged one would take long in one go. */
const STRETCH = 200;
/** How many points all rooms together keep. The oldest passes go first. */
export const MOST = 60_000;

export class Trail {
  private list: Pass[] = [];
  private ticks = 0;

  constructor(private readonly count = { nr: 0 }) {}

  /** A tick has passed. */
  mark(x: number, y: number): void {
    if (this.ticks++ % EVERY === 0) this.add(x, y);
  }

  add(x: number, y: number): void {
    const now = this.list.at(-1) ?? this.begin();
    const { points } = now;
    const n = points.length;
    if (n === 0) now.nr = this.count.nr++;
    else if (Math.hypot(points[n - 2]! - x, points[n - 1]! - y) < MOVED) return;
    points.push(x, y);
    // Cut a good piece at a time, as cutting is slow.
    if (points.length > LONGEST * 2.5) points.splice(0, points.length - LONGEST * 2);
  }

  private begin(): Pass {
    const next = { points: [], died: false, nr: 0 };
    this.list.push(next);
    // One more than is shown, as this one has not gone anywhere yet.
    if (this.list.length > ATTEMPTS + 1) this.list.shift();
    return next;
  }

  /** The pass is over, here if it died. One that went nowhere is not kept. */
  end(died: Vec | null): void {
    const last = this.list.at(-1);
    if (!last) return;
    if (died) {
      last.points.push(died.x, died.y);
      last.died = true;
    }
    if (last.points.length < 4) this.list.pop();
    else last.points = thinned(last.points);
    this.ticks = 0;
    if (this.list.length > 0) this.begin();
  }

  /** The passes so far, the oldest first. */
  get attempts(): readonly Attempt[] {
    return this.kept.slice(-ATTEMPTS);
  }

  get kept(): readonly Pass[] {
    return this.list.filter((a) => a.points.length >= 4);
  }

  drop(nrs: ReadonlySet<number>): void {
    this.list = this.list.filter((a) => a.points.length < 4 || !nrs.has(a.nr));
  }
}

/** The trails of one go, in every room it has been in. */
export class Trails {
  private readonly count = { nr: 0 };
  private readonly rooms = new Map<string, Trail>();
  /** That of the room the character is in. */
  now: Trail;

  constructor(room: string) {
    this.now = this.of(room);
  }

  private of(room: string): Trail {
    let trail = this.rooms.get(room);
    if (!trail) this.rooms.set(room, (trail = new Trail(this.count)));
    return trail;
  }

  /** It went through a door, which is here in the room behind it. */
  enter(room: string, door: Vec): void {
    this.now.end(null);
    this.now = this.of(room);
    this.now.add(door.x, door.y);
    this.limit();
  }

  /** The go is over. The passes of every room that has any. */
  finish(): ReadonlyMap<string, readonly Attempt[]> {
    this.now.end(null);
    return new Map([...this.rooms].map(([id, t]) => [id, t.attempts] as const).filter(([, list]) => list.length > 0));
  }

  private limit(): void {
    const all = [...this.rooms.values()].flatMap((t) => t.kept);
    let points = all.reduce((n, a) => n + a.points.length / 2, 0);
    if (points <= MOST) return;
    // A good piece at a time, so it is not done again at the next door.
    const old = new Set<number>();
    for (const a of all.sort((a, b) => a.nr - b.nr)) {
      if (points <= MOST * 0.8) break;
      old.add(a.nr);
      points -= a.points.length / 2;
    }
    for (const t of this.rooms.values()) t.drop(old);
  }
}

/** The same line with only the points it needs (Douglas and Peucker). */
export function thinned(points: readonly number[], near = NEAR): number[] {
  const count = points.length / 2;
  const keep = new Uint8Array(count);
  keep[0] = 1;
  const parts: [number, number][] = [];
  for (let from = 0; from < count - 1; from += STRETCH) {
    const to = Math.min(from + STRETCH, count - 1);
    keep[to] = 1;
    parts.push([from, to]);
  }
  for (let part = parts.pop(); part; part = parts.pop()) {
    const [from, to] = part;
    const [ax, ay] = [points[from * 2]!, points[from * 2 + 1]!];
    const [dx, dy] = [points[to * 2]! - ax, points[to * 2 + 1]! - ay];
    const long = dx * dx + dy * dy;
    let [far, at] = [near, -1];
    for (let i = from + 1; i < to; i++) {
      const [px, py] = [points[i * 2]! - ax, points[i * 2 + 1]! - ay];
      const share = long > 0 ? Math.max(0, Math.min(1, (px * dx + py * dy) / long)) : 0;
      const off = Math.hypot(px - dx * share, py - dy * share);
      if (off > far) [far, at] = [off, i];
    }
    if (at < 0) continue;
    keep[at] = 1;
    parts.push([from, at], [at, to]);
  }
  return points.filter((_, i) => keep[i >> 1]);
}

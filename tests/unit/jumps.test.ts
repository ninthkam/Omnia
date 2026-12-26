import { describe, expect, it } from 'vitest';
import type { LevelElement } from '../../src/model/types';
import { createRoom } from '../../src/model/rooms';
import { checkJump, findReach, newReach, stillWorld, type Verdict } from '../../src/play/jumps';
import type { Moves } from '../../src/play/profile';
import { rng } from './helpers/rng';
import { BODY, box, chaser, crusher, launchPad, mine, mover, MOVES, platform, Run, shape, TILE, trapDoor, turret, wind } from './helpers/play';

const PLAIN: Moves = { ...MOVES, canWallJump: false, canWallSlide: false, canClimb: false };
const at = (elements: LevelElement[], w = 100, h = 60) => stillWorld(createRoom({ x: 0, y: 0, width: w * TILE, height: h * TILE }, 'layer', 'Room'), elements, TILE, { x: 0, y: 0 });
type P = readonly [number, number];

let tries = 0;
function check(elements: LevelElement[], from: P, to: P, moves: Moves = PLAIN): Verdict {
  const w = at(elements);
  const g = checkJump(w, BODY, moves, { x: from[0], y: from[1] }, { x: to[0], y: to[1] });
  tries = 0;
  for (;;) {
    const r = g.next();
    if (r.done) {
      expect(w.changed.size + w.travel.open.size).toBe(0);
      if (r.value.kind === 'yes') replay(elements, r.value, to, moves);
      return r.value;
    }
    tries++;
  }
}

/** Every jump that is found is made again as in play, with the level itself running. */
function replay(elements: LevelElement[], v: Extract<Verdict, { kind: 'yes' }>, to: P, moves: Moves): void {
  const run = new Run(at(elements), v.start.x, v.start.y, BODY, moves);
  run.c.grounded = true;
  for (const c of v.controls) run.hold(c, 1 / 120);
  expect(run.dead).toBe(false);
  expect(Math.abs(run.c.x - to[0])).toBeLessThan(2.1);
  expect(Math.abs(run.c.y - to[1])).toBeLessThan(2.6);
}

/** Two ledges with a gap of some width between them, the second one so much higher. */
const gap = (wide: number, up = 0): LevelElement[] => [box(0, 40, 30, 20), box(30 + wide, 40 - up, 100, 20 + up)];
const over = (wide: number, up = 0, moves = PLAIN, more: LevelElement[] = []) => check([...gap(wide, up), ...more], [30, 40], [30 + wide, 40 - up], moves);
/** The widest gap (or highest step) that works, to a quarter of a tile. */
function limit(works: (v: number) => boolean, from: number, to: number): number {
  let best = 0;
  for (let v = from; v <= to; v += 0.25) if (works(v)) best = v;
  return best;
}

describe('jumps', () => {
  it('are possible up to about as far and as high as the profile says', () => {
    // From the very edge, with a run-up, and with the feet just on the other side.
    const far = limit((v) => over(v).kind === 'yes', 9, 14);
    expect(far).toBeGreaterThanOrEqual(10);
    expect(far).toBeLessThanOrEqual(12);
    const high = limit((v) => over(3, v).kind === 'yes', 3, 6);
    expect(high).toBeGreaterThanOrEqual(3.75);
    expect(high).toBeLessThanOrEqual(4.25);
    for (const jumpDistance of [6, 20]) {
      const d = limit((v) => over(v, 0, { ...PLAIN, jumpDistance }).kind === 'yes', jumpDistance - 1, jumpDistance + 4);
      expect(d, `${jumpDistance}`).toBeGreaterThanOrEqual(jumpDistance);
      expect(d, `${jumpDistance}`).toBeLessThanOrEqual(jumpDistance + 2.5);
    }
  });

  it('need a run-up when they are long', () => {
    // With a wall behind it, there are two tiles of ledge to get up to speed.
    const slow = { ...PLAIN, acceleration: 10 };
    const wall = box(0, 30, 28, 10);
    const [short, long] = [[wall], []].map((more) => limit((v) => over(v, 0, slow, more).kind === 'yes', 5, 13));
    expect(short).toBeGreaterThan(6);
    expect(long).toBeGreaterThan(short! + 0.5);
  });

  it('go both ways, down, straight up through a thin platform, and off an edge without a jump', () => {
    expect(check(gap(8), [38, 40], [30, 40]).kind).toBe('yes');
    expect(check([box(0, 20, 20, 40), box(26, 50, 74, 10)], [20, 20], [28, 50]).kind).toBe('yes');
    expect(check([box(0, 50, 100, 10), platform(20, 47, 6)], [23, 50], [23, 47]).kind).toBe('yes');
    expect(check([box(0, 50, 100, 10), platform(20, 44, 6)], [23, 50], [23, 44]).kind).not.toBe('yes');
    expect(check([box(0, 20, 20, 40), box(22, 30, 78, 30)], [20, 20], [23, 30], { ...PLAIN, canJump: false }).kind).toBe('yes');
  });

  it('take ground in the way into account', () => {
    // A wall in the middle of the gap, low enough and too high; and a ceiling that cuts the jump short.
    expect(over(8, 0, PLAIN, [box(33.5, 38, 1, 22)]).kind).toBe('yes');
    expect(over(8, 0, PLAIN, [box(33.5, 35, 1, 25)]).kind).not.toBe('yes');
    expect(over(9, 0, PLAIN, [box(20, 35, 40, 2.5)]).kind).not.toBe('yes');
    // Round an overhang: out first, then back over the ledge.
    expect(check([box(0, 50, 100, 10), box(20, 46, 80, 1)], [18, 50], [21, 46]).kind).toBe('yes');
  });

  it('work from and to slopes and freehand ground', () => {
    const hill = shape([[40, 50], [44, 47.5, 1], [48, 47, 1], [54, 50]]);
    expect(check([box(0, 50, 38, 10), hill], [38, 50], [46, 47.1]).kind).toBe('yes');
    // Off the top of a ramp it goes further than from flat ground.
    const ramp = (g: number) => check([box(0, 50, 30, 10), shape([[14, 50], [30, 50], [30, 41]]), box(30 + g, 41, 50, 19)], [30, 41], [30 + g, 41]).kind === 'yes';
    expect(limit(ramp, 9, 16)).toBeGreaterThan(limit((v) => over(v).kind === 'yes', 9, 16) + 0.4);
  });

  it('are not over what kills, unless they clear it', () => {
    expect(over(8, 0, PLAIN, [mine(34, 36.5, 3)]).kind).not.toBe('yes');
    expect(over(8, 0, PLAIN, [mine(34, 45, 3)]).kind).toBe('yes');
    expect(check([...gap(6), box(36, 39, 6, 1, 'kill')], [30, 40], [38, 39]).kind).not.toBe('yes');
  });

  it('use wind, launch pads, and movers where they start, and leave out what hunts', () => {
    expect(over(16).kind).not.toBe('yes');
    expect(over(16, 0, PLAIN, [wind(28, 20, 20, 20, 'e', 12)]).kind).toBe('yes');
    expect(check([box(0, 50, 100, 10), platform(20, 40, 8), launchPad(20, 50, 2, 3, -11)], [21, 50], [24, 40]).kind).toBe('yes');
    expect(check([...gap(20), mover(4, 1, [[40, 40.5], [40, 20]], { speed: 0.01 })], [30, 40], [39, 40]).kind).toBe('yes');
    expect(over(8, 0, PLAIN, [chaser(34, 37), crusher(34, 36, 's'), turret(34, 39)]).kind).toBe('yes');
  });

  it('may land on a trap door, or pass a place in the air', () => {
    expect(check([...gap(12), trapDoor(35, 40, 3)], [30, 40], [36, 40]).kind).toBe('yes');
    expect(check(gap(30), [30, 40], [35, 36]).kind).toBe('yes');
    expect(check(gap(30), [30, 40], [36, 30]).kind).not.toBe('yes');
  });

  it('say when there is nothing to jump from, or no room to land', () => {
    expect(check(gap(10), [34, 30], [40, 40])).toEqual({ kind: 'noStart' });
    expect(check(gap(10), [30, 40], [60, 50])).toEqual({ kind: 'noEnd' });
  });
});

describe('abilities', () => {
  const needs = (v: Verdict) => (v.kind === 'needs' ? v.abilities.join(' ') : v.kind);

  it('name each one that would make a jump possible', () => {
    expect(needs(over(8, 0, { ...PLAIN, canJump: false }))).toBe('jump');
    expect(needs(over(9, 0, { ...PLAIN, canRun: false }))).toBe('run doubleJump dash glide');
    expect(needs(over(3, 6))).toBe('doubleJump');
    expect(needs(over(23, 0, { ...PLAIN, dashLength: 14 }))).toBe('dash glide');
    expect(needs(over(40, -12, { ...PLAIN, doubleJumpHeight: 0.5, dashLength: 1 }))).toBe('glide');
    // Up a shaft with two walls, and up one that can be climbed.
    const shaft = [box(0, 50, 100, 10), box(20, 30, 4, 17), box(28, 30, 4, 20)];
    expect(needs(check(shaft, [26, 50], [30, 30]))).toBe('wallJump');
    expect(needs(check([box(0, 50, 100, 10), box(28, 36, 4, 14, 'climbable')], [27, 50], [29, 36]))).toBe('climb');
    expect(needs(over(60))).toBe('no');
  });

  it('may walk the last steps from the top of a wall, but not far', () => {
    const wall = [box(0, 50, 100, 10), box(29, 38, 30, 12), box(28, 38, 1, 12, 'climbable')];
    const climbs = { ...MOVES, canClimb: true };
    expect(check(wall, [27, 50], [30.5, 38], climbs).kind).toBe('yes');
    expect(check(wall, [27, 50], [36, 38], climbs).kind).not.toBe('yes');
    const shaft = [box(0, 50, 100, 10), box(20, 30, 4, 17), box(28, 30, 20, 20)];
    expect(check(shaft, [26, 50], [30.5, 30], MOVES).kind).toBe('yes');
  });

  it('are used once the character has them, two at a time as well', () => {
    const all: Moves = { ...MOVES, canDoubleJump: true, canDash: true, canGlide: true };
    expect(over(3, 6, all).kind).toBe('yes');
    expect(over(15.5, 0, all).kind).toBe('yes');
    expect(over(20, 2, { ...PLAIN, canDoubleJump: true, canDash: true }).kind).toBe('yes');
    expect(needs(over(20, 2))).toBe('no');
  });

  it('does not take too many tries', () => {
    over(60);
    expect(tries).toBeLessThan(12_000);
    over(60, 0, { ...MOVES, canDoubleJump: true, canDash: true, canGlide: true });
    expect(tries).toBeLessThan(6000);
  });
});

describe('anything goes', () => {
  /** Someone jumps about at random, and what they managed is checked. */
  const managed = (moves: Moves, seeds: number) => {
    let [made, found] = [0, 0];
    const missed: string[] = [];
    for (let seed = 1; seed <= seeds; seed++) {
      const { next: r } = rng(seed);
      const level: LevelElement[] = [box(0, 55, 100, 5)];
      for (let i = 0; i < 90; i++) {
        const [x, y] = [Math.floor(r() * 90), 20 + Math.floor(r() * 33)];
        level.push(r() < 0.3 ? shape([[x, y + 3], [x + 6, y + 3], [x + 3, y, 1]]) : r() < 0.3 ? platform(x, y, 5) : box(x, y, 3 + Math.floor(r() * 5), 1));
      }
      const run = new Run(at(level), 50, 54.9, BODY, moves).settle();
      for (let i = 0; i < 25; i++) {
        const dir = r() < 0.5 ? 1 : -1;
        run.hold({ move: dir, run: r() < 0.7 }, r() * 0.4);
        run.hold({}, 0.05);
        if (!run.c.grounded) run.hold({}, 5, (c) => c.grounded);
        const from: P = [run.c.x, run.c.y];
        const [hold, turn, back] = [r() * 0.4, r() * 0.9, r() < 0.5 ? 0 : -dir];
        const [again, dash] = [0.45 + r() * 0.4, r() < 0.5 ? 0.1 + r() * 0.6 : 9];
        let t = 0;
        for (; t < 5 && !(run.c.grounded && t > 0.05); t += 1 / 120) run.hold({ move: t < turn ? dir : back, run: true, jump: t < hold || (moves.canDoubleJump && t > again), dash: moves.canDash && t > dash && t < dash + 0.05 }, 1 / 120);
        const to: P = [run.c.x, run.c.y];
        // On the flat it is nothing to find.
        if (Math.abs(to[1] - from[1]) < 0.2 && Math.abs(to[0] - from[0]) < 4) continue;
        made++;
        if (check(level, from, to, moves).kind === 'yes') found++;
        else missed.push(`${seed}: ${from.map((v) => v.toFixed(1))} to ${to.map((v) => v.toFixed(1))}`);
      }
    }
    return { made, share: found / made, missed };
  };

  it('almost every jump somebody makes is found', () => {
    const plain = managed(PLAIN, 12);
    expect(plain.made).toBeGreaterThan(80);
    expect(plain.share, plain.missed.join('; ')).toBeGreaterThan(0.95);
    const all = managed({ ...MOVES, canDoubleJump: true, canDash: true }, 8);
    expect(all.share, all.missed.join('; ')).toBeGreaterThan(0.95);
  });
});

describe('reach', () => {
  const reach = (elements: LevelElement[], from: P, moves = PLAIN) => {
    const out = newReach();
    const g = findReach(at(elements), BODY, moves, { x: from[0], y: from[1] }, out);
    while (!g.next().done);
    return [...out.lands.values()];
  };

  it('is where checks say it can land, and nowhere they do not', () => {
    const level = [box(0, 40, 30, 20), box(36, 38, 4, 1), box(41, 36, 4, 1), box(47, 40, 4, 1), box(24, 33, 4, 1), box(60, 40, 40, 20)];
    const lands = reach(level, [30, 40]);
    const on = (x: number, y: number) => lands.some((p) => Math.abs(p.x - x) < 1.5 && Math.abs(p.y - y) < 0.6);
    for (const [x, y] of [[37, 38], [42, 36], [48, 40], [26, 33], [62, 40]] as const) expect(on(x, y), `${x}`).toBe(check(level, [30, 40], [x, y]).kind === 'yes');
    expect(on(37, 38)).toBe(true);
    expect(on(62, 40)).toBe(false);
  });

  it('grows with what the character can do, and is empty without ground', () => {
    const level = [box(0, 40, 30, 5), box(0, 55, 100, 5)];
    const furthestOf = (moves: Moves) => Math.max(...reach(level, [30, 40], moves).map((p) => p.x));
    const plain = furthestOf(PLAIN);
    expect(furthestOf({ ...PLAIN, canDoubleJump: true })).toBeGreaterThan(plain + 3);
    expect(furthestOf({ ...PLAIN, canGlide: true })).toBeGreaterThan(plain + 10);
    expect(reach(level, [50, 30])).toEqual([]);
  });
});

import { describe, expect, it } from 'vitest';
import type { LevelElement, Side } from '../../src/model/types';
import { bodyOf } from '../../src/play/body';
import { HOVER, type Controls } from '../../src/play/character';
import type { Moves } from '../../src/play/profile';
import { PlaySession } from '../../src/play/session';
import { BODY, box, drone, kitWith, mine, MOVES, Run, TILE, trigger, wind, wire, world } from './helpers/play';
import { rng } from './helpers/rng';

const FRESH: Moves = { ...MOVES, stamina: null };
const ALL: Moves = { ...FRESH, canDash: true, canDoubleJump: true, canGlide: true, canWallJump: true, canWallSlide: true };
const FLOOR = 40;
const floor = () => box(0, FLOOR, 100, 10);
const icon = (kind: string, x: number, y: number) => ({ id: `${kind}-${x}`, type: 'item', kind, x: x * TILE, y: y * TILE, size: TILE, label: '', givesRequirementId: null, requirementId: null }) as LevelElement;
const level = (...more: LevelElement[]) => world(100, 50, [floor(), ...more]);
const run = (more: LevelElement[], x: number, moves = FRESH, y = FLOOR, body = BODY) => new Run(level(...more), x, y, body, moves);
const session = (more: LevelElement[], x: number, moves = FRESH) =>
  new PlaySession({ world: level(...more), kit: kitWith(moves), exits: [], height: 2, start: { x, y: FLOOR }, screen: { width: 32, height: 18 }, zones: [] });
const NONE = { move: 0, run: false, jump: false, down: false, dash: false, grab: false, up: false, upJumps: false, use: false, tilt: 0 } satisfies Controls;
/** Plays on by whole ticks. */
const play = (s: PlaySession, seconds: number, input: Partial<Controls> = {}) => {
  (s as unknown as { controls: Controls }).controls = { ...NONE, ...input };
  for (let i = 0; i < seconds * 120; i++) (s as unknown as { tick(): void }).tick();
};

describe('mines', () => {
  it('kill on touch, and a near miss does not count', () => {
    const hit = run([mine(20, FLOOR - 0.5)], 15);
    expect(hit.hold({ move: 1 }, 2, (c) => c.x > 21)).toBe(false);
    expect(hit.dead).toBe(true);
    const over = run([mine(20, FLOOR - 2.6)], 15);
    expect(over.hold({ move: 1 }, 2, (c) => c.x > 21)).toBe(true);
  });

  it('a Hazard icon kills too, and an enemy or boss does not', () => {
    expect(run([icon('hazard', 20, FLOOR - 0.5)], 15).hold({ move: 1 }, 2, (c) => c.x > 21)).toBe(false);
    for (const kind of ['enemy', 'miniBoss', 'boss']) expect(run([icon(kind, 20, FLOOR - 0.5)], 15).hold({ move: 1 }, 2, (c) => c.x > 21), kind).toBe(true);
  });

  it('a toggle mine is safe the first time, arms once the character is off it, and then kills', () => {
    const r = run([mine(20, FLOOR - 0.5, 1, true)], 15);
    const [m] = r.w.hazards.mines;
    expect(r.hold({ move: 1 }, 2, (c) => c.x > 20)).toBe(true);
    r.hold({}, 1);
    expect([m!.touched, m!.armed, r.dead]).toEqual([true, false, false]);
    expect(r.hold({ move: 1 }, 2, () => m!.armed)).toBe(true);
    expect(r.dead).toBe(false);
    r.hold({ move: 1 }, 0.5);
    expect(r.hold({ move: -1 }, 2, (c) => c.x < 18)).toBe(false);
    expect(r.dead).toBe(true);
  });

  it('are found wherever the character goes, however many there are', () => {
    const many = Array.from({ length: 400 }, (_, i) => mine(10 + (i % 80), 2 + Math.floor(i / 80)));
    const r = run([...many, mine(90, FLOOR - 0.5)], 5);
    r.hold({}, 0.1);
    expect(r.w.hazards.near.length).toBeLessThan(5);
    r.hold({ move: 1, run: true }, 10, (c) => c.x > 95);
    expect(r.dead).toBe(true);
    expect(r.c.x).toBeGreaterThan(88);
  });
});

describe('patrol drones', () => {
  it('go back and forth or round a loop, through ground, and kill on touch', () => {
    const r = run([drone([[20, 30], [30, 30]]), drone([[50, 38], [54, 38], [54, 42], [50, 42]], { loop: true, speed: 8 })], 5);
    const [back, round] = r.w.travel.rollers;
    r.hold({}, 1);
    expect(back!.x).toBeCloseTo(25, 5);
    expect([round!.x, round!.y]).toEqual([expect.closeTo(54, 5), expect.closeTo(42, 5)]);
    r.hold({}, 2);
    expect(back!.x).toBeCloseTo(25, 5);
    const met = run([drone([[20, FLOOR - 1], [10, FLOOR - 1]])], 10);
    met.hold({}, 3);
    expect(met.dead).toBe(true);
  });

  it('do not press plates', () => {
    const plate = trigger('plate', 30, FLOOR - 0.25);
    const r = run([plate, drone([[25, FLOOR - 0.3], [35, FLOOR - 0.3]])], 5);
    let on = false;
    r.hold({}, 3, () => (on ||= r.w.signals.triggers[0]!.on));
    expect(on).toBe(false);
  });
});

describe('waiting for a trigger', () => {
  it('mines are harmless, drones still and wind calm until then', () => {
    const lever = trigger('lever', 5, FLOOR - 1);
    const things = [mine(20, FLOOR - 0.5), drone([[30, FLOOR - 1], [34, FLOOR - 1]]), wind(40, 20, 10, 20, 'e')];
    const make = () => run([lever, ...things, ...things.map((e) => wire(lever, e))], 5);
    const calm = make();
    expect(calm.hold({ move: 1 }, 15, (c) => c.x > 55)).toBe(true);
    const live = make();
    live.hold({ use: true }, 0.1);
    expect([live.w.hazards.mines[0]!.on, live.w.hazards.gusts[0]!.on, live.w.travel.rollers[0]!.on]).toEqual([true, true, true]);
    live.hold({ move: 1 }, 10);
    expect(live.dead).toBe(true);
    expect(live.c.x).toBeLessThan(21);
  });

  it('a wired Hazard icon is not there until then, and stays once it is', () => {
    const lever = trigger('lever', 5, FLOOR - 1);
    const trap = icon('hazard', 20, FLOOR - 0.5);
    const calm = run([lever, trap, wire(lever, trap)], 5);
    expect(calm.hold({ move: 1 }, 5, (c) => c.x > 22)).toBe(true);
    const live = run([lever, trap, wire(lever, trap)], 5);
    live.hold({ use: true }, 0.1);
    live.hold({}, 0.1);
    live.hold({ use: true }, 0.1);
    expect([live.w.signals.triggers[0]!.on, live.w.hazards.mines[0]!.on]).toEqual([false, true]);
    expect(live.hold({ move: 1 }, 5, (c) => c.x > 22)).toBe(false);
    expect(live.dead).toBe(true);
  });
});

describe('respawning', () => {
  it('puts everything back, also at a save point, and keeps what triggers switched on', () => {
    const lever = trigger('lever', 5, FLOOR - 1);
    const [toggle, d] = [mine(12, FLOOR - 0.5, 1, true), drone([[30, 20], [60, 20]])];
    const s = session([lever, toggle, d, wire(lever, d), icon('save', 16, FLOOR - 0.5)], 5);
    const { hazards, travel } = s.setup.world;
    play(s, 0.1, { use: true });
    play(s, 2, { move: 1 });
    expect(s.frame().savedAt).toBe('save-16');
    expect([hazards.mines[0]!.armed, travel.rollers[0]!.x > 35, travel.rollers[0]!.on]).toEqual([true, true, true]);
    s.respawn();
    expect(s.spawn.x).toBeCloseTo(16, 1);
    expect([hazards.mines[0]!.armed, hazards.mines[0]!.touched]).toEqual([false, false]);
    expect([travel.rollers[0]!.x, travel.rollers[0]!.on]).toEqual([30, true]);
    s.place({ x: 5, y: FLOOR });
    expect(travel.rollers[0]!.on).toBe(false);
  });

  it('dying on a mine counts, and the character comes back', () => {
    const s = session([mine(8, FLOOR - 0.5)], 5);
    play(s, 1, { move: 1 });
    expect(s.deaths).toBeGreaterThan(0);
    expect(s.character.x).toBeLessThan(8);
  });
});

describe('wind', () => {
  const gale = (way: Side, speed?: number) => wind(0, 0, 100, 50, way, speed);

  it('pushes much more in the air than on the ground', () => {
    const ground = run([gale('e')], 30);
    ground.hold({}, 2);
    expect(ground.c.vx).toBeCloseTo(2.5, 1);
    const air = run([gale('e')], 30, FRESH, 10);
    air.hold({}, 0.8);
    expect(air.c.vx).toBeGreaterThan(9.5);
    const left = run([gale('w')], 30, FRESH, 10);
    left.hold({}, 0.8);
    expect(left.c.vx).toBeLessThan(-9.5);
  });

  it('slows walking into it and helps walking with it, and letting go still stops', () => {
    for (const [way, speed] of [['e', 8.5], ['w', 3.5]] as const) {
      const r = run([gale(way)], 40);
      r.hold({ move: 1 }, 2);
      expect(r.c.vx, way).toBeCloseTo(speed, 1);
    }
    const r = run([gale('e')], 20);
    r.hold({ move: 1, run: true }, 2);
    r.hold({}, 0.4);
    expect(r.c.vx).toBeCloseTo(2.5, 1);
  });

  it('takes a heavy character along less', () => {
    const far = [1, 4].map((weight) => {
      const r = run([gale('e')], 30, { ...FRESH, weight }, 10);
      r.hold({}, 0.8);
      return r.c.vx;
    });
    expect(far[0]! / far[1]!).toBeCloseTo(2, 1);
  });

  it('from below makes a fall slower, and a strong one lifts even off the ground', () => {
    const soft = run([gale('n')], 30, FRESH, 10);
    soft.hold({}, 2);
    expect(soft.c.vy).toBeCloseTo(HOVER - 10, 1);
    const strong = run([gale('n', 20)], 30);
    strong.hold({}, 1.5);
    expect(strong.c.grounded).toBe(false);
    expect(strong.c.vy).toBeCloseTo(HOVER - 20, 1);
    const heavy = run([gale('n', 20)], 30, { ...FRESH, weight: 3 });
    heavy.hold({}, 1.5);
    expect(heavy.c.grounded).toBe(true);
  });

  it('makes a jump higher from below and lower from above', () => {
    const top = (more: LevelElement[]) => {
      const r = run(more, 30);
      let best = FLOOR;
      r.hold({ jump: true }, 1.2, (c) => ((best = Math.min(best, c.y)), false));
      return FLOOR - best;
    };
    const plain = top([]);
    expect(top([gale('n')])).toBeGreaterThan(plain * 1.2);
    expect(top([gale('s')])).toBeLessThan(plain * 0.85);
  });

  it('carries a glider up', () => {
    const r = run([gale('n')], 30, ALL, 30);
    r.hold({}, 0.2);
    r.hold({ jump: true }, 0.4);
    const y = r.c.y;
    r.hold({ jump: true }, 1.5);
    expect(r.c.pose).toBe('glide');
    expect(r.c.y).toBeLessThan(y - 5);
    // Letting go falls again.
    r.hold({}, 1);
    expect(r.c.vy).toBeGreaterThan(0);
  });

  it('breaks a fall, which then does as much harm as its speed says', () => {
    const fall = { safe: 8, deadly: 20 };
    const hurt = (more: LevelElement[]) => {
      const r = run(more, 30, { ...FRESH, fall } as Moves, 20);
      r.hold({}, 5, (c) => c.grounded);
      return r.c.health;
    };
    expect(hurt([])).toBeLessThan(1);
    expect(hurt([gale('n')])).toBe(1);
  });

  it('adds up where boxes overlap, and stops at the edge of its box', () => {
    const r = run([gale('e'), gale('w')], 30, FRESH, 10);
    r.hold({}, 0.8);
    expect(r.c.vx).toBeCloseTo(0, 5);
    const beside = run([wind(40, 0, 10, 50, 'e')], 30, FRESH, 10);
    beside.hold({}, 0.8);
    expect(beside.c.vx).toBe(0);
  });

  it('does not reach under water, or change a dash', () => {
    const wet = run([{ ...box(20, 20, 40, 20), surface: 'water' } as LevelElement, gale('e', 30)], 40, FRESH, 35);
    wet.hold({}, 1);
    expect(Math.abs(wet.c.vx)).toBeLessThan(0.01);
    const far = [[], [gale('w', 20)]].map((more) => {
      const r = run(more, 30, ALL);
      r.hold({}, 0.05);
      const x = r.c.x;
      r.hold({ dash: true, move: 1 }, 0.05);
      r.hold({ move: 1 }, 2, (c) => c.dash === 0);
      return r.c.x - x;
    });
    expect(far[0]! - far[1]!).toBeLessThan(0.6);
  });
});

describe('anything goes', () => {
  it('never ends up in the ground, and the same controls always give the same run', () => {
    for (let seed = 1; seed <= 25; seed++) {
      const make = () => {
        const { next: r } = rng(seed);
        const between = (a: number, b: number) => a + r() * (b - a);
        const things: LevelElement[] = [];
        for (let i = 0; i < 6; i++) things.push(wind(between(0, 80), between(0, 40), between(4, 30), between(4, 30), (['n', 'e', 's', 'w'] as const)[Math.floor(r() * 4)]!, between(1, 40)));
        for (let i = 0; i < 6; i++) things.push(box(Math.floor(between(0, 90)), Math.floor(between(10, 40)), 4, 2));
        for (let i = 0; i < 4; i++) things.push(mine(between(0, 100), between(0, 40), 1, true), drone([[between(0, 100), between(0, 40)], [between(0, 100), between(0, 40)]]));
        const body = bodyOf(between(1, 3));
        const s = run(things, 50, { ...ALL, weight: between(0.5, 4) }, 5, body);
        const trail: number[] = [];
        let deep = 0;
        for (let i = 0; i < 40 && !s.dead; i++) {
          s.hold({ move: Math.floor(r() * 3) - 1, run: r() < 0.5, jump: r() < 0.4, dash: r() < 0.2, down: r() < 0.1 }, 0.15);
          deep = Math.max(deep, s.inGround);
          trail.push(s.c.x, s.c.y, s.c.vx, s.c.vy);
        }
        return { trail, deep, spot: [s.c.x, s.c.y] };
      };
      const [a, b] = [make(), make()];
      expect(a.trail, `seed ${seed}`).toEqual(b.trail);
      expect(a.deep, `seed ${seed}`).toBeLessThan(0.02);
      expect(a.trail.every(Number.isFinite), `seed ${seed}`).toBe(true);
    }
  });
});

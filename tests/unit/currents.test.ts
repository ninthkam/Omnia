import { describe, expect, it } from 'vitest';
import { CHARACTER_NUMBERS } from '../../src/model/characters';
import type { Side } from '../../src/model/types';
import { bodyOf } from '../../src/play/body';
import type { Controls } from '../../src/play/character';
import type { Moves } from '../../src/play/profile';
import { BODY, box, MOVES, Run, shape, world } from './helpers/play';
import { rng } from './helpers/rng';

/** Never out of air, so distances can be measured. */
const FRESH: Moves = { ...MOVES, stamina: null, buoyancy: 0 };
const DASHES: Moves = { ...FRESH, canSwimDash: true };
const DRY: Moves = { ...FRESH, canSwim: false };
const TOP = 40;
const FLOOR = 80;
const stream = (flow?: Side, flowSpeed?: number, x = 5, width = 110) => ({ ...box(x, TOP, width, FLOOR - TOP, 'water'), ...(flow && { flow }), ...(flowSpeed && { flowSpeed }) });
const river = (water: ReturnType<typeof stream>[] = [stream()], more: Parameters<typeof world>[2] = []) => world(120, 100, [box(0, FLOOR, 120, 20), ...water, ...more]);
const swimmer = (w = river(), moves = FRESH, x = 60, y = 60, body = BODY) => new Run(w, x, y, body, moves);
const range = (key: keyof typeof CHARACTER_NUMBERS) => [CHARACTER_NUMBERS[key].min, CHARACTER_NUMBERS[key].start, CHARACTER_NUMBERS[key].max];

describe('currents', () => {
  it('carry a swimmer who holds nothing at their own speed, whichever way they run', () => {
    for (const [flow, x, y] of [['e', 1, 0], ['w', -1, 0], ['n', 0, -1], ['s', 0, 1]] as const) for (const speed of [0.5, 3, 12]) {
      const r = swimmer(river([stream(flow, speed)]));
      r.hold({}, 1);
      expect(r.c.vx, `${flow} ${speed}`).toBeCloseTo(x * speed, 1);
      expect(r.c.vy, `${flow} ${speed}`).toBeCloseTo(y * speed, 1);
    }
  });

  it('are gentle when they do not say how strong they are', () => {
    const r = swimmer(river([stream('e')]));
    r.hold({}, 1);
    expect(r.c.vx).toBeCloseTo(3, 1);
  });

  it('can be swum against only when they are slower than the swimmer', () => {
    for (const swimSpeed of [2, 7, 15]) for (const [share, gains] of [[0.5, true], [0.9, true], [1.1, false], [2, false]] as const) {
      const r = swimmer(river([stream('e', swimSpeed * share)]), { ...FRESH, swimSpeed });
      r.hold({ move: -1 }, 1.5);
      expect(r.c.x < 60, `${swimSpeed} against ${share}`).toBe(gains);
    }
  });

  it('push nobody at the surface out of the water, and let nobody up who cannot beat them', () => {
    const up = swimmer(river([stream('n', 20)]));
    up.hold({}, 6);
    expect(up.c.y - TOP).toBeCloseTo(1.44, 1);
    const down = swimmer(river([stream('s', 9)]));
    down.hold({ up: true }, 20);
    expect(down.c.y).toBeCloseTo(FLOOR, 1);
  });

  it('only push inside their own water, where the piece in front counts', () => {
    const w = river([stream('e', 5), stream('n', 5, 70, 10), stream(undefined, undefined, 90, 10)]);
    expect([w.current({ x: 20, y: 60 }), w.current({ x: 75, y: 60 }), w.current({ x: 95, y: 60 }), w.current({ x: 20, y: 20 })]).toEqual([{ x: 5, y: 0 }, { x: 0, y: -5 }, { x: 0, y: 0 }, { x: 0, y: 0 }]);
  });

  it('leave puddles alone', () => {
    const w = world(120, 100, [box(0, FLOOR, 120, 20), { ...box(5, FLOOR - 0.9, 110, 0.9, 'water'), flow: 'e', flowSpeed: 20 } as never]);
    const r = swimmer(w, FRESH, 60, FLOOR);
    r.hold({}, 2);
    expect(r.c.x).toBeCloseTo(60, 2);
  });

  it('push along whoever cannot swim, and lift them when they are strong', () => {
    const r = swimmer(river([stream('e', 3)]), DRY, 30, FLOOR).settle();
    r.hold({}, 1);
    expect(r.c.vx).toBeCloseTo(3, 1);
    r.hold({ move: -1, run: true }, 1);
    expect(r.c.vx).toBeCloseTo(-3, 1);
    const weak = swimmer(river([stream('n', 3)]), DRY, 60, FLOOR);
    weak.hold({}, 3);
    expect(weak.c.y).toBeCloseTo(FLOOR, 1);
    const lift = swimmer(river([stream('n', 10)]), DRY, 60, FLOOR);
    lift.hold({}, 10);
    expect(lift.c.y).toBeLessThan(TOP + 2.5);
  });

  it('do not move someone who holds on to a wall', () => {
    const w = river([stream('w', 6)], [box(60, 50, 4, 30, 'climbable')]);
    const r = swimmer(w, FRESH, 60 - BODY.radius - 0.01, 65);
    r.hold({ grab: true, move: 1 }, 2);
    expect(r.c).toMatchObject({ hold: 1, y: 65 });
  });
});

describe('the swim dash', () => {
  const eight: [Partial<Controls>, number, number][] = [
    [{ move: 1 }, 1, 0], [{ move: 1, up: true }, 1, -1], [{ up: true }, 0, -1], [{ move: -1, jump: true }, -1, -1],
    [{ move: -1 }, -1, 0], [{ move: -1, down: true }, -1, 1], [{ down: true }, 0, 1], [{ move: 1, down: true }, 1, 1],
    // A stick a little off, and nothing held: straight ahead.
    [{ move: 0.9, tilt: 0.2 }, 1, 0], [{}, 1, 0],
  ];

  it('goes as far as it is set in all eight directions, whatever the current', () => {
    for (const swimDashLength of range('swimDashLength')) for (const [input, x, y] of eight) for (const flow of [undefined, 'e'] as const) {
      const r = swimmer(river([stream(flow, 5)]), { ...DASHES, swimDashLength });
      const long = Math.hypot(x, y);
      if (y !== 0 && swimDashLength > 15) continue;
      r.hold({ ...input, dash: true }, 2, (c) => c.burst === 0);
      expect(r.c.x - 60, JSON.stringify(input)).toBeCloseTo((x / long) * swimDashLength, 2);
      expect(r.c.y - 60, JSON.stringify(input)).toBeCloseTo((y / long) * swimDashLength, 2);
    }
  });

  it('needs Swim and its own switch, not Dash, and a new press each time', () => {
    for (const moves of [{ ...FRESH, canDash: true }, { ...DRY, canSwimDash: true, canDash: true }]) {
      const r = swimmer(river(), moves);
      r.hold({ move: 1, dash: true }, 0.1);
      expect(r.c).toMatchObject({ burst: 0, dash: 0 });
    }
    const r = swimmer(river(), DASHES, 30);
    r.hold({ move: 1, dash: true }, 1);
    expect(r.c.burst).toBe(0);
    expect(r.c.vx).toBeCloseTo(7, 1);
    r.hold({ move: 1 }, 0.1);
    r.hold({ move: 1, dash: true }, 0.05);
    expect(r.c.burst).toBeGreaterThan(0);
  });

  it('straight up through the surface leaps as high above the water as it is set', () => {
    for (const leapHeight of range('leapHeight')) for (const from of [TOP + 1.44, TOP + 3]) for (const height of [1, 2, 3]) {
      const body = bodyOf(height);
      const r = swimmer(river(), { ...DASHES, leapHeight, swimDashLength: 8 }, 60, from + height, body);
      let top = 99;
      r.hold({ up: true, dash: true }, 3, (c) => {
        top = Math.min(top, c.y);
        return c.y < TOP - 0.1 && c.vy > 0;
      });
      expect(TOP - top, `${leapHeight} from ${from}, ${height} tall`).toBeCloseTo(leapHeight, 0);
      expect(Math.abs(TOP - top - leapHeight)).toBeLessThan(0.15);
    }
  });

  it('leaps on slantwise, keeps the second jump, and falls back in unharmed', () => {
    const r = swimmer(river(), { ...DASHES, canDoubleJump: true, fall: { safe: 1, deadly: 3 } }, 40, TOP + 3);
    r.hold({ move: 1, up: true, dash: true }, 1, (c) => !c.wet && c.burst === 0);
    expect(r.c.vx).toBeGreaterThan(10);
    expect(r.c.vy).toBeLessThan(-10);
    expect(r.c.doubled).toBe(false);
    r.hold({ move: 1 }, 3);
    expect(r.c).toMatchObject({ pose: 'swim', health: 1 });
    expect(r.c.x).toBeGreaterThan(48);
  });

  it('ends at a wall or the floor, and under a ceiling stays in the water', () => {
    const w = river([stream()], [box(64, 50, 4, 30), box(50, 30, 10, 14)]);
    const wall = swimmer(w, { ...DASHES, swimDashLength: 20 });
    wall.hold({ move: 1, dash: true }, 1);
    expect(wall.c.x).toBeCloseTo(64 - BODY.radius, 1);
    expect(wall.c.burst).toBe(0);
    const ceiling = swimmer(w, { ...DASHES, swimDashLength: 20 }, 55, 50);
    ceiling.hold({ up: true, dash: true }, 1);
    expect(ceiling.c).toMatchObject({ wet: true, burst: 0 });
    expect(ceiling.c.y).toBeCloseTo(46, 1);
  });

  it('dashes away from a wall it climbs under water', () => {
    const w = river([stream()], [box(60, 50, 4, 30, 'climbable')]);
    const r = swimmer(w, DASHES, 60 - BODY.radius - 0.01, 65);
    r.hold({ grab: true, move: 1 }, 0.3);
    expect(r.c.hold).toBe(1);
    r.hold({ grab: true, dash: true }, 0.3);
    expect(r.c.x).toBeLessThan(56);
  });
});

describe('water breath', () => {
  it('never runs out of air, and rests under water', () => {
    const breath: Moves = { ...MOVES, buoyancy: 0, canBreathe: true };
    for (const moves of [breath, { ...breath, canSwim: false }]) {
      const r = swimmer(river(), moves);
      r.c.stamina = 0.4;
      r.hold({ move: 1 }, 1);
      r.hold({}, 40);
      expect(r).toMatchObject({ dead: false, c: { under: true, stamina: 1, drowning: 0 } });
    }
  });

  it('still tires from climbing under water', () => {
    const w = river([stream()], [box(60, 20, 4, 60, 'climbable')]);
    const r = swimmer(w, { ...MOVES, canBreathe: true, climbSpeed: 1 }, 60 - BODY.radius - 0.01, 75);
    r.hold({ grab: true, move: 1, up: true }, 3);
    expect(r.c.stamina).toBeCloseTo(1 - 0.42, 1);
  });
});

describe('any swim at all, with currents and dashes', () => {
  it('never enters ground, leaves the room or gets stuck', { timeout: 60_000 }, () => {
    const cave = world(80, 60, [
      { ...box(0, 20, 30, 40, 'water'), flow: 's', flowSpeed: 14 } as never,
      { ...box(30, 20, 25, 40, 'water'), flow: 'e', flowSpeed: 30 } as never,
      { ...box(55, 20, 25, 40, 'water'), flow: 'n', flowSpeed: 9 } as never,
      shape([[0, 60], [0, 30, 1], [12, 38, 1], [20, 50, 1], [34, 44, 1], [46, 56, 1], [60, 40, 1], [72, 48, 1], [80, 26], [80, 60]]),
      shape([[26, 18, 1], [38, 16, 1], [44, 26, 1], [34, 34, 1], [24, 28, 1]]),
      box(50, 24, 8, 3),
      box(8, 12, 3, 20, 'climbable'),
    ]);
    for (const canSwim of [true, false]) for (let seed = 0; seed < 20; seed++) {
      const next = rng(seed * 5 + 2);
      const r = new Run(cave, 46, 13, bodyOf(next.pick([1, 2, 3])), { ...FRESH, canSwim, canSwimDash: canSwim, canDash: next.bool(), canDoubleJump: next.bool(), swimDashLength: next.pick([1, 5, 20]), leapHeight: next.pick([0.5, 6, 20]), buoyancy: next.pick([-8, 1.5, 8]) });
      expect(r.inGround).toBeLessThan(0.01);
      for (let i = 0; i < 250; i++) {
        r.hold({ move: next.pick([-1, 0, 0.4, 1]), up: next.bool(), down: next.bool(), jump: next.bool(), run: next.bool(), dash: next.bool(), grab: next.bool() }, 0.12, (c) => {
          if (r.inGround > 0.02 || c.x < 0 || c.x > cave.bounds.x1 || c.y < 0 || c.y > cave.bounds.y1 + 0.02 || !Number.isFinite(c.vx + c.vy)) throw new Error(`seed ${seed}: ${JSON.stringify(c)}`);
          return false;
        });
      }
      const [x, y] = [r.c.x, r.c.y];
      let far = 0;
      for (const input of [{ move: 1 }, { move: -1 }, { jump: true, move: 1 }, { dash: true, up: true }]) r.hold(input, 1, (c) => {
        far = Math.max(far, Math.hypot(c.x - x, c.y - y));
        return false;
      });
      expect(far, `seed ${seed}`).toBeGreaterThan(0.5);
    }
  });
});

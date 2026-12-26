import { describe, expect, it } from 'vitest';
import { bodyOf, fits, STAND_ANGLE } from '../../src/play/body';
import { nearestFit, standingFit } from '../../src/play/spawn';
import { rng } from './helpers/rng';
import { BODY, box, MOVES, platform, Run, shape, world } from './helpers/play';

const { walkSpeed, runSpeed, jumpHeight, jumpDistance } = MOVES;
/** A ramp up to the right at an angle, on a floor at y = 30, starting at x = 20. */
const ramp = (angle: number, length = 10) => shape([[20, 30], [20 + length, 30 - length * Math.tan((angle * Math.PI) / 180)], [20 + length, 30]]);

describe('the open space of a level', () => {
  it('has no joins where pieces touch, overlap or meet the walls', () => {
    const pieces = Array.from({ length: 20 }, (_, i) => box(i * 2, 28, 2, 2));
    const w = world(40, 30, [...pieces, box(5, 28, 9, 2), ramp(30, 5)]);
    // Two walls, a ceiling, the floor either side of the ramp, and the ramp with its upright side.
    const flat = world(40, 30, pieces);
    expect(flat.solid.edges).toHaveLength(4);
    expect(w.solid.edges.filter((e) => e.ay === 28 && e.by === 28)).toHaveLength(2);
  });

  it('leaves out ground outside the room', () => {
    const w = world(10, 10, [box(-5, 8, 30, 10), box(40, 0, 4, 4)]);
    expect(w.solid.edges).toHaveLength(4);
    expect(w.isOpen({ x: 5, y: 5 })).toBe(true);
    expect(w.isOpen({ x: 5, y: 9 })).toBe(false);
  });

  it('is empty of nothing solid: water is open, breakable, crumbling and bumper ground is not', () => {
    const w = world(20, 20, [box(0, 0, 4, 4, 'water'), box(4, 0, 4, 4, 'breakable'), box(8, 0, 4, 4, 'crumbling'), box(12, 0, 4, 4, 'bumper'), box(16, 0, 4, 4, 'kill')]);
    expect([2, 6, 10, 14, 18].map((x) => w.isOpen({ x, y: 2 }))).toEqual([true, false, false, false, false]);
  });

  it('a kill floor counts where it overlaps ground', () => {
    const w = world(20, 20, [box(0, 16, 20, 4), box(8, 15.5, 4, 1, 'kill')]);
    const r = new Run(w, 3, 16);
    r.hold({ move: 1 }, 3);
    expect(r.dead).toBe(true);
  });
});

describe('moving on the ground', () => {
  const flat = () => new Run(world(200, 30, [box(0, 28, 200, 2)]), 3, 28).settle();

  it('stands still on flat ground, exactly on it', () => {
    const r = flat();
    expect(r.c.y).toBeCloseTo(28, 2);
    expect(r.c.x).toBe(3);
    expect(r.c.grounded).toBe(true);
  });

  it('walks and runs at the speeds of the profile, and stops', () => {
    for (const [run, speed] of [[false, walkSpeed], [true, runSpeed]] as const) {
      const r = flat();
      r.hold({ move: 1, run }, 0.5);
      const from = r.c.x;
      r.hold({ move: 1, run }, 1);
      expect(r.c.x - from).toBeCloseTo(speed, 1);
      r.hold({}, 0.3);
      expect(r.c.vx).toBe(0);
    }
  });

  it('is stopped by walls and by a step of one tile, and hops on to the step', () => {
    const r = new Run(world(40, 30, [box(0, 28, 40, 2), box(20, 27, 20, 1)]), 10, 28).settle();
    r.hold({ move: 1, run: true }, 2);
    expect(r.c.x).toBeCloseTo(20 - BODY.radius, 2);
    expect(r.c.grounded).toBe(true);
    r.hold({ move: 1, jump: true }, 0.05);
    r.hold({ move: 1 }, 0.8);
    expect(r.c.y).toBeCloseTo(27, 2);
    r.hold({ move: 1, run: true }, 3);
    expect(r.c.x).toBeCloseTo(40 - BODY.radius, 2);
  });

  it('never notices the joins between tiles, at any speed', () => {
    const tiles = Array.from({ length: 200 }, (_, i) => box(i, 28, 1, 2));
    const r = new Run(world(200, 30, tiles), 3, 28, BODY, { ...MOVES, stamina: null }).settle();
    r.hold({ move: 1, run: true }, 0.5);
    for (let i = 0; i < 1200; i++) {
      r.hold({ move: 1, run: true }, 1 / 120);
      expect(r.c.grounded).toBe(true);
      expect(r.c.vx).toBeCloseTo(runSpeed, 6);
    }
  });

  it('walks off an edge and falls, and can stand with its toes over one', () => {
    const w = world(40, 30, [box(0, 20, 20, 10)]);
    const r = new Run(w, 20.2, 20).settle();
    expect(r.c.grounded).toBe(true);
    const { x } = r.c;
    expect(x).toBeCloseTo(20.2, 1);
    r.hold({}, 5);
    expect(r.c.x).toBe(x);
    r.hold({ move: 1 }, 1);
    expect(r.c.y).toBeCloseTo(30, 2);
  });
});

describe('jumping', () => {
  const flat = () => new Run(world(200, 40, [box(0, 38, 200, 2)]), 3, 38).settle();
  const highest = (r: Run, input: object, hold: number) => {
    let top = r.c.y;
    r.hold({ ...input, jump: true }, hold, (c) => ((top = Math.min(top, c.y)), false));
    r.hold(input, 2, (c) => ((top = Math.min(top, c.y)), c.grounded));
    return 38 - top;
  };

  it('a full jump is as high and as long as the profile says', () => {
    expect(highest(flat(), {}, 0.6)).toBeCloseTo(jumpHeight, 1);
    const r = flat();
    r.hold({ move: 1, run: true }, 1);
    const from = r.c.x;
    r.hold({ move: 1, run: true, jump: true }, 0.1);
    r.hold({ move: 1, run: true, jump: true }, 2, (c) => c.grounded);
    expect(Math.abs(r.c.x - from - jumpDistance)).toBeLessThan(0.25);
  });

  it('a tap is lower, and holding the button does not jump again', () => {
    const tap = highest(flat(), {}, 0.03);
    expect(tap).toBeGreaterThan(1.1);
    expect(tap).toBeLessThan(jumpHeight * 0.6);
    const r = flat();
    r.hold({ jump: true }, 2);
    expect(r.c.grounded).toBe(true);
  });

  it('still counts just after leaving an edge and just before landing, but not later', () => {
    const jumpsAfter = (wait: number) => {
      const r = new Run(world(60, 40, [box(0, 20, 20, 20)]), 15, 20).settle();
      r.hold({ move: 1, run: true }, 3, (c) => !c.grounded);
      r.hold({ move: 1, run: true }, wait);
      r.hold({ move: 1, run: true, jump: true }, 0.02);
      return r.c.vy < 0;
    };
    expect(jumpsAfter(0.05)).toBe(true);
    expect(jumpsAfter(0.15)).toBe(false);

    const early = (height: number) => {
      const r = new Run(world(60, 40, [box(0, 30, 60, 10)]), 15, 30 - height);
      r.hold({ jump: true }, 0.02);
      r.hold({}, 0.02);
      r.hold({ jump: true }, 0.3, (c) => c.vy < 0);
      return r.c.vy < 0;
    };
    expect(early(0.35)).toBe(true);
  });

  it('bumps its head on a ceiling and comes down', () => {
    const r = new Run(world(20, 10, [box(0, 8, 20, 2), box(0, 0, 20, 5)]), 10, 8).settle();
    let top = 99;
    r.hold({ jump: true }, 0.6, (c) => ((top = Math.min(top, c.y)), false));
    expect(top).toBeCloseTo(7, 2);
    expect(r.c.grounded).toBe(true);
  });
});

describe('slopes', () => {
  it('stands without creeping, and walks both ways, up to the angle it can stand on', () => {
    for (const angle of [5, 20, 35, 45, STAND_ANGLE]) {
      const w = world(60, 40, [box(0, 30, 60, 10), ramp(angle)]);
      const r = new Run(w, 25, 30 - 5 * Math.tan((angle * Math.PI) / 180) - 0.5).settle();
      const { x, y } = r.c;
      expect(r.c.grounded, `${angle}`).toBe(true);
      r.hold({}, 3);
      expect([r.c.x, r.c.y], `${angle}`).toEqual([x, y]);
      r.hold({ move: 1 }, 0.4);
      expect(r.c.x, `${angle}`).toBeGreaterThan(x + 0.5);
      r.hold({ move: -1 }, 3);
      expect(r.c.y, `${angle}`).toBeCloseTo(30, 1);
    }
  });

  it('slides down anything steeper, and cannot walk up it', () => {
    for (const angle of [52, 60, 75, 85]) {
      const w = world(60, 60, [box(0, 30, 60, 30), ramp(angle, 2)]);
      const r = new Run(w, 21, 30 - 1.4 * Math.tan((angle * Math.PI) / 180) - 0.8);
      // Down the steepest it slides slowly, as down a wall.
      r.hold({ move: 1 }, 8);
      expect(r.c.y, `${angle}`).toBeGreaterThan(29);
      expect(r.c.x, `${angle}`).toBeLessThan(20.6);
    }
  });

  it('gains speed as it slides', () => {
    const w = world(60, 60, [box(0, 50, 60, 10), shape([[20, 50], [30, 50], [30, 50 - 10 * Math.tan(Math.PI / 3)]])]);
    const r = new Run(w, 28, 34);
    r.hold({}, 0.3);
    const early = Math.hypot(r.c.vx, r.c.vy);
    r.hold({}, 0.3);
    expect(Math.hypot(r.c.vx, r.c.vy)).toBeGreaterThan(early + 5);
  });

  it('is faster downhill than uphill', () => {
    const hill = world(200, 60, [shape([[0, 60], [90, 20], [180, 60]])]);
    const speed = (x: number, move: number) => {
      const r = new Run(hill, x, 0);
      r.hold({}, 1.6);
      r.hold({ move }, 1);
      return Math.hypot(r.c.vx, r.c.vy);
    };
    expect(speed(50, 1)).toBeLessThan(walkSpeed);
    expect(speed(110, 1)).toBeGreaterThan(walkSpeed);
  });

  it('running off the top of a ramp launches it; walking follows the ground', () => {
    // Up a ramp, over the top and along the flat.
    for (const angle of [20, 30, 45]) {
      const h = 10 * Math.tan((angle * Math.PI) / 180);
      const w = world(100, 40, [box(0, 30, 100, 10), shape([[20, 30], [30, 30 - h], [80, 30 - h], [80, 30]])]);
      const highest = (run: boolean) => {
        const r = new Run(w, 10, 30).settle();
        let top = 99;
        let air = 0;
        r.hold({ move: 1, run }, 8, (c) => ((top = Math.min(top, c.y)), (air += c.grounded ? 0 : 1), c.x > 60));
        return { over: 30 - h - top, air };
      };
      expect(highest(true).over, `${angle}`).toBeGreaterThan(0.05);
      expect(highest(false), `${angle}`).toMatchObject({ air: 0 });
      expect(highest(false).over, `${angle}`).toBeLessThan(0.01);
    }
  });

  it('jumping while running uphill goes higher than from the flat', () => {
    const w = world(100, 60, [box(0, 50, 100, 10), shape([[20, 50], [60, 20], [60, 50]])]);
    const r = new Run(w, 15, 50).settle();
    r.hold({ move: 1, run: true }, 3, (c) => c.x > 30);
    const from = r.c.y;
    let top = 99;
    r.hold({ move: 1, run: true, jump: true }, 1, (c) => ((top = Math.min(top, c.y)), false));
    expect(from - top).toBeGreaterThan(jumpHeight + 1);
  });

  it('can always jump out of a steep V', () => {
    const w = world(40, 40, [shape([[0, 10], [20, 38], [40, 10], [40, 40], [0, 40]])]);
    const r = new Run(w, 18, 20);
    r.hold({}, 3);
    const low = r.c.y;
    r.hold({ jump: true }, 0.3);
    expect(r.c.y).toBeLessThan(low - 1);
  });
});

describe('thin platforms', () => {
  const w = world(40, 30, [box(0, 28, 40, 2), platform(10, 25, 6), platform(10, 22, 6)]);

  it('are passed from below and landed on from above', () => {
    const r = new Run(w, 13, 28).settle();
    r.hold({ jump: true }, 1);
    expect(r.c.y).toBe(25);
    r.hold({}, 0.1);
    r.hold({ jump: true }, 1);
    expect(r.c.y).toBe(22);
  });

  it('down lets go of them', () => {
    const r = new Run(w, 13, 22).settle();
    expect(r.c.y).toBe(22);
    r.hold({ down: true }, 0.05);
    r.hold({}, 1);
    expect(r.c.y).toBe(25);
    r.hold({ down: true }, 1);
    expect(r.c.y).toBeCloseTo(28, 2);
  });

  it('do not stop it from the side, and carry on from a floor at the same height', () => {
    const r = new Run(w, 5, 28).settle();
    r.hold({ move: 1 }, 2);
    expect(r.c.x).toBeGreaterThan(14);
    const bridge = new Run(world(40, 30, [box(0, 20, 10, 10), platform(10, 20, 10), box(20, 20, 20, 10)]), 5, 20).settle();
    for (let i = 0; i < 300; i++) {
      bridge.hold({ move: 1, run: true }, 1 / 120);
      expect(bridge.c.y).toBeCloseTo(20, 1);
    }
    expect(bridge.c.x).toBeGreaterThan(25);
  });
});

describe('kill floors', () => {
  it('end the run on touch, but not on a near miss', () => {
    const w = world(40, 30, [box(0, 28, 40, 2), box(20, 27, 2, 1, 'kill')]);
    const into = new Run(w, 10, 28).settle();
    into.hold({ move: 1 }, 3);
    expect(into.dead).toBe(true);
    const near = new Run(w, 20 - BODY.radius + 0.05, 28);
    near.hold({}, 1);
    expect(near.dead).toBe(false);
  });

  it('kill when set level with the floor, walking or running', () => {
    for (const run of [false, true]) {
      const r = new Run(world(60, 30, [box(0, 28, 30, 2), box(30, 28, 2, 2, 'kill'), box(32, 28, 28, 2)]), 10, 28).settle();
      r.hold({ move: 1, run }, 5);
      expect(r.dead, `run ${run}`).toBe(true);
    }
  });
});

describe('finding a place to be', () => {
  it('a spot in the ground moves on to it, and never into a kill floor', () => {
    const w = world(40, 30, [box(0, 20, 40, 10), box(18, 19.5, 6, 0.5, 'kill')]);
    const on = nearestFit(w, BODY, { x: 8, y: 20.4 })!;
    expect(on.x).toBeCloseTo(8, 1);
    expect(on.y).toBeLessThanOrEqual(20.001);
    const safe = standingFit(w, BODY, { x: 21, y: 25 })!;
    expect(fits(w, BODY, safe.x, safe.y)).toBe(true);
  });

  it('there may be nowhere', () => {
    expect(nearestFit(world(10, 10, [box(0, 0, 10, 10)]), BODY, { x: 5, y: 5 })).toBeNull();
    expect(nearestFit(world(10, 1, []), BODY, { x: 5, y: 1 })).toBeNull();
  });
});

describe('any level, any controls', () => {
  /** A room full of random freehand blobs, slopes, tiles and platforms. */
  function randomWorld(seed: number) {
    const r = rng(seed);
    const pieces = Array.from({ length: 26 }, () => {
      const [x, y] = [r.next() * 56, r.next() * 36];
      const kind = r.int(0, 4);
      if (kind === 0) return box(r.int(0, 56), r.int(4, 36), r.int(1, 9), r.int(1, 4));
      if (kind === 1) return platform(x, y, 2 + r.next() * 6);
      if (kind === 2) return shape([[x, y], [x + r.next() * 9, y + r.next() * 6], [x - r.next() * 5, y + 1 + r.next() * 6]]);
      // Thin ground, to be passed through if anything can be.
      if (kind === 3) return box(x, y, r.bool() ? 0.08 : 6, 0.08 + r.next() * 0.1);
      const n = r.int(5, 14);
      const size = 1 + r.next() * 4;
      return shape(Array.from({ length: n }, (_, i) => {
        const [a, q] = [(i / n) * Math.PI * 2, size * (0.6 + r.next() * 0.4)];
        return [x + Math.cos(a) * q, y + Math.sin(a) * q, r.bool(0.7) ? 1 : 0];
      }));
    });
    return { w: world(60, 40, [box(0, 38, 60, 2), ...pieces]), r };
  }

  it('it never enters the ground, leaves the room or gets stuck, whatever its size', { timeout: 60_000 }, () => {
    let still = 0;
    let runs = 0;
    for (let seed = 1; seed <= 400; seed++) {
      const { w, r } = randomWorld(seed);
      const body = bodyOf(r.pick([0.5, 1, 2, 2, 2, 3]));
      const spot = nearestFit(w, body, { x: r.next() * 60, y: r.next() * 38 });
      if (!spot) continue;
      const run = new Run(w, spot.x, spot.y, body);
      for (let i = 0; i < 60; i++) {
        const input = { move: r.pick([-1, -0.4, 0, 1, 1]), run: r.bool(), jump: r.bool(0.4), down: r.bool(0.1) };
        const was = { ...run.c };
        run.hold(input, 0.1 + r.next() * 0.3, (c) => {
          const p = { x: c.x, y: c.y - body.height / 2 };
          if (!w.isOpen(p) || run.inGround > 0.0041) throw new Error(`seed ${seed}: at ${c.x}, ${c.y}, ${run.inGround} deep`);
          return false;
        });
        // Hanging in the air with nothing happening would be stuck.
        if (!run.c.grounded && run.c.x === was.x && run.c.y === was.y && input.move === 0) still++;
      }
      runs++;
    }
    expect(runs).toBeGreaterThan(350);
    expect(still).toBe(0);
  });

  it('the same controls give the same run', () => {
    const go = () => {
      const { w } = randomWorld(7);
      const r = rng(99);
      const at = nearestFit(w, BODY, { x: 30, y: 20 })!;
      const run = new Run(w, at.x, at.y);
      for (let i = 0; i < 40; i++) run.hold({ move: r.pick([-1, 1]), run: r.bool(), jump: r.bool() }, 0.2);
      return run.c;
    };
    expect(go()).toEqual(go());
  });
});

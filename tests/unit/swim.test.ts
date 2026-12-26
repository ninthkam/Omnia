import { describe, expect, it } from 'vitest';
import { CHARACTER_NUMBERS } from '../../src/model/characters';
import { bodyOf } from '../../src/play/body';
import { LAST_BREATH, type Controls } from '../../src/play/character';
import type { Moves } from '../../src/play/profile';
import { BODY, box, MOVES, platform, Run, shape, world } from './helpers/play';
import { rng } from './helpers/rng';

/** Never out of air, so distances can be measured. */
const FRESH: Moves = { ...MOVES, stamina: null };
const DRY: Moves = { ...FRESH, canSwim: false };
const TOP = 40;
const FLOOR = 80;
/** A pool from x = 20 to 60, with its surface a tile below the ground on both sides. */
const pool = (elements: Parameters<typeof world>[2] = [], top = TOP) => world(80, 100, [box(0, 39, 20, 61), box(60, 39, 20, 61), box(20, FLOOR, 40, 20), box(20, top, 40, FLOOR - top, 'water'), ...elements]);
const swimmer = (moves = FRESH, y = 60, w = pool(), body = BODY) => new Run(w, 40, y, body, moves);
const range = (key: keyof typeof CHARACTER_NUMBERS) => [CHARACTER_NUMBERS[key].min, CHARACTER_NUMBERS[key].start, CHARACTER_NUMBERS[key].max];

describe('swimming', () => {
  it('goes any way at the speed that is set', () => {
    for (const swimSpeed of range('swimSpeed')) {
      for (const [input, x, y] of [[{ move: 1 }, 1, null], [{ down: true }, 0, 1], [{ up: true }, 0, -1], [{ jump: true }, 0, -1], [{ move: -1, down: true }, -Math.SQRT1_2, Math.SQRT1_2], [{ move: 0.5, tilt: -0.5 }, 0.5, 0.5]] as [Partial<Controls>, number, number | null][]) {
        const r = swimmer({ ...FRESH, swimSpeed });
        r.hold(input, swimSpeed > 20 ? 0.4 : 0.8);
        expect(r.c.vx, `${swimSpeed}`).toBeCloseTo(x * swimSpeed, swimSpeed > 20 ? -1 : 1);
        if (y !== null) expect(r.c.vy, `${swimSpeed}`).toBeCloseTo(y * swimSpeed, swimSpeed > 20 ? -1 : 1);
        expect(r.c.pose).toBe('swim');
      }
    }
  });

  it('floats, hangs still or sinks when nothing is held', () => {
    for (const buoyancy of [...range('buoyancy'), 0]) {
      const r = swimmer({ ...FRESH, buoyancy });
      r.hold({}, 1);
      const y = r.c.y;
      r.hold({}, 1);
      expect(y - r.c.y, `${buoyancy}`).toBeCloseTo(buoyancy, 1);
      r.hold({}, 60);
      if (buoyancy < 0) expect(r.c.y).toBeCloseTo(FLOOR, 1);
    }
  });

  it('rests at the surface with its head out, without bobbing', () => {
    for (const height of [1, 2, 3]) for (const input of [{}, { up: true }, { tilt: 1 }]) {
      const body = bodyOf(height);
      const r = swimmer(FRESH, 45, pool(), body);
      r.hold(input, 8);
      const y = r.c.y;
      expect(y - TOP).toBeCloseTo(height * 0.72, 1);
      r.hold(input, 1, (c) => {
        expect(c.under).toBe(false);
        return false;
      });
      expect(r.c.y).toBeCloseTo(y, 3);
    }
  });

  it('leaps out as high as a jump, on to the side, and keeps the second jump for the air', () => {
    for (const jumpHeight of range('jumpHeight')) {
      const r = new Run(pool(), 40, 45, BODY, { ...FRESH, jumpHeight, canDoubleJump: true });
      r.hold({}, 8);
      const from = r.c.y;
      let top = from;
      r.hold({ jump: true }, 1.5, (c) => {
        top = Math.min(top, c.y);
        expect(c.doubled).toBe(false);
        return c.vy > 0 && !c.leaping;
      });
      expect(from - top, `${jumpHeight}`).toBeGreaterThan(jumpHeight - 0.1);
      expect(from - top, `${jumpHeight}`).toBeLessThan(jumpHeight + 0.1);
    }
    const out = new Run(pool(), 58, 45, BODY, FRESH);
    out.hold({ move: 1 }, 4);
    out.hold({ move: 1, jump: true }, 1);
    expect(out.c).toMatchObject({ grounded: true, wet: false });
    expect(out.c.y).toBeCloseTo(39, 1);
  });

  it('does not leap from deep down, nor under a ceiling', () => {
    const deep = swimmer();
    deep.hold({ jump: true }, 0.2);
    expect(deep.c.leaping).toBe(false);
    const w = pool([box(30, 30, 20, 14)]);
    const under = swimmer(FRESH, 60, w);
    under.hold({ jump: true }, 6);
    under.hold({}, 0.1);
    under.hold({ jump: true }, 0.1);
    expect(under.c).toMatchObject({ leaping: false, under: true });
  });

  it('swims ashore up a slope at any speed, and back in', () => {
    const shore = world(80, 100, [box(0, FLOOR, 80, 20), box(0, TOP, 80, 40, 'water'), shape([[30, 80], [70, 38], [80, 38], [80, 80]])]);
    for (const swimSpeed of range('swimSpeed')) {
      const r = new Run(shore, 60, 46, BODY, { ...FRESH, swimSpeed });
      expect(r.hold({ move: 1 }, 25, (c) => c.x > 72 && c.grounded), `${swimSpeed}`).toBe(true);
      expect(r.hold({ move: -1 }, 10, (c) => c.pose === 'swim'), `${swimSpeed}`).toBe(true);
    }
  });

  it('is carried deeper by a faster fall, and is not hurt by it', () => {
    const dive = (from: number) => {
      const r = new Run(pool(), 40, from, BODY, { ...FRESH, buoyancy: 0, fall: { safe: 1, deadly: 3 } });
      r.hold({}, 4);
      expect(r.c.health).toBe(1);
      return r.c.y;
    };
    expect(dive(20)).toBeGreaterThan(dive(35) + 1);
  });

  it('a puddle is only ground: it runs through it, and a fall into it still hurts', () => {
    const w = pool([], FLOOR - 0.9);
    const r = new Run(w, 40, 60, BODY, { ...FRESH, fall: { safe: 5, deadly: 40 } });
    r.hold({}, 3);
    expect(r.c).toMatchObject({ wet: false, grounded: true });
    expect(r.c.health).toBeLessThan(0.8);
    r.hold({ move: 1, run: true }, 1);
    expect(r.c.vx).toBeCloseTo(12, 1);
  });

  it('does not wall jump, dash or glide, which wait for the air', () => {
    const r = new Run(pool(), 59.4, 60, BODY, { ...FRESH, canDash: true, canGlide: true });
    r.hold({ move: 1, jump: true, dash: true }, 0.2);
    expect(r.c).toMatchObject({ dash: 0, lock: 0, pose: 'swim' });
    // Water gives back what landing does.
    expect(r.c).toMatchObject({ doubled: false, dashed: false });
  });

  it('counts water only where nothing is drawn over it, and kill floors still kill', () => {
    const w = pool([box(30, 60, 20, 5), box(20, 70, 40, 1, 'kill')]);
    const r = swimmer(FRESH, 58, w);
    r.hold({ down: true }, 1);
    expect(r.c.y).toBeCloseTo(60, 1);
    r.hold({ down: true, move: 1 }, 6);
    expect(r.dead).toBe(true);
  });

  it('climbs under water, and stands on thin platforms until down is held', () => {
    const w = pool([box(58, 50, 2, 30, 'climbable'), platform(30, 65, 20)]);
    const climber = new Run(w, 57.5, 70, BODY, FRESH);
    climber.hold({ grab: true, move: 1 }, 0.3);
    expect(climber.c.hold).toBe(1);
    climber.hold({ grab: true, up: true }, 1);
    expect(climber.c.pose).toBe('climb');
    const r = swimmer({ ...FRESH, buoyancy: -4 }, 60, w);
    r.hold({}, 4);
    expect(r.c.y).toBeCloseTo(65, 2);
    r.hold({ down: true }, 1);
    expect(r.c.y).toBeGreaterThan(67);
  });
});

describe('without Swim', () => {
  it('sinks slowly, walks at half speed and jumps half as high', () => {
    const r = swimmer(DRY, 50);
    r.hold({}, 3);
    expect(r.c.vy).toBeCloseTo(4, 1);
    r.hold({}, 8);
    expect(r.c).toMatchObject({ grounded: true, under: true });
    const from = r.c.x;
    r.hold({ move: 1 }, 0.5);
    r.hold({ move: 1 }, 1);
    expect(r.c.vx).toBeCloseTo(3, 1);
    expect(r.c.x).toBeGreaterThan(from);
    r.hold({ move: 1, run: true }, 1);
    expect(r.c.vx).toBeCloseTo(6, 1);
    r.hold({}, 1);
    let top = FLOOR;
    r.hold({ jump: true }, 3, (c) => {
      top = Math.min(top, c.y);
      return false;
    });
    expect(FLOOR - top).toBeCloseTo(2, 1);
  });

  it('cannot get out of deep water, nor jump again on the way down', () => {
    const r = swimmer({ ...DRY, canDoubleJump: true });
    const next = rng(4);
    r.hold({}, 8);
    for (let i = 0; i < 300; i++) r.hold({ move: next.pick([-1, 0, 1]), jump: next.bool(), run: next.bool() }, 0.1, (c) => {
      expect(c.y).toBeGreaterThan(TOP + 30);
      return false;
    });
  });
});

describe('air', () => {
  const under = pool([box(20, 38, 40, 10)]);

  it('lasts about 10 seconds, then a last breath', () => {
    const r = swimmer({ ...MOVES, buoyancy: 0 }, 60, under);
    expect(r.hold({}, 20, (c) => c.stamina === 0)).toBe(true);
    expect(r.ticks / 120).toBeCloseTo(10, 1);
    r.hold({}, 5);
    expect(r.dead).toBe(true);
    expect(r.ticks / 120).toBeCloseTo(10 + LAST_BREATH, 1);
  });

  it('follows its setting, whatever the character does, and never runs out at 0 or with infinite stamina', () => {
    const w = pool([box(20, 38, 40, 10), box(58, 48, 2, 32, 'climbable')]);
    for (const air of [20, 100]) for (const input of [{}, { move: -1 }, { grab: true, move: 1, up: true }]) {
      const r = new Run(w, 57.5, 75, BODY, { ...MOVES, stamina: { ...MOVES.stamina!, air } });
      r.hold(input, 20, (c) => c.stamina === 0);
      expect(r.ticks / 120, `${air}`).toBeCloseTo(100 / air, 1);
    }
    for (const moves of [FRESH, { ...MOVES, stamina: { ...MOVES.stamina!, air: 0 } }]) {
      const r = swimmer(moves, 60, under);
      r.hold({}, 60);
      expect(r).toMatchObject({ dead: false, c: { stamina: 1 } });
    }
  });

  it('comes back with the head out: at the surface, and in a pocket of air', () => {
    // A cave of air, closed off by rock above.
    const w = world(80, 100, [box(0, FLOOR, 80, 20), box(0, 30, 80, 10), box(0, 44, 80, 36, 'water')]);
    for (const [place, x, y] of [[pool(), 40, 60], [w, 40, 60]] as const) {
      const r = new Run(place, x, y, BODY, MOVES);
      r.hold({ down: true }, 4);
      const low = r.c.stamina;
      expect(low).toBeLessThan(0.7);
      r.hold({ up: true }, 12);
      expect(r.c).toMatchObject({ under: false, stamina: 1 });
    }
  });

  it('is what is left after a sprint, and coming up in time saves it', () => {
    const r = swimmer(MOVES, 42);
    r.c.stamina = 0.01;
    r.c.tired = true;
    r.hold({ down: true }, 0.4);
    expect(r.c.drowning).toBeGreaterThan(0.2);
    r.hold({ up: true }, 3);
    expect(r).toMatchObject({ dead: false, c: { drowning: 0 } });
    expect(r.c.stamina).toBeGreaterThan(0.3);
  });

  it('is not used by a head above water, and drowns those who cannot swim', () => {
    const r = swimmer({ ...MOVES, canSwim: false }, 60);
    r.hold({ move: 1 }, 20);
    expect(r.dead).toBe(true);
    const wade = new Run(pool([], FLOOR - 1.4), 40, FLOOR, BODY, { ...MOVES, canSwim: false });
    wade.hold({ move: 1 }, 20);
    expect(wade).toMatchObject({ dead: false, c: { wet: true, stamina: 1 } });
  });
});

describe('any swim at all', () => {
  it('never enters ground, leaves the room or gets stuck, in tiled and freehand pools', { timeout: 60_000 }, () => {
    const caves = [
      pool([box(30, 50, 6, 4), box(38, 44, 3, 20), platform(42, 56, 8), box(44, 60, 16, 3), box(20, 66, 10, 2)]),
      world(80, 60, [
        box(0, 20, 80, 40, 'water'),
        shape([[0, 60], [0, 30, 1], [12, 38, 1], [20, 50, 1], [34, 44, 1], [46, 56, 1], [60, 40, 1], [72, 48, 1], [80, 26], [80, 60]]),
        shape([[26, 18, 1], [38, 16, 1], [44, 26, 1], [34, 34, 1], [24, 28, 1]]),
        shape([[50, 24, 1], [58, 22, 1], [62, 30, 1], [54, 34, 1]]),
      ]),
    ];
    for (const w of caves) for (const canSwim of [true, false]) for (let seed = 0; seed < 12; seed++) {
      const next = rng(seed * 7 + 1);
      const height = next.pick([1, 2, 3]);
      const r = new Run(w, 40, 15, bodyOf(height), { ...FRESH, canSwim, canDoubleJump: next.bool(), canDash: next.bool(), swimSpeed: next.pick([2, 7, 30]), buoyancy: next.pick([-8, 0, 1.5, 8]) });
      if (r.inGround > 0.01) continue;
      for (let i = 0; i < 250; i++) {
        r.hold({ move: next.pick([-1, 0, 0.4, 1]), up: next.bool(), down: next.bool(), jump: next.bool(), run: next.bool(), dash: next.bool(), tilt: next.pick([0, 0, 0.5, -1]) }, 0.12, (c) => {
          if (r.inGround > 0.02 || c.x < 0 || c.x > w.bounds.x1 || c.y < 0 || c.y > w.bounds.y1 + 0.02 || !Number.isFinite(c.vx + c.vy)) throw new Error(`seed ${seed}: ${JSON.stringify(c)}`);
          return false;
        });
      }
      if (!canSwim) continue;
      // Wherever it got to, it can still move.
      const [x, y] = [r.c.x, r.c.y];
      let far = 0;
      for (const input of [{ move: 1 }, { move: -1 }, { jump: true, move: 1 }, { down: true, move: -1 }]) r.hold(input, 1, (c) => {
        far = Math.max(far, Math.hypot(c.x - x, c.y - y));
        return false;
      });
      expect(far, `seed ${seed}`).toBeGreaterThan(0.5);
    }
  });
});

import { describe, expect, it } from 'vitest';
import { CHARACTER_NUMBERS, type CharacterNumber } from '../../src/model/characters';
import { bodyOf } from '../../src/play/body';
import { NO_CONTROLS, TICK, type Controls } from '../../src/play/character';
import type { Moves } from '../../src/play/profile';
import { rng } from './helpers/rng';
import { BODY, box, MOVES, platform, Run, shape, world } from './helpers/play';

const ALL: Moves = { ...MOVES, canDoubleJump: true, canDash: true, canGlide: true };
const over = (key: CharacterNumber): number[] => {
  const { min, max, start } = CHARACTER_NUMBERS[key];
  return [min, start, (min + max) / 2, max];
};
const FLOOR = 90;
/** A room 100 high with a floor at 90. The wall on the left is at x = 0. */
const hall = (elements: Parameters<typeof world>[2] = [], width = 120) => world(width, 100, [box(0, FLOOR, width, 10), ...elements]);
const atWall = (y: number, moves: Moves, w = hall()) => new Run(w, BODY.radius + 0.001, y, BODY, moves);

describe('wall slide', () => {
  it('comes down at the speed that is set, only while holding towards the wall', () => {
    for (const slideSpeed of over('slideSpeed')) {
      const r = atWall(5, { ...MOVES, slideSpeed });
      r.hold({ move: -1 }, 1.5);
      expect(r.c.vy, `${slideSpeed}`).toBeCloseTo(slideSpeed, 3);
      expect(r.c.pose).toBe('slide');
      r.hold({}, 0.2);
      expect(r.c.vy).toBeGreaterThan(slideSpeed + 1);
      expect(r.c.pose).toBeNull();
    }
    const off = atWall(5, { ...MOVES, canWallSlide: false });
    off.hold({ move: -1 }, 1);
    expect(off.c.vy).toBeGreaterThan(20);
    const down = atWall(5, MOVES);
    down.hold({ move: -1, down: true }, 1);
    expect(down.c.vy).toBeGreaterThan(20);
  });

  it('works on steep ground and tiles alike, but not on slopes', () => {
    const slides = (w: ReturnType<typeof world>, x: number, y: number) => {
      const r = new Run(w, x, y, BODY, MOVES);
      let seen = false;
      r.hold({ move: 1 }, 1.5, (c) => ((seen ||= c.pose === 'slide'), false));
      return seen;
    };
    const lean = (degrees: number) => hall([shape([[40, FLOOR], [40 + 40 / Math.tan((degrees * Math.PI) / 180), 50], [100, 50], [100, FLOOR]])]);
    expect(slides(lean(80), 41, 55)).toBe(true);
    expect(slides(lean(65), 41, 60)).toBe(false);
    expect(slides(hall(Array.from({ length: 30 }, (_, i) => box(50, 55 + i, 3, 1))), 48, 56)).toBe(true);
  });

  it('starts the fall again, so a long drop down a wall does no harm', () => {
    const hurt = { ...MOVES, fall: { safe: 8, deadly: 20 } };
    const slid = atWall(FLOOR - 60, hurt);
    slid.hold({ move: -1 }, 20, (c) => c.grounded);
    expect(slid.c.health).toBe(1);
    // Holding on only at the last moment is too late.
    const late = atWall(FLOOR - 60, hurt);
    late.hold({}, 10, (c) => c.y > FLOOR - 2);
    late.hold({ move: -1 }, 5, (c) => c.grounded);
    expect(late.dead).toBe(true);
  });
});

describe('wall jump', () => {
  it('goes as high as a jump and away from the wall, whatever the numbers', () => {
    for (const jumpHeight of [1, 4, 12]) for (const runSpeed of [6, 12, 30]) {
      const r = atWall(50, { ...MOVES, jumpHeight, runSpeed, jumpDistance: 12 });
      r.hold({ move: -1 }, 0.3);
      const from = r.c.y;
      r.hold({ move: -1, jump: true }, TICK);
      expect(r.c.vx).toBeGreaterThan(4);
      let top = from;
      r.hold({ jump: true }, 10, (c) => ((top = Math.min(top, c.y)), c.vy > 0));
      expect(Math.abs(from - top - jumpHeight)).toBeLessThan(jumpHeight * 0.03 + 0.05);
    }
  });

  it('needs its switch and a wall, and still counts just after letting go of one', () => {
    const off = atWall(50, { ...MOVES, canWallJump: false });
    off.hold({ move: -1 }, 0.3);
    off.hold({ jump: true }, 0.1);
    expect(off.c.vy).toBeGreaterThan(0);
    const open = new Run(hall(), 60, 50, BODY, MOVES);
    open.hold({ jump: true }, 0.1);
    expect(open.c.vy).toBeGreaterThan(0);
    for (const [wait, jumps] of [[0.05, true], [0.2, false]] as const) {
      const r = atWall(50, MOVES);
      r.hold({ move: -1 }, 0.3);
      r.hold({ move: 1 }, wait + 0.06);
      r.hold({ move: 1, jump: true }, 2 * TICK);
      expect(r.c.vy < 0, `${wait}`).toBe(jumps);
    }
  });

  it('climbs between two facing walls', () => {
    for (const gap of [1, 2, 4, 6]) {
      const w = hall([box(0, 5, 20, 85), box(20 + gap, 5, 20, 85)]);
      const r = new Run(w, 20 + gap / 2, FLOOR, BODY, MOVES).settle();
      let side: 1 | -1 = 1;
      for (let i = 0; i < 200 && r.c.y > 30; i++) {
        r.hold({ move: side, run: true, jump: true }, 2, (c) => c.wallTime > 0 && (gap === 1 ? c.vy > -4 : c.wallSide === side));
        r.hold({ move: side, run: true }, TICK);
        side = side === 1 ? -1 : 1;
      }
      expect(r.c.y, `${gap}`).toBeLessThan(31);
    }
  });

  it('one wall alone cannot be climbed, with any mix of moves', { timeout: 60_000 }, () => {
    const r = rng(77);
    const w = hall();
    // From the ground: a jump, the second jump and one jump off the wall.
    const limit = ALL.jumpHeight * 2 + ALL.doubleJumpHeight;
    let best = 0;
    for (let go = 0; go < 400; go++) {
      const run = new Run(w, 3, FLOOR, BODY, ALL).settle();
      const greedy = r.next();
      let input: Controls = NO_CONTROLS;
      for (let i = 0; i < 70; i++) {
        const back = r.next() < 0.75 ? -1 : r.pick([0, 1]);
        const near = run.c.wallTime > 0;
        // Jumps when it is back at the wall, or near the top of a jump; dashes back when it can.
        input = { ...NO_CONTROLS, move: back, run: true, down: false, jump: near || run.c.vy > -3 ? r.next() < 0.5 + greedy / 2 : input.jump, dash: back === -1 && !near && r.next() < 0.5 };
        run.hold(input, r.pick([1, 3, 6, 12]) * TICK);
        best = Math.max(best, FLOOR - run.c.y);
        run.hold({ ...input, jump: r.bool() && input.jump, dash: false }, TICK);
        if (run.c.x > 40) break;
      }
    }
    expect(best).toBeLessThan(limit + 0.3);
    // The attempt is a real one: it does get off the wall higher than from the ground.
    expect(best).toBeGreaterThan(ALL.jumpHeight + ALL.doubleJumpHeight + 1);
  });
});

describe('double jump', () => {
  it('goes as high as it is set, once', () => {
    for (const doubleJumpHeight of over('doubleJumpHeight')) {
      const r = new Run(hall(), 60, FLOOR, BODY, { ...MOVES, canDoubleJump: true, doubleJumpHeight }).settle();
      r.hold({ jump: true }, 2, (c) => c.vy > 0);
      r.hold({}, 0.05);
      const from = r.c.y;
      let top = from;
      r.hold({ jump: true }, 5, (c) => ((top = Math.min(top, c.y)), c.vy > 0));
      expect(Math.abs(from - top - doubleJumpHeight), `${doubleJumpHeight}`).toBeLessThan(doubleJumpHeight * 0.03 + 0.05);
      r.hold({}, 0.05);
      r.hold({ jump: true }, 2 * TICK);
      expect(r.c.vy).toBeGreaterThan(0);
      r.hold({}, 10, (c) => c.grounded);
      r.hold({ jump: true }, 0.05);
      r.hold({}, 0.05);
      r.hold({ jump: true }, 2 * TICK);
      expect(r.c.doubled).toBe(true);
    }
  });

  it('comes back at a facing wall, not at the same one, and needs Jump', () => {
    const w = hall([box(0, 5, 20, 80), box(26, 5, 20, 80)]);
    const r = new Run(w, 20 + BODY.radius, 40, BODY, { ...MOVES, canDoubleJump: true, canWallJump: false });
    r.hold({ move: -1 }, 0.1);
    r.hold({ jump: true }, 0.05);
    expect(r.c.doubled).toBe(true);
    r.hold({ move: -1 }, 1);
    expect(r.c).toMatchObject({ doubled: true, wallSide: -1 });
    r.hold({ move: 1 }, 1.5, (c) => c.wallSide === 1);
    expect(r.c.doubled).toBe(false);
  });

  it('counts a fall from its own top', () => {
    const r = new Run(hall(), 60, FLOOR - 14, BODY, { ...ALL, canGlide: false, fall: { safe: 8, deadly: 20 } });
    r.hold({}, 5, (c) => c.y > FLOOR - 4);
    r.hold({ jump: true }, 0.4);
    r.hold({}, 5, (c) => c.grounded);
    expect(r.c.health).toBeLessThan(0.55);
  });
});

describe('dash', () => {
  it('goes exactly as far as it is set, without falling, in the air', () => {
    for (const dashLength of over('dashLength')) {
      const r = new Run(hall(), 60, 40, BODY, { ...MOVES, canDash: true, dashLength });
      const { x, y } = r.c;
      r.hold({ dash: true }, 3, (c) => c.dash === 0);
      expect(r.c.x - x, `${dashLength}`).toBeCloseTo(dashLength, 3);
      expect(r.c.y).toBeCloseTo(y, 6);
      expect(r.c.vx).toBe(0);
      // Holding the button does not dash again, and there is only one until it lands.
      r.hold({}, 0.4);
      r.hold({ dash: true }, 0.2);
      expect(r.c.x - x).toBeCloseTo(dashLength, 3);
      r.hold({}, 10, (c) => c.grounded);
      r.hold({}, 0.2);
      r.hold({ dash: true }, TICK);
      expect(r.c.dash).toBeGreaterThan(0);
    }
  });

  it('goes as far on the ground, over the joins of tiles and up a slope, and carries on off an edge', () => {
    const tiles = world(120, 100, Array.from({ length: 120 }, (_, i) => box(i, FLOOR, 1, 10)));
    const flat = new Run(tiles, 40, FLOOR, BODY, { ...MOVES, canDash: true }).settle();
    const x = flat.c.x;
    flat.hold({ dash: true }, 1, (c) => c.dash === 0);
    expect(flat.c.x - x).toBeCloseTo(5, 1);
    const edge = new Run(world(120, 100, [box(0, 50, 42, 50)]), 40, 50, BODY, { ...MOVES, canDash: true }).settle();
    edge.hold({ dash: true }, 1, (c) => c.dash === 0);
    expect(edge.c.x).toBeCloseTo(45, 1);
    expect(edge.c.y).toBeCloseTo(50, 1);
    const up = new Run(hall([shape([[50, FLOOR], [70, FLOOR - 10], [70, FLOOR]])]), 48, FLOOR, BODY, { ...MOVES, canDash: true, dashLength: 10 }).settle();
    up.hold({ dash: true }, 1, (c) => c.dash === 0);
    expect(up.c.grounded).toBe(true);
    expect(up.c.y).toBeLessThan(FLOOR - 2);
  });

  it('stops at a wall, leaves one it slides on, keeps running speed, and a jump ends it', () => {
    const stop = new Run(hall([box(63, 5, 5, 85)]), 60, 40, BODY, { ...MOVES, canDash: true });
    stop.hold({ dash: true }, 0.2);
    expect(stop.c).toMatchObject({ dash: 0, vx: 0 });
    expect(stop.inGround).toBeLessThan(0.01);
    const away = atWall(40, { ...MOVES, canDash: true });
    away.hold({ move: -1 }, 0.3);
    away.hold({ move: -1, dash: true }, 0.1);
    expect(away.c.x).toBeGreaterThan(2);
    const running = new Run(hall(), 20, FLOOR, BODY, { ...MOVES, canDash: true }).settle();
    running.hold({ move: 1, run: true }, 1);
    running.hold({ move: 1, run: true, dash: true }, 1, (c) => c.dash === 0);
    expect(running.c.vx).toBeCloseTo(MOVES.runSpeed, 3);
    const jump = new Run(hall(), 20, FLOOR, BODY, { ...MOVES, canDash: true }).settle();
    jump.hold({ dash: true }, 4 * TICK);
    jump.hold({ dash: true, jump: true }, TICK);
    expect(jump.c).toMatchObject({ dash: 0, vx: 0 });
    expect(jump.c.vy).toBeLessThan(-10);
  });

  it('still dies on a kill floor', () => {
    const r = new Run(hall([box(62, 30, 2, 20, 'kill')]), 60, 40, BODY, { ...MOVES, canDash: true });
    r.hold({ dash: true }, 1);
    expect(r.dead).toBe(true);
  });
});

describe('glide', () => {
  it('floats at the speed that is set, while a press in the air is held', () => {
    for (const glideSpeed of over('glideSpeed')) {
      const r = new Run(hall(), 60, 5, BODY, { ...MOVES, canGlide: true, glideSpeed });
      r.hold({}, 0.3);
      r.hold({ jump: true }, 1);
      expect(r.c.vy, `${glideSpeed}`).toBeCloseTo(glideSpeed, 3);
      expect(r.c.pose).toBe('glide');
      r.hold({}, 0.3);
      expect(r.c.vy).toBeGreaterThan(glideSpeed + 1);
    }
  });

  it('never changes a jump that is held, nor the jump distance', () => {
    const far = (moves: Moves) => {
      const r = new Run(hall(), 10, FLOOR, BODY, moves).settle();
      r.hold({ move: 1, run: true }, 1);
      r.hold({ move: 1, run: true, jump: true }, TICK);
      r.hold({ move: 1, run: true, jump: true }, 5, (c) => c.grounded);
      return r.c.x;
    };
    expect(far({ ...MOVES, canGlide: true })).toBe(far(MOVES));
  });

  it('follows a second jump that is held, and softens a long fall', () => {
    const r = new Run(hall(), 60, FLOOR, BODY, ALL).settle();
    r.hold({ jump: true }, 0.3);
    r.hold({}, 0.05);
    r.hold({ jump: true }, 5, (c) => c.pose === 'glide');
    expect(r.c.doubled).toBe(true);
    const fall = new Run(hall(), 60, FLOOR - 60, BODY, { ...MOVES, canGlide: true, fall: { safe: 8, deadly: 20 } });
    fall.hold({}, 1);
    fall.hold({ jump: true }, 40, (c) => c.grounded);
    expect(fall.c.health).toBe(1);
  });
});

it('with every move, at the ends of every slider, it never enters the ground, leaves the room or gets stuck', { timeout: 60_000 }, () => {
  const r = rng(404);
  const KEYS = Object.keys(CHARACTER_NUMBERS) as CharacterNumber[];
  const poses = new Set<string>();
  for (let level = 0; level < 80; level++) {
    const pieces = Array.from({ length: 14 }, () => {
      const [x, y, w, h] = [r.next() * 50, 4 + r.next() * 24, 1 + r.next() * 8, 1 + r.next() * 10];
      const kind = r.next() < 0.6 ? 'climbable' : undefined;
      return r.bool() ? box(x, y, w, h, kind) : shape([[x, y + h], [x + w / 2, y, 1], [x + w, y + h, 1]], kind);
    });
    const w = world(60, 32, [box(0, 30, 60, 2), ...pieces, platform(5, 12, 20)]);
    const ends = level < 30 ? {} : (Object.fromEntries(KEYS.map((k) => [k, r.bool() ? CHARACTER_NUMBERS[k].min : CHARACTER_NUMBERS[k].max])) as Partial<Moves>);
    const body = bodyOf(r.pick([1, 2, 3]));
    const at = { x: 1 + body.radius, y: 3 };
    if (!w.isOpen({ x: at.x, y: at.y - 0.5 })) continue;
    const go = new Run(w, at.x, at.y, body, { ...ALL, ...ends });
    if (go.inGround > 0.01) continue;
    for (let i = 0; i < 90; i++) {
      go.hold({ move: r.pick([-1, 0, 1]), run: r.bool(), jump: r.bool(), down: r.next() < 0.1, dash: r.next() < 0.3, grab: r.next() < 0.6, up: r.bool(), upJumps: r.bool() }, r.pick([0.02, 0.1, 0.15]));
      if (go.c.pose) poses.add(go.c.pose);
      expect(go.inGround).toBeLessThan(0.01);
      expect(go.c.x).toBeGreaterThan(0);
      expect(go.c.x).toBeLessThan(60);
      expect(go.c.y).toBeLessThan(32.01);
      expect(go.c.y).toBeGreaterThan(body.height - 0.01);
      expect(Number.isFinite(go.c.x + go.c.y + go.c.vx + go.c.vy)).toBe(true);
    }
  }
  expect([...poses].sort()).toEqual(['climb', 'dash', 'glide', 'slide']);
});

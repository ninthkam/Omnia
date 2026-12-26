import { describe, expect, it } from 'vitest';
import { CHARACTER_NUMBERS } from '../../src/model/characters';
import { bodyOf } from '../../src/play/body';
import { NO_CONTROLS, RESTED, TICK, type Controls } from '../../src/play/character';
import type { Moves } from '../../src/play/profile';
import { rng } from './helpers/rng';
import { BODY, box, MOVES, platform, Run, shape, world } from './helpers/play';

/** Never tires, so distances can be measured. */
const FRESH: Moves = { ...MOVES, stamina: null };
const FLOOR = 90;
const hall = (elements: Parameters<typeof world>[2] = []) => world(120, 100, [box(0, FLOOR, 120, 10), ...elements]);
const UP = { grab: true, up: true, upJumps: true };
const DOWN = { grab: true, down: true };
/** Beside a climbable pillar whose left side is at x = 60 and whose top is at `top`. */
const pillar = (top = 60, moves: Moves = FRESH, body = BODY) => new Run(hall([box(60, top, 6, FLOOR - top, 'climbable')]), 60 - body.radius - 0.01, FLOOR, body, moves).settle();

describe('holding on', () => {
  it('needs the button, the ability and climbable ground', () => {
    const height = (w: ReturnType<typeof world>, input: Partial<Controls>, moves = FRESH) => {
      const r = new Run(w, 60 - BODY.radius - 0.01, 70, BODY, moves);
      r.hold({ move: 1, ...input }, 0.5);
      return [r.c.y - 70, r.c.hold] as const;
    };
    const w = hall([box(60, 60, 6, 30, 'climbable')]);
    expect(height(w, { grab: true })).toEqual([0, 1]);
    for (const [y, hold] of [height(w, {}), height(w, { grab: true }, { ...FRESH, canClimb: false }), height(hall([box(60, 60, 6, 30)]), { grab: true })]) {
      expect(y).toBeGreaterThan(1);
      expect(hold).toBe(0);
    }
  });

  it('does nothing at all on a plain wall', () => {
    const play = (grab: boolean) => {
      const r = rng(8);
      const run = new Run(hall([box(60, 60, 6, 30), box(40, 70, 6, 5)]), 55, FLOOR, BODY, FRESH).settle();
      for (let i = 0; i < 200; i++) run.hold({ move: r.pick([-1, 0, 1]), jump: r.bool(), run: r.bool(), grab }, 0.1);
      return { ...run.c, letGo: false };
    };
    expect(play(true)).toEqual(play(false));
  });

  it('counts the ground that is drawn in front, and only inside the room', () => {
    const holds = (elements: Parameters<typeof world>[2], x = 60 - BODY.radius - 0.01) => {
      const r = new Run(hall(elements), x, 70, BODY, FRESH);
      r.hold({ grab: true, move: 1 }, 0.1);
      return r.c.hold !== 0;
    };
    expect(holds([box(60, 60, 6, 30), box(60, 60, 1, 30, 'climbable')])).toBe(true);
    expect(holds([box(60, 60, 6, 30, 'climbable'), box(60, 60, 2, 30, 'breakable')])).toBe(false);
    // A wall of the room: a strip along it, and one hidden behind it.
    const right = 120 - BODY.radius - 0.01;
    expect(holds([box(119, 60, 1, 30, 'climbable')], right - 1)).toBe(true);
    expect(holds([box(120, 60, 1, 30, 'climbable')], right)).toBe(false);
  });

  it('waits until a jump slows down, unless it climbs', () => {
    const r = pillar();
    r.hold({ jump: true, grab: true }, 0.1);
    expect(r.c.hold).toBe(0);
    r.hold({ jump: true, grab: true }, 1, (c) => c.hold !== 0);
    expect(FLOOR - r.c.y).toBeGreaterThan(3);
  });
});

describe('climbing', () => {
  it('goes up and down at the speed that is set, and holds still in between', () => {
    const { min, max, start } = CHARACTER_NUMBERS.climbSpeed;
    for (const climbSpeed of [min, start, max]) {
      const r = pillar(30, { ...FRESH, climbSpeed });
      r.hold(UP, 0.5);
      const from = r.c.y;
      r.hold(UP, 1);
      expect(from - r.c.y, `${climbSpeed}`).toBeCloseTo(climbSpeed, 2);
      expect(r.c.pose).toBe('climb');
      const at = r.c.y;
      r.hold({ grab: true }, 2);
      expect(r.c.y).toBe(at);
      r.hold(DOWN, 0.4);
      expect(r.c.y - at).toBeCloseTo(climbSpeed * 0.4, 2);
      r.hold({}, 0.3);
      expect(r.c.hold).toBe(0);
      expect(r.c.y - at).toBeGreaterThan(climbSpeed * 0.4 + 0.5);
    }
  });

  it('starts from the ground with up, and stands again at the bottom', () => {
    const r = pillar();
    r.hold({ grab: true }, 0.3);
    expect(r.c.grounded).toBe(true);
    r.hold(UP, 1);
    expect(r.c.hold).toBe(1);
    r.hold(DOWN, 3);
    expect(r.c).toMatchObject({ grounded: true, hold: 0 });
    expect(r.c.y).toBeCloseTo(FLOOR, 2);
  });

  it('up only jumps where there is nothing to climb', () => {
    const open = new Run(hall(), 30, FLOOR, BODY, FRESH).settle();
    open.hold(UP, 0.1);
    expect(open.c.vy).toBeLessThan(-10);
    // On a gamepad up never jumps.
    const pad = new Run(hall(), 30, FLOOR, BODY, FRESH).settle();
    pad.hold({ grab: true, up: true }, 0.1);
    expect(pad.c.grounded).toBe(true);
  });

  it('pulls itself up on to the ledge at the top, at every height, and does not jump there', () => {
    for (const height of [1, 2, 3]) for (const climbSpeed of [0.5, 4, 15]) {
      const body = bodyOf(height);
      const r = pillar(85, { ...FRESH, climbSpeed }, body);
      expect(r.hold(UP, 30, (c) => c.grounded), `${height} ${climbSpeed}`).toBe(true);
      expect(r.c.y).toBeCloseTo(85, 1);
      expect(r.c.x).toBeGreaterThan(60);
      r.hold(UP, 0.3);
      expect(r.c.grounded).toBe(true);
      expect(r.inGround).toBeLessThan(0.01);
    }
  });

  it('grabs a wall it is about to touch, though up was pressed a moment before', () => {
    for (const gap of [0.02, 0.08, 0.3, 1]) {
      const r = new Run(hall([box(60, 30, 6, 60, 'climbable')]), 60 - BODY.radius - gap, 60, BODY, FRESH);
      r.hold({ grab: true, move: 1 }, 0.05);
      r.hold({ ...UP, move: 1 }, 1);
      expect(r.c.hold, `${gap}`).toBe(1);
      expect(r.c.y, `${gap}`).toBeLessThan(60);
    }
  });

  it('stops where the climbable part does, up and down', () => {
    const w = hall([box(60, 30, 6, 60), box(60, 60, 1, 10, 'climbable')]);
    const r = new Run(w, 60 - BODY.radius - 0.01, 67, BODY, FRESH);
    r.hold(UP, 5);
    expect(r.c.hold).toBe(1);
    // The hands stay on it.
    expect(r.c.y - BODY.height * 0.65).toBeGreaterThan(59.5);
    expect(r.c.y - BODY.height * 0.65).toBeLessThan(60.5);
    r.hold(DOWN, 5);
    expect(r.c.hold).toBe(1);
    expect(r.c.y - BODY.height * 0.65).toBeGreaterThan(69.5);
    expect(r.c.y - BODY.height * 0.65).toBeLessThan(70.5);
  });

  it('stays put under a ceiling, and where there is no room or only spikes above', () => {
    for (const lid of [box(50, 58, 30, 1), box(60, 59.5, 6, 0.5, 'kill'), box(60, 58.5, 20, 0.7)]) {
      const r = new Run(hall([box(60, 60, 6, 30, 'climbable'), lid]), 60 - BODY.radius - 0.01, 70, BODY, FRESH);
      r.hold(UP, 6);
      expect(r.dead).toBe(false);
      expect(r.c.hold).toBe(1);
      expect(r.inGround).toBeLessThan(0.01);
    }
  });

  it('climbs steep ground, rounded rocks and a wall that leans over a little, right to the top', () => {
    const lean = (degrees: number) => shape([[60, FLOOR], [60 + 20 / Math.tan((degrees * Math.PI) / 180), 70], [90, 70], [90, FLOOR]], 'climbable');
    const rocks = {
      steep: lean(60),
      leaning: lean(80),
      over: lean(97),
      boulder: shape([[60, FLOOR], [59, 80, 1], [66, 72, 1], [74, 80, 1], [73, FLOOR]], 'climbable'),
      egg: shape([[61, FLOOR], [60, 84, 1], [61, 76, 1], [66, 72, 1], [72, 76, 1], [72, FLOOR]], 'climbable'),
    };
    for (const [name, rock] of Object.entries(rocks)) {
      const r = new Run(hall([rock]), 55, FLOOR, BODY, FRESH).settle();
      r.hold({ move: 1 }, 1.2);
      expect(r.hold(UP, 20, (c) => c.grounded && c.y < 78), name).toBe(true);
      expect(r.inGround, name).toBeLessThan(0.01);
    }
  });

  it('passes thin platforms on the way up, and lands on one when it lets go', () => {
    const r = new Run(hall([box(60, 60, 6, 30, 'climbable'), platform(55, 80, 5)]), 60 - BODY.radius - 0.01, FLOOR, BODY, FRESH).settle();
    r.hold(UP, 10, (c) => c.y < 79.99);
    r.hold({}, 0.3);
    expect(r.c).toMatchObject({ grounded: true, hold: 0 });
    expect(r.c.y).toBeCloseTo(80, 2);
    r.hold(UP, 1);
    expect(r.c.y).toBeLessThan(78);
  });
});

describe('jumping off', () => {
  const at = (moves: Moves) => {
    const r = pillar(30, moves);
    r.hold(UP, 5);
    return r;
  };
  it('kicks away with Wall jump, as high as a jump, even with up still held', () => {
    const r = at(FRESH);
    const from = r.c.y;
    r.hold({ ...UP, jump: true }, TICK);
    expect(r.c).toMatchObject({ hold: 0, facing: -1 });
    expect(r.c.vx).toBeLessThan(-8);
    let top = from;
    r.hold({ jump: true }, 3, (c) => ((top = Math.min(top, c.y)), c.vy > 0));
    expect(from - top).toBeCloseTo(FRESH.jumpHeight, 0);
  });

  it('lets go without it, until grab is pressed again', () => {
    const r = at({ ...FRESH, canWallJump: false });
    const { x } = r.c;
    r.hold({ grab: true, jump: true }, 0.3);
    expect(r.c.hold).toBe(0);
    expect(r.c.x).toBeCloseTo(x, 3);
    expect(r.c.vy).toBeGreaterThan(5);
    r.hold({}, 0.02);
    r.hold({ grab: true }, 0.05);
    expect(r.c.hold).toBe(1);
  });

  it('gains one jump at most by kicking off and coming back, and always gets away from the wall', () => {
    const r = at(FRESH);
    const from = r.c.y;
    for (let i = 0; i < 8; i++) {
      r.hold({ grab: true, jump: true }, 0.2);
      expect(r.c.x).toBeLessThan(59);
      r.hold({ grab: true, jump: true, move: 1, run: true }, 3, (c) => c.hold !== 0);
      r.hold({ grab: true }, 0.05);
      expect(r.c.hold).toBe(1);
    }
    expect(from - r.c.y).toBeLessThan(FRESH.jumpHeight + 0.1);
  });

  it('dashes away from the wall', () => {
    const r = at({ ...FRESH, canDash: true });
    r.hold({ grab: true, dash: true }, 0.1);
    expect(r.c.x).toBeLessThan(58);
  });
});

describe('stamina', () => {
  const bar = MOVES.stamina!;
  it('starts at about 10 seconds of running or 7 of climbing, and comes back in about 3', () => {
    const r = new Run(world(400, 100, [box(0, FLOOR, 400, 10)]), 3, FLOOR).settle();
    expect(r.hold({ move: 1, run: true }, 20, (c) => c.tired)).toBe(true);
    expect(r.c.x).toBeGreaterThan(115);
    expect(r.c.x).toBeLessThan(130);
    // Then it walks, though run is still held, until a fifth is back.
    r.hold({ move: 1, run: true }, 0.55);
    expect(Math.abs(r.c.vx)).toBeCloseTo(MOVES.walkSpeed, 1);
    r.hold({ move: 1, run: true }, 0.4);
    expect(r.c.vx).toBeGreaterThan(MOVES.walkSpeed + 2);
    r.c.stamina = 0;
    const { ticks } = r;
    r.hold({ move: 1 }, 10, (c) => c.stamina === 1);
    expect((r.ticks - ticks) * TICK).toBeCloseTo(3, 0);

    const up = pillar(5, MOVES);
    const start = up.ticks;
    expect(up.hold(UP, 20, (c) => c.tired)).toBe(true);
    expect((up.ticks - start) * TICK).toBeCloseTo(7.1, 1);
  });

  it('follows every setting, and holding still on a wall takes half', () => {
    for (const size of [50, 100, 500]) for (const climb of [5, 40]) {
      const r = pillar(30, { ...MOVES, stamina: { ...bar, size, climb } });
      r.hold(UP, 0.4);
      const from = r.c.stamina;
      r.hold({ grab: true }, 0.2);
      expect(from - r.c.stamina, `${size} ${climb}`).toBeCloseTo((climb * 0.1) / size, 3);
    }
  });

  it('does not change in the air, with walking, or when nothing tires', () => {
    const air = new Run(hall(), 60, 5);
    air.c.stamina = 0.5;
    air.hold({ move: 1, run: true }, 1);
    expect(air.c.stamina).toBe(0.5);
    const walk = new Run(hall(), 5, FLOOR).settle();
    walk.hold({ move: 1 }, 5);
    expect(walk.c.stamina).toBe(1);
    // Standing at a wall with run held is not running.
    const wall = new Run(hall([box(60, 60, 6, 30)]), 58, FLOOR).settle();
    wall.hold({ move: 1, run: true }, 3);
    expect(wall.c.stamina).toBe(1);
    const never = pillar(5, FRESH);
    never.hold(UP, 12);
    expect(never.c.stamina).toBe(1);
  });

  it('loses its grip when it runs out, and cannot hold on again until it has rested', () => {
    const r = pillar(5, MOVES);
    r.hold(UP, 20, (c) => c.tired);
    r.hold(UP, 0.5);
    expect(r.c.hold).toBe(0);
    expect(r.c.vy).toBeGreaterThan(5);
    r.hold(UP, 10, (c) => c.grounded);
    r.hold({ grab: true, up: true }, 10, (c) => c.hold !== 0);
    expect(r.c.stamina).toBeGreaterThan(RESTED - 0.01);
  });

  it('limits a climb however it is mixed with kicks and double jumps', { timeout: 60_000 }, () => {
    const r = rng(31);
    const moves = { ...MOVES, canDoubleJump: true, canDash: true, canGlide: true };
    const w = world(120, 200, [box(0, 190, 120, 10), box(60, 1, 6, 189, 'climbable')]);
    // A full bar of climbing, and from the ground a jump, a second jump and one kick.
    const limit = (bar.size / bar.climb) * MOVES.climbSpeed + MOVES.jumpHeight * 2 + moves.doubleJumpHeight;
    let best = 0;
    for (let go = 0; go < 60; go++) {
      const run = new Run(w, 59, 190, BODY, moves).settle();
      let input: Controls = NO_CONTROLS;
      for (let i = 0; i < 400 && !run.c.tired; i++) {
        input = { ...NO_CONTROLS, move: r.next() < 0.8 ? 1 : 0, run: true, grab: r.next() < 0.9, up: r.next() < 0.8, upJumps: true, jump: r.next() < (run.c.hold ? 0.1 : 0.5), dash: r.next() < 0.1 };
        run.hold(input, r.pick([2, 6, 20]) * TICK);
        best = Math.max(best, 190 - run.c.y);
      }
    }
    expect(best).toBeLessThan(limit + 0.5);
    expect(best).toBeGreaterThan(20);
  });
});

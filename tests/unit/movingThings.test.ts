import { describe, expect, it } from 'vitest';
import { bodyOf } from '../../src/play/body';
import type { Controls } from '../../src/play/character';
import type { Moves } from '../../src/play/profile';
import { PlaySession } from '../../src/play/session';
import { DOOR_OPEN } from '../../src/play/travel';
import { TRAVEL_SPEED, speedOf, withSpeed } from '../../src/model/moving';
import { BODY, box, launchPad, mover, MOVES, platform, roller, Run, shape, trapDoor, world, kitWith } from './helpers/play';
import { rng } from './helpers/rng';

const ALL: Moves = { ...MOVES, stamina: null, canDash: true, canDoubleJump: true, canGlide: true, canWallJump: true, canWallSlide: true };
const floor = (x = 0, width = 100) => box(x, 40, width, 10);

describe('speed', () => {
  it('is the usual one unless it says otherwise, and stays in range', () => {
    const m = mover(3, 0, [[0, 0], [5, 0]]);
    expect(speedOf(m)).toBe(TRAVEL_SPEED.mover);
    expect(speedOf(roller(2, [[0, 0]]))).toBe(TRAVEL_SPEED.roller);
    expect(speedOf({ ...m, speed: Number.NaN })).toBe(TRAVEL_SPEED.mover);
    expect(withSpeed(m, 1000).speed).toBe(TRAVEL_SPEED.max);
    expect(withSpeed(m, 0).speed).toBe(TRAVEL_SPEED.min);
    expect(withSpeed(m, TRAVEL_SPEED.mover)).toBe(m);
    const door = trapDoor(0, 0, 4);
    expect(withSpeed(door, 9)).toBe(door);
  });
});

describe('movers', () => {
  it('go back and forth, or round a loop, at their speed', () => {
    const w = world(100, 50, [mover(3, 0, [[10, 20], [18, 20]]), mover(2, 2, [[50, 10], [54, 10], [54, 14], [50, 14]], { loop: true, speed: 8 })]);
    const r = new Run(w, 90, 49.9);
    const [back, round] = w.travel.movers;
    r.hold({}, 1);
    expect(back!.x).toBeCloseTo(14, 5);
    expect([round!.x, round!.y]).toEqual([expect.closeTo(54, 5), expect.closeTo(14, 5)]);
    r.hold({}, 1);
    expect(back!.x).toBeCloseTo(18, 5);
    expect([round!.x, round!.y]).toEqual([expect.closeTo(50, 5), expect.closeTo(10, 5)]);
    r.hold({}, 1.5);
    expect(back!.x).toBeCloseTo(12, 5);
  });

  it('with one stop stand still', () => {
    const w = world(100, 50, [mover(3, 1, [[10, 20]])]);
    const r = new Run(w, 10, 19).settle();
    expect(r.c.grounded).toBe(true);
    expect([r.c.x, r.c.y]).toEqual([10, expect.closeTo(19.5, 1)]);
  });

  for (const [name, height] of [['platform', 0], ['block', 2]] as const) {
    it(`carry whoever stands on them, every way: a ${name}`, () => {
      for (const to of [[40, 20], [20, 8], [20, 32], [34, 10], [34, 30]] as const) {
        const w = world(100, 50, [mover(4, height, [[20, 20], to], { speed: 6 })]);
        const r = new Run(w, 20.5, 20 - height / 2);
        // It slides a little as it lands on something that moves.
        r.hold({}, 0.5);
        const m = w.travel.movers[0]!;
        const off = r.c.x - m.x;
        for (let i = 0; i < 60; i++) {
          r.hold({}, 0.1);
          expect(r.c.grounded, `${to}, ${i}`).toBe(true);
          expect(r.c.x - m.x).toBeCloseTo(off, 3);
          expect(r.c.y).toBeCloseTo(m.y - height / 2, 1);
        }
      }
    });
  }

  it('are walked on as if they stood still, and a jump takes their speed along', () => {
    const w = world(200, 50, [mover(30, 1, [[20, 40], [180, 40]], { speed: 10 })]);
    const r = new Run(w, 20, 39.5);
    r.hold({}, 0.5);
    const m = w.travel.movers[0]!;
    const from = r.c.x - m.x;
    r.hold({ move: 1 }, 1);
    expect(r.c.x - m.x - from).toBeGreaterThan(MOVES.walkSpeed * 0.8);
    expect(r.c.x - m.x - from).toBeLessThanOrEqual(MOVES.walkSpeed + 0.01);
    r.hold({}, 0.5);
    r.hold({ jump: true }, 0.1);
    expect(r.c.grounded).toBe(false);
    expect(r.c.vx).toBeGreaterThan(9);
  });

  it('a lift on its way up makes a jump higher, and one on its way down does not make it lower', () => {
    const top = (to: number) => {
      const w = world(100, 100, [mover(6, 1, [[20, 50], [20, to]], { speed: 6 })]);
      const r = new Run(w, 20, 49.5);
      r.hold({}, 0.5);
      const from = r.c.y;
      r.hold({ jump: true }, 3, (c) => c.vy > 0);
      return from - r.c.y;
    };
    expect(top(50)).toBeCloseTo(MOVES.jumpHeight, 1);
    expect(top(10)).toBeGreaterThan(MOVES.jumpHeight + 1);
    expect(top(90)).toBeGreaterThan(MOVES.jumpHeight - 0.1);
  });

  it('thin ones pick up from below whoever they pass, and can be dropped through', () => {
    const w = world(100, 50, [floor(), mover(6, 0, [[20, 41], [20, 30]])]);
    const r = new Run(w, 20, 40);
    r.hold({}, 2);
    expect(r.c.y).toBeLessThan(35);
    expect(r.c.ride).toBe(w.travel.movers[0]);
    r.hold({ down: true }, 0.2);
    expect(r.c.ride).toBeNull();
    expect(r.c.y).toBeGreaterThan(w.travel.movers[0]!.y);
  });

  it('push aside whoever is in the way', () => {
    const w = world(100, 50, [floor(), mover(2, 4, [[20, 37.9], [40, 37.9]])]);
    const r = new Run(w, 24, 40);
    r.hold({}, 4);
    expect(r.dead).toBe(false);
    expect(r.c.x).toBeCloseTo(w.travel.movers[0]!.x + 1 + BODY.radius, 1);
  });

  it('crush against ground, from above and from the side', () => {
    const press = new Run(world(100, 50, [floor(), mover(4, 4, [[20, 30], [20, 38]])]), 20, 40);
    press.hold({}, 4);
    expect(press.dead).toBe(true);
    const wall = new Run(world(100, 50, [floor(), box(30, 30, 4, 10), mover(2, 4, [[20, 37.9], [29, 37.9]])]), 26, 40);
    wall.hold({}, 4);
    expect(wall.dead).toBe(true);
    const lift = new Run(world(100, 50, [box(0, 20, 100, 5), mover(4, 1, [[20, 40], [20, 25]])]), 20, 39.5);
    lift.hold({}, 5);
    expect(lift.dead).toBe(true);
  });

  it('leave alone whoever still fits, and a thin one lets go under a ceiling', () => {
    const low = new Run(world(100, 50, [floor(), mover(4, 4, [[20, 30], [20, 35.8]])]), 20, 40);
    low.hold({}, 6);
    expect(low.dead).toBe(false);
    const thin = new Run(world(100, 50, [floor(), box(0, 20, 100, 5), mover(4, 0, [[20, 39], [20, 24]])]), 20, 38.9);
    thin.hold({}, 6);
    expect(thin.dead).toBe(false);
    expect(thin.inGround).toBeLessThan(0.0051);
  });

  it('are never passed through, however fast and however small the character', () => {
    for (const height of [0.5, 1, 2, 4]) {
      const w = world(200, 50, [box(0, 40, 200, 10), mover(0.5, 6, [[10, 36.9], [150, 36.9]], { speed: 30 })]);
      const body = bodyOf(height);
      const r = new Run(w, 40, 40, body);
      r.hold({}, 3);
      expect(r.dead).toBe(false);
      expect(r.c.x, `${height} tall`).toBeGreaterThan(w.travel.movers[0]!.x);
    }
  });
});

describe('rolling objects', () => {
  it('kill whoever they touch, and start again at the end of their path', () => {
    const w = world(100, 50, [floor(), roller(4, [[10, 38], [50, 38]])]);
    const r = new Run(w, 30, 40);
    r.hold({}, 3);
    expect(r.dead).toBe(true);
    expect(w.travel.rollers[0]!.x).toBeLessThan(30);
    const safe = new Run(world(100, 50, [floor(), roller(4, [[10, 38], [50, 38]])]), 80, 40);
    safe.hold({}, 5.5);
    expect(safe.dead).toBe(false);
    expect(safe.w.travel.rollers[0]!.x).toBeCloseTo(14, 1);
  });

  it('can be jumped over', () => {
    const w = world(100, 50, [floor(), roller(1.5, [[20, 39.25], [60, 39.25]], 12)]);
    const r = new Run(w, 40, 40);
    r.hold({}, 5, () => w.travel.rollers[0]!.x > 36);
    r.hold({ jump: true, move: -1 }, 1);
    expect(r.dead).toBe(false);
    expect(r.c.x).toBeLessThan(w.travel.rollers[0]!.x);
  });
});

describe('trap doors', () => {
  const pit = () => world(100, 50, [box(0, 20, 20, 30), box(24, 20, 76, 30), trapDoor(20, 20, 4)]);

  it('drop open when stood on, and close after a while', () => {
    const w = pit();
    const r = new Run(w, 22, 20);
    expect(r.hold({}, 0.1, () => w.travel.doors[0]!.open)).toBe(true);
    r.hold({}, 1.5);
    expect(r.c.y).toBeGreaterThan(30);
    expect(w.travel.doors[0]!.open).toBe(true);
    r.hold({}, DOOR_OPEN - 1.4);
    expect(w.travel.doors[0]!.open).toBe(false);
  });

  it('can be run across only with a jump, hold from below, and do not close on anyone', () => {
    const w = pit();
    const over = new Run(w, 15, 20);
    over.hold({ move: 1, run: true, jump: false }, 1, (c) => c.x > 19);
    over.hold({ move: 1, run: true, jump: true }, 1);
    expect(over.c.x).toBeGreaterThan(24);
    expect(w.travel.doors[0]!.open).toBe(false);

    const under = new Run(world(100, 50, [box(0, 24, 100, 26), box(0, 10, 20, 10), box(24, 10, 76, 10), trapDoor(20, 20, 4)]), 22, 24);
    under.hold({ jump: true }, 1, (c) => c.y < 21);
    expect(under.c.y).toBeGreaterThan(21.9);

    const stuck = new Run(world(100, 50, [box(0, 20, 20, 30), box(24, 20, 76, 30), box(20, 21, 4, 29), trapDoor(20, 20, 4)]), 22, 20);
    stuck.hold({}, 5);
    expect(stuck.w.travel.doors[0]!.open).toBe(true);
    expect(stuck.inGround).toBeLessThan(0.0051);
    stuck.hold({ jump: true, move: 1 }, 0.6);
    stuck.hold({ move: 1 }, 1);
    expect(stuck.w.travel.doors[0]!.open).toBe(false);
  });
});

describe('launch pads', () => {
  it('throw the feet to the tip of the arrow, whatever is held', () => {
    for (const [x, y] of [[0, -10], [12, -8], [-20, -5], [30, -1], [10, 6]] as const) {
      for (const input of [{}, { move: 1, run: true }, { move: -1, jump: true }] as Partial<Controls>[]) {
        const w = world(200, 100, [box(98, 50, 4, 50), launchPad(99, 50, 2, x, y)]);
        const r = new Run(w, 100, 45);
        r.hold({}, 2, (c) => c.thrown > 0);
        expect(r.c.thrown).toBeGreaterThan(0);
        let near = Infinity;
        r.hold(input, r.c.thrown + 0.02, (c) => {
          near = Math.min(near, Math.hypot(c.x - 100 - x, c.y - 50 - y));
          return false;
        });
        expect(near, `${x}, ${y}, ${JSON.stringify(input)}`).toBeLessThan(0.35);
      }
    }
  });

  it('work when walked on to, and give back the dash and the double jump', () => {
    const w = world(200, 50, [box(0, 40, 200, 10), launchPad(30, 40, 2, 0, -8)]);
    const r = new Run(w, 25, 40, BODY, ALL);
    expect(r.hold({ move: 1 }, 3, (c) => c.thrown > 0)).toBe(true);
    expect([r.c.doubled, r.c.dashed]).toEqual([false, false]);
    r.hold({}, 0.15);
    expect(r.c.thrown).toBeGreaterThan(0);
    r.hold({ dash: true }, 0.05);
    expect(r.c.thrown).toBe(0);
    expect(r.c.dash).toBeGreaterThan(0);
  });
});

describe('a level full of moving things', () => {
  it('never puts the character deep in the ground, out of the room, or in two places', () => {
    const r = rng(17);
    for (let go = 0; go < 40; go++) {
      const stop = (): [number, number] => [5 + r.next() * 90, 8 + r.next() * 34];
      const w = world(100, 50, [
        floor(),
        box(30, 30, 8, 3),
        shape([[50, 40], [58, 34, 1], [66, 40]]),
        platform(70, 33, 8),
        ...Array.from({ length: 8 }, () => mover(1 + r.next() * 6, r.pick([0, 1, 3]), [stop(), stop(), stop()], { loop: r.bool(), speed: r.pick([2, 4, 12, 30]) })),
        trapDoor(80, 30, 4),
        launchPad(20, 40, 2, 10, -10),
        launchPad(90, 40, 2, -20, -4),
      ]);
      const body = bodyOf(r.pick([1, 2, 3]));
      const run = new Run(w, 45, 40, body, ALL);
      for (let i = 0; i < 60 && !run.dead; i++) {
        run.hold({ move: r.pick([-1, 0, 1]), run: r.bool(), jump: r.bool(), dash: r.bool(), down: r.next() < 0.2 }, 0.02 + r.next() * 0.25);
        if (run.dead) break;
        expect(run.inGround, `go ${go}, ${i}`).toBeLessThan(0.151);
        expect(run.c.x).toBeGreaterThan(0);
        expect(run.c.x).toBeLessThan(100);
        expect(run.c.y).toBeLessThan(50.16);
        expect(Number.isFinite(run.c.vx + run.c.vy)).toBe(true);
      }
    }
  });

  it('starts again on every respawn, and the same controls give the same run', () => {
    const play = () => {
      const w = world(60, 50, [floor(0, 60), mover(4, 0, [[20, 40], [20, 30]]), roller(2, [[50, 39], [30, 39]]), trapDoor(5, 30, 3)]);
      const s = new PlaySession({ world: w, kit: kitWith(MOVES), exits: [], height: 2, screen: { width: 32, height: 18 }, zones: [], start: { x: 20, y: 40 } });
      const seen: number[] = [];
      s.advance(0);
      for (let t = 0; t <= 4000; t += 10) {
        s.advance(t);
        seen.push(s.character.x, s.character.y, w.travel.movers[0]!.y, w.travel.rollers[0]!.x);
      }
      return { s, w, seen };
    };
    const { s, w, seen } = play();
    expect(play().seen).toEqual(seen);
    expect(w.travel.movers[0]!.y).not.toBe(40);
    s.respawn();
    expect([w.travel.movers[0]!.y, w.travel.rollers[0]!.x, w.travel.movers[0]!.gone]).toEqual([40, 50, 0]);
  });
});

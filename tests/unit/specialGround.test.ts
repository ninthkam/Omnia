import { describe, expect, it } from 'vitest';
import type { LevelElement, SurfaceKind } from '../../src/model/types';
import { bodyOf } from '../../src/play/body';
import { NO_CONTROLS, TICK, type Controls } from '../../src/play/character';
import { CRUMBLE } from '../../src/play/pieces';
import { movesOf, type Moves } from '../../src/play/profile';
import { PlaySession } from '../../src/play/session';
import { setCharacterNumber } from '../../src/commands/characters';
import { createProject } from '../../src/model/project';
import { BODY, box, MOVES, platform, Run, shape, world, kitWith } from './helpers/play';
import { rng } from './helpers/rng';

const ALL: Moves = { ...MOVES, stamina: null, canDash: true, canDoubleJump: true, canGlide: true, canSwimDash: true };
const floor = (x = 0, width = 100) => box(x, 40, width, 10);
const gone = (r: Run) => [...r.w.changed].filter((p) => p.gone).map((p) => p.kind);

describe('joins between plain and special ground', () => {
  /** A course of flat ground, steps, ramps, walls and a rounded hill, in many pieces. */
  const course = (kind: (i: number) => SurfaceKind | undefined): LevelElement[] => {
    let i = 0;
    const next = () => kind(i++);
    return [
      ...Array.from({ length: 50 }, (_, n) => box(n * 2, 40, 2, 10, next())),
      shape([[16, 40], [22, 37], [22, 40]], next()),
      box(22, 37, 4, 3, next()),
      shape([[26, 40], [26, 37], [31, 40]], next()),
      ...Array.from({ length: 6 }, (_, n) => box(44, 28 + n * 2, 3, 2, next())),
      shape([[60, 40], [64, 36, 1], [70, 35, 1], [76, 40]], next()),
      box(85, 38, 5, 2, next()),
      box(90, 36, 10, 4, next()),
    ];
  };

  it('are not there: the same controls give the same run', () => {
    const calm: Moves = { ...ALL, canDash: false, breakHeight: 1000 };
    const r = rng(11);
    for (let go = 0; go < 25; go++) {
      const x = 2 + r.next() * 96;
      const plain = new Run(world(100, 50, course(() => undefined)), x, 25, BODY, calm);
      const mixed = new Run(world(100, 50, course((i) => ((i * 7 + go) % 3 ? 'breakable' : undefined))), x, 25, BODY, calm);
      for (let i = 0; i < 40; i++) {
        const input: Partial<Controls> = { move: r.pick([-1, 0, 1, 1]), run: r.bool(), jump: r.bool() };
        const time = 0.05 + r.next() * 0.3;
        plain.hold(input, time);
        mixed.hold(input, time);
        expect(mixed.c.x, `go ${go}, ${i}`).toBeCloseTo(plain.c.x, 1);
        expect(mixed.c.y, `go ${go}, ${i}`).toBeCloseTo(plain.c.y, 1);
        // Tiny differences do not get to add up into another run.
        Object.assign(mixed.c, structuredClone(plain.c));
      }
      expect(mixed.w.changed.size).toBe(0);
    }
  });

  it('never let the character into the ground, whatever breaks, falls or throws it', () => {
    const r = rng(3);
    const kinds = [undefined, 'breakable', 'crumbling', 'bumper'] as const;
    for (let go = 0; go < 40; go++) {
      const height = r.pick([1, 2, 3]);
      const w = world(100, 50, [...course(() => r.pick(kinds)), platform(30, 34, 8, 'crumbling'), platform(50, 32, 6, 'breakable'), box(66, 20, 20, 8, 'water')]);
      const run = new Run(w, 55, 20, bodyOf(height), { ...ALL, weight: r.pick([0.25, 1, 4]), breakHeight: r.pick([1, 6]) });
      for (let i = 0; i < 60; i++) {
        run.hold({ move: r.pick([-1, 0, 1]), run: r.bool(), jump: r.bool(), dash: r.bool(), down: r.next() < 0.2, up: r.bool() }, 0.02 + r.next() * 0.25);
        expect(run.inGround, `go ${go}, ${i}`).toBeLessThan(0.0051);
        expect(run.c.x).toBeGreaterThan(0);
        expect(run.c.x).toBeLessThan(100);
        expect(run.c.y).toBeLessThan(50.01);
        expect(Number.isFinite(run.c.vx + run.c.vy)).toBe(true);
      }
    }
  });
});

describe('breakable ground', () => {
  const wall = (thick = 2) => world(100, 50, [floor(), box(30, 30, thick, 10, 'breakable')]);

  it('breaks when dashed into, on the ground and in the air, and the dash goes on', () => {
    for (const thick of [0.5, 1, 2, 4]) for (const y of [40, 36]) {
      const r = new Run(wall(thick), 28, y, BODY, ALL);
      if (y === 40) r.settle();
      r.hold({ move: 1, dash: true }, 0.3);
      expect(gone(r)).toEqual(['breakable']);
      expect(r.c.x).toBeGreaterThan(32);
    }
  });

  it('breaks right in front of the character too, even in the air, where a dash turns away from other walls', () => {
    for (const kind of ['breakable', undefined] as const) {
      const r = new Run(world(100, 50, [floor(), box(30, 0, 2, 40, kind)]), 30 - BODY.radius - 0.001, 20, BODY, ALL);
      r.hold({ move: 1 }, 0.1);
      r.hold({ move: 1, dash: true }, 0.2);
      expect(r.c.x > 30, String(kind)).toBe(kind === 'breakable');
    }
  });

  it('is a wall to everything else', () => {
    const r = new Run(wall(), 20, 40, BODY, ALL).settle();
    r.hold({ move: 1, run: true }, 2);
    r.hold({ move: 1, run: true, jump: true }, 1);
    r.hold({ move: 1, run: true }, 1);
    expect(r.c.x).toBeCloseTo(30 - BODY.radius, 2);
    const without = new Run(wall(), 20, 40, BODY, { ...ALL, canDash: false }).settle();
    without.hold({ move: 1, dash: true, run: true }, 2);
    expect(without.c.x).toBeCloseTo(30 - BODY.radius, 2);
    expect(gone(r).length + gone(without).length).toBe(0);
  });

  it('a dash along the top of it, or up a ramp of it, breaks nothing', () => {
    const r = new Run(world(100, 50, [box(0, 40, 100, 10, 'breakable'), shape([[30, 40], [40, 36], [50, 40]], 'breakable')]), 26, 40, BODY, ALL).settle();
    for (let i = 0; i < 6; i++) {
      r.hold({ move: 1, dash: true }, 0.25);
      r.hold({ move: 1 }, 0.2);
    }
    expect(r.c.x).toBeGreaterThan(50);
    expect(gone(r)).toEqual([]);
  });

  it('breaks under a landing from the break height, and not from less', () => {
    for (const breakHeight of [1, 3, 6, 12]) for (const under of [box(0, 40, 100, 2, 'breakable'), platform(40, 40, 20, 'breakable')]) for (const [share, breaks] of [[0.9, false], [1, true], [1.5, true]] as const) {
      const r = new Run(world(100, 60, [under, box(0, 55, 100, 5)]), 50, 40 - breakHeight * share, BODY, { ...ALL, breakHeight });
      r.hold({}, 3);
      expect(gone(r).length > 0, `${breakHeight} × ${share}`).toBe(breaks);
      expect(r.c.y).toBeCloseTo(breaks ? 55 : 40, 1);
    }
  });

  it('takes the force out of the fall that breaks it: no harm, and the next floor holds', () => {
    const r = new Run(world(100, 60, [box(0, 30, 100, 1, 'breakable'), box(0, 34, 100, 1, 'breakable')]), 50, 5, BODY, { ...ALL, fall: { safe: 6, deadly: 10 } });
    r.hold({}, 3);
    expect(r.dead).toBe(false);
    expect(r.c.health).toBe(1);
    expect(r.c.y).toBeCloseTo(34, 1);
    expect(gone(r)).toHaveLength(1);
  });

  it('breaks under a swim dash from any side', () => {
    for (const [input, x, y] of [[{ move: 1 }, 1, 0], [{ up: true }, 0, -1], [{ down: true }, 0, 1]] as const) {
      const w = world(100, 60, [box(0, 0, 100, 60, 'water'), box(48 + x * 4, 28 + y * 4, 4, 4, 'breakable')]);
      const r = new Run(w, 50, 31, BODY, { ...ALL, buoyancy: 0, swimDashLength: 9 });
      r.hold({ ...input }, 0.05);
      r.hold({ ...input, dash: true }, 0.4);
      expect(gone(r), JSON.stringify(input)).toEqual(['breakable']);
    }
  });

  it('leaves a hole in ground it was drawn over', () => {
    const r = new Run(world(100, 50, [floor(), box(30, 0, 10, 40), box(30, 36, 10, 4, 'breakable')]), 27, 40, BODY, { ...ALL, dashLength: 20 }).settle();
    expect(r.w.isOpen({ x: 35, y: 38 })).toBe(false);
    r.hold({ move: 1, dash: true }, 0.6);
    expect(r.c.x).toBeGreaterThan(40);
    expect(r.w.isOpen({ x: 35, y: 38 })).toBe(true);
    expect(r.w.isOpen({ x: 35, y: 30 })).toBe(false);
  });
});

describe('crumbling ground', () => {
  const bridge = (under: LevelElement = box(40, 40, 20, 1, 'crumbling')) => world(100, 60, [box(0, 40, 40, 20), box(60, 40, 40, 20), box(40, 55, 20, 5), under]);

  it('falls half a second after it is first stood on, sooner under a heavier character', () => {
    for (const under of [box(40, 40, 20, 1, 'crumbling'), platform(40, 40, 20, 'crumbling')]) for (const weight of [0.25, 0.5, 1, 2, 4]) {
      const r = new Run(bridge(under), 50, 39.99, BODY, { ...ALL, weight });
      expect(r.hold({}, 0.5, (c) => c.grounded)).toBe(true);
      const from = r.ticks;
      expect(r.hold({}, 5, (c) => !c.grounded)).toBe(true);
      expect((r.ticks - from) * TICK).toBeCloseTo(CRUMBLE / weight, 1);
      r.hold({}, 2);
      expect(r.c.y).toBeCloseTo(55, 1);
    }
  });

  it('can be run across in time, and falls even if the character has left', () => {
    const r = new Run(bridge(box(40, 40, 4, 1, 'crumbling')), 30, 40, BODY, ALL).settle();
    r.hold({ move: 1, run: true, jump: true }, 0.02);
    r.hold({ move: 1, run: true }, 3, (c) => c.x > 60 || c.y > 41);
    const early = new Run(bridge(), 39, 40, BODY, ALL).settle();
    early.hold({ move: 1 }, 1, (c) => c.x > 40.2);
    early.hold({ move: -1 }, 1);
    expect(early.c.y).toBeCloseTo(40, 1);
    expect(gone(early)).toEqual(['crumbling']);
  });

  it('does not mind being touched from the side or below', () => {
    const r = new Run(world(100, 50, [floor(), box(30, 30, 3, 10, 'crumbling'), box(20, 34, 6, 1, 'crumbling')]), 23, 40, BODY, ALL).settle();
    r.hold({ jump: true }, 0.8);
    r.hold({ move: 1 }, 2);
    expect(r.w.changed.size).toBe(0);
  });
});

describe('bumpers', () => {
  const pad = (kind: LevelElement = box(40, 39, 20, 1, 'bumper')) => world(100, 50, [floor(), kind]);

  it('throw the character six tiles up from flat ground, less when it is heavier, however it jumps', () => {
    for (const weight of [0.5, 1, 2, 4]) for (const jump of [{}, { jumpHeight: 8 }, { jumpHeight: 1, jumpDistance: 20 }]) for (const from of [38, 30]) {
      const r = new Run(pad(), 50, from, BODY, { ...ALL, ...jump, weight });
      expect(r.hold({}, 5, (c) => c.vy < 0)).toBe(true);
      r.hold({}, 5, (c) => c.vy >= 0);
      expect(39 - r.c.y, `${weight} from ${from}`).toBeCloseTo(6 / weight, 1);
    }
  });

  it('throw off whoever walks on to them, level with the floor', () => {
    const r = new Run(world(100, 50, [box(0, 40, 40, 10), box(40, 40, 10, 10, 'bumper'), box(50, 40, 50, 10)]), 35, 40, BODY, ALL).settle();
    expect(r.hold({ move: 1 }, 3, (c) => c.y < 34.2)).toBe(true);
    expect(r.c.x).toBeGreaterThan(39.5);
  });

  it('throw away from walls, ceilings and slopes, and keep the speed along them', () => {
    const wall = new Run(world(100, 50, [floor(), box(60, 20, 4, 20, 'bumper')]), 50, 40, BODY, ALL).settle();
    expect(wall.hold({ move: 1, run: true }, 3, (c) => c.vx < 0)).toBe(true);
    wall.hold({}, 1);
    expect(wall.c.x).toBeLessThan(57);
    const ceiling = new Run(world(100, 50, [floor(), box(40, 35, 20, 1, 'bumper')]), 50, 40, BODY, ALL).settle();
    ceiling.hold({ jump: true }, 1, (c) => c.vy > 10);
    expect(ceiling.c.vy).toBeGreaterThan(20);
    const slope = new Run(world(100, 50, [floor(), shape([[40, 40], [60, 40], [60, 20]], 'bumper')]), 50, 20, BODY, ALL);
    expect(slope.hold({}, 2, (c) => c.vx < 0)).toBe(true);
    // Straight down on to 45°: thrown up and to the left on top of the speed along it.
    expect(slope.c.vy).toBeLessThan(0);
    expect(slope.c.x).toBeGreaterThan(48);
  });

  it('give back the double jump and the dash, end a dash, and do no harm', () => {
    const r = new Run(pad(), 50, 20, BODY, { ...ALL, fall: { safe: 1, deadly: 5 } });
    r.hold({ dash: true, jump: true }, 0.5);
    expect([r.c.doubled, r.c.dashed]).toEqual([true, true]);
    expect(r.hold({}, 3, (c) => c.vy < 0)).toBe(true);
    expect([r.c.doubled, r.c.dashed, r.c.health]).toEqual([false, false, 1]);
    const dash = new Run(world(100, 50, [floor(), box(60, 20, 4, 20, 'bumper')]), 57, 40, BODY, ALL).settle();
    expect(dash.hold({ move: 1, dash: true }, 1, (c) => c.vx < 0)).toBe(true);
    expect(dash.c.dash).toBe(0);
  });

  it('push swimmers away', () => {
    const w = world(100, 60, [box(0, 0, 100, 60, 'water'), box(60, 20, 4, 20, 'bumper')]);
    for (const input of [{ move: 1 }, { move: 1, dash: true }] as const) {
      const r = new Run(w, 55, 31, BODY, { ...ALL, buoyancy: 0, swimDashLength: 10 });
      expect(r.hold(input, 3, (c) => c.vx < 0)).toBe(true);
      r.hold({}, 0.3);
      expect(r.c.x).toBeLessThan(58.5);
    }
  });
});

describe('weight', () => {
  const heavy = (weight: number) => {
    const doc = createProject();
    const command = setCharacterNumber(doc, doc.characters[0]!.id, 'weight', weight);
    return { ...movesOf(command ? command.apply(doc) : doc), stamina: null };
  };

  it('does not change jumping or falling', () => {
    const jump = (weight: number) => {
      const r = new Run(world(100, 50, [floor()]), 20, 40, BODY, heavy(weight)).settle();
      r.hold({ move: 1, run: true, jump: true }, 1.5);
      return [r.c.x, r.c.y, r.c.vx];
    };
    expect(jump(4)).toEqual(jump(1));
    expect(jump(0.25)).toEqual(jump(1));
  });

  it('makes it float up slower, then sink, and sink faster when it cannot swim', () => {
    const speeds = [0.25, 1, 2, 4].map((weight) => {
      const at = (moves: Moves) => {
        const r = new Run(world(100, 200, [box(0, 0, 100, 200, 'water')]), 50, 60, BODY, moves);
        r.hold({}, 1);
        return r.c.vy;
      };
      return [at(heavy(weight)), at({ ...heavy(weight), canSwim: false })] as const;
    });
    expect(speeds.map(([v]) => Math.round(v * 10) / 10)).toEqual([-3, -1.5, 0.5, 4.5]);
    expect(speeds.map(([, v]) => Math.round(v))).toEqual([2, 4, 6, 8]);
  });
});

describe('a run', () => {
  const level = () => [floor(), box(20, 30, 2, 10, 'breakable'), box(30, 39, 10, 1, 'crumbling'), box(45, 39, 3, 1, 'bumper')];
  const session = () => new PlaySession({ world: world(100, 50, level()), kit: kitWith({ ...ALL, runSpeed: 14 }), exits: [], height: 2, screen: { width: 32, height: 18 }, zones: [], start: { x: 15, y: 40 } });
  const go = (s: PlaySession, frame: number, until = 2500) => {
    s.advance(0);
    s.control(10, { ...NO_CONTROLS, move: 1, run: true });
    s.control(100, { ...NO_CONTROLS, move: 1, run: true, dash: true });
    s.control(700, { ...NO_CONTROLS, move: 1, run: true, jump: true });
    for (let now = frame; now < until; now += frame) s.advance(now);
    s.advance(until);
    return { ...s.character, changed: [...s.frame().changed].map(({ kind, gone, left }) => [kind, gone, left]) };
  };

  it('is the same at any frame rate, ground and all', () => {
    const smooth = go(session(), 1000 / 60);
    expect(smooth.changed.map(([kind]) => kind)).toEqual(['breakable', 'crumbling']);
    expect(go(session(), 1000 / 144)).toEqual(smooth);
    expect(go(session(), 1000 / 30)).toEqual(smooth);
  });

  it('puts everything back on respawning and on a click, also ground where the click is', () => {
    const s = session();
    for (const back of [() => s.respawn(), () => s.place({ x: 10, y: 40 })]) {
      s.pause();
      go(s, 10);
      expect(s.frame().changed.size).toBe(2);
      back();
      expect(s.frame().changed.size).toBe(0);
      expect(s.setup.world.isOpen({ x: 21, y: 35 })).toBe(false);
    }
    const broken = session();
    go(broken, 10, 400);
    expect(broken.setup.world.isOpen({ x: 21, y: 35 })).toBe(true);
    broken.place({ x: 21, y: 38 });
    expect(broken.setup.world.isOpen({ x: broken.spawn.x, y: broken.spawn.y - 1 })).toBe(true);
    expect(Math.abs(broken.spawn.x - 21)).toBeGreaterThan(1);
  });
});

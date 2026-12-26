import { describe, expect, it } from 'vitest';
import type { LevelElement, Side } from '../../src/model/types';
import { bodyOf } from '../../src/play/body';
import { characterAt, type Controls } from '../../src/play/character';
import { CHASER_WAIT, CRUSHER_BACK, CRUSHER_HOLD, ROCKET_LIFE, TURRET_AIM, TURRET_WAIT } from '../../src/play/hunters';
import { stepWorld } from '../../src/play/pieces';
import type { PlayWorld } from '../../src/play/playWorld';
import type { Moves } from '../../src/play/profile';
import { PlaySession } from '../../src/play/session';
import { clearFor, hitOnWay } from '../../src/play/sight';
import { BODY, box, chaser, crusher, kitWith, mover, MOVES, platform, Run, shape, TILE, trapDoor, trigger, turret, wire, world } from './helpers/play';
import { rng } from './helpers/rng';

const FRESH: Moves = { ...MOVES, stamina: null };
const ALL: Moves = { ...FRESH, canDash: true, canDoubleJump: true, canGlide: true, canWallJump: true, canWallSlide: true };
const FLOOR = 40;
const TICK = 1 / 120;
const floor = () => box(0, FLOOR, 100, 10);
const level = (...more: LevelElement[]) => world(100, 50, [floor(), ...more]);
const run = (more: LevelElement[], x: number, y = FLOOR, moves = FRESH, body = BODY) => new Run(level(...more), x, y, body, moves);

/** Plays the level with the character pinned to a place, so only the level itself is seen at work. */
function watch(w: PlayWorld, seconds: number, x: number, y: number, until?: () => boolean): number {
  const c = characterAt(x, y);
  for (let i = 1; i <= Math.round(seconds / TICK); i++) {
    stepWorld(w, TICK, c, BODY);
    if (until?.()) return i * TICK;
  }
  return until ? Infinity : seconds;
}

describe('a clear view', () => {
  const free = (w: PlayWorld, ax: number, ay: number, bx: number, by: number) => hitOnWay(w, w.travel.movers, { x: ax, y: ay }, { x: bx, y: by }) === null;

  it('is stopped by blocks, slopes, freehand ground, kill floors and moving blocks', () => {
    const things = [
      box(28, 10, 4, 20),
      shape([[26, 30], [34, 30], [34, 10]]),
      shape([[30, 12, 1], [34, 20, 1], [30, 28, 1], [26, 20, 1]]),
      box(28, 10, 4, 20, 'kill'),
      box(28, 10, 4, 20, 'breakable'),
      mover(4, 20, [[30, 20]]),
      crusher(30, 20, 'n', { size: 6 }),
    ];
    for (const e of things) {
      const w = level(e);
      expect(free(w, 20, 20, 40, 20), e.type).toBe(false);
      expect(free(w, 40, 20, 20, 20), e.type).toBe(false);
      expect(free(w, 20, 35, 40, 35), e.type).toBe(true);
    }
  });

  it('goes just past the edge of a slope and a round shape, but not through them', () => {
    const slope = level(shape([[20, 30], [40, 30], [40, 10]]));
    // Along the slope, a little above and a little below its line.
    expect(free(slope, 19, 30.9, 39, 10.9)).toBe(true);
    expect(free(slope, 19, 31.1 - 1e-3 + 0.2, 39, 11.3)).toBe(false);
    const ball = level(shape([[30, 12, 1], [38, 20, 1], [30, 28, 1], [22, 20, 1]]));
    expect(free(ball, 10, 11.5, 50, 11.5)).toBe(true);
    expect(free(ball, 10, 13, 50, 13)).toBe(false);
  });

  it('is not stopped by water, thin platforms or a trap door that is open', () => {
    const w = level(box(25, 10, 4, 20, 'water'), platform(20, 20, 20), trapDoor(20, 25, 20));
    expect(free(w, 22, 15, 38, 24)).toBe(true);
    expect(free(w, 30, 15, 30, 30)).toBe(false);
    w.travel.doors[0]!.open = true;
    expect(free(w, 30, 15, 30, 30)).toBe(true);
  });

  it('gets out of ground something is set into, and is narrower for something round', () => {
    const w = level(box(20, 10, 4, 10), box(30, 0, 4, 18), box(30, 20, 4, 20));
    expect(free(w, 22, 15, 27, 19)).toBe(true);
    expect(free(w, 27, 19, 22, 15)).toBe(false);
    expect(clearFor(w, [], { x: 26, y: 19 }, { x: 40, y: 19 }, 0.9)).toBe(true);
    expect(clearFor(w, [], { x: 26, y: 19 }, { x: 40, y: 19 }, 1.1)).toBe(false);
  });

  it('comes back once ground breaks', () => {
    const w = level(box(28, 10, 4, 20, 'breakable'));
    expect(free(w, 20, 20, 40, 20)).toBe(false);
    for (const e of w.solid.edges) if (e.piece?.kind === 'breakable') e.piece.gone = true;
    expect(free(w, 20, 20, 40, 20)).toBe(true);
  });
});

describe('crushers', () => {
  it('charge at whoever is in front, stop at ground, hold, and go back slowly', () => {
    for (const [way, at, stop] of [['s', [30, 34], [30, 39]], ['e', [30, 34], [59, 34]]] as const) {
      const w = level(box(60, 20, 4, 20), crusher(at[0], at[1], way));
      const [c] = w.hunters.crushers;
      const [x, y] = way === 's' ? [30, 40] : [40, 35];
      const time = watch(w, 5, x, y, () => c!.doing === 'hold');
      expect([c!.block.x, c!.block.y], way).toEqual([expect.closeTo(stop[0], 6), expect.closeTo(stop[1], 6)]);
      const far = Math.hypot(stop[0] - at[0], stop[1] - at[1]);
      expect(time, way).toBeCloseTo(far / 14, 1);
      const away = [5, 40] as const;
      expect(watch(w, 5, ...away, () => c!.doing === 'back'), way).toBeCloseTo(CRUSHER_HOLD, 1);
      expect(watch(w, 20, ...away, () => c!.doing === 'rest'), way).toBeCloseTo(far / CRUSHER_BACK, 1);
      expect([c!.block.x, c!.block.y], way).toEqual([expect.closeTo(at[0], 9), expect.closeTo(at[1], 9)]);
    }
  });

  it('stop on slopes and freehand ground, on another block, and pass thin platforms', () => {
    const stops = (e: LevelElement) => {
      const w = level(e, crusher(30, 20, 's', { range: 20 }));
      w.hunters.crushers[0]!.doing = 'charge';
      watch(w, 5, 5, 40, () => w.hunters.crushers[0]!.doing === 'hold');
      return w.hunters.crushers[0]!.block.y + 1;
    };
    // The highest part of the slope under it, which is at its right side.
    expect(stops(shape([[20, 40], [40, 40], [40, 30]]))).toBeCloseTo(34.5, 1);
    expect(stops(shape([[10, 40, 1], [30, 32, 1], [50, 40, 1]]))).toBeLessThan(33);
    expect(stops(platform(20, 30, 20))).toBeCloseTo(40, 6);
    const w = level(mover(4, 2, [[30, 30]]), crusher(30, 20, 's', { range: 20 }));
    w.hunters.crushers[0]!.doing = 'charge';
    watch(w, 5, 5, 40, () => w.hunters.crushers[0]!.doing === 'hold');
    expect(w.hunters.crushers[0]!.block.y + 1).toBeCloseTo(29, 6);
  });

  it('see only in front, near enough, with nothing in between', () => {
    const charges = (x: number, y: number, ...more: LevelElement[]) => {
      const w = level(crusher(30, 20, 's', { range: 10 }), ...more);
      watch(w, 0.2, x, y);
      return w.hunters.crushers[0]!.doing !== 'rest';
    };
    expect(charges(30, 30)).toBe(true);
    expect(charges(31.3, 30)).toBe(true);
    expect(charges(32, 30)).toBe(false);
    expect(charges(30, 33)).toBe(false);
    expect(charges(30, 18)).toBe(false);
    expect(charges(30, 30, box(28, 24, 4, 1))).toBe(false);
  });

  it('kill with their face and nothing else', () => {
    const under = run([crusher(30, 30, 's')], 30);
    under.hold({}, 2);
    expect(under.dead).toBe(true);
    // Walking into its side, and standing on its top.
    const beside = run([crusher(30, 39, 'e')], 20);
    beside.hold({ move: 1 }, 3);
    expect(beside.dead).toBe(false);
    expect(beside.c.x).toBeCloseTo(29 - BODY.radius, 1);
    const top = run([crusher(30, 30, 's', { range: 1 })], 30, 28.5);
    top.hold({}, 1);
    expect([top.dead, top.c.grounded, top.c.y]).toEqual([false, true, expect.closeTo(29, 2)]);
    // Off its edge, right past the corner of the face.
    top.hold({ move: 1 }, 1.5);
    expect(top.dead).toBe(false);
    // Its face kills even when it rests.
    const face = run([crusher(30, 39, 'w', { range: 1 })], 20);
    face.hold({ move: 1 }, 3);
    expect(face.dead).toBe(true);
  });

  it('carry whoever stands on them, and squash against ground on the way back', () => {
    const rider = run([crusher(30, 38, 'e', { range: 30 }), box(60, 20, 4, 20)], 30, 37);
    rider.hold({}, 0.3);
    rider.w.hunters.crushers[0]!.doing = 'charge';
    rider.hold({}, 1.5);
    expect(rider.dead).toBe(false);
    expect(rider.c.x).toBeGreaterThan(50);
    const behind = run([box(20, 36, 4, 4), crusher(25.2, 39, 'e', { range: 40 }), box(60, 20, 4, 20)], 26);
    const [c] = behind.w.hunters.crushers;
    // Behind it, in the gap it leaves.
    [c!.block.x, c!.doing] = [40, 'back'];
    behind.hold({ move: -1 }, 10);
    expect(behind.dead).toBe(true);
  });

  it('press plates in their way, and only those', () => {
    const [under, beside] = [trigger('plate', 29, 39.75), trigger('plate', 35, 39.75)];
    const w = level(crusher(30, 30, 's'), under, beside);
    expect(w.signals.triggers.map((t) => t.over.length)).toEqual([1, 0]);
    let on = false;
    watch(w, 2, 31.2, 40, () => ((on ||= w.signals.byId.get(under.id)!.on && w.hunters.crushers[0]!.doing === 'hold'), false));
    expect(on).toBe(true);
  });
});

describe('chase drones', () => {
  it('fly straight at the character, and kill on touch', () => {
    const w = level(chaser(30, 30));
    const [c] = w.hunters.chasers;
    watch(w, 1, 36, 39);
    expect(Math.hypot(c!.x - 30, c!.y - 30)).toBeCloseTo(5, 5);
    expect((c!.y - 30) / (c!.x - 30)).toBeCloseTo(8 / 6, 3);
    const r = run([chaser(30, 36)], 34);
    r.hold({}, 3);
    expect(r.dead).toBe(true);
  });

  it('do not mind anyone too far away, or behind ground', () => {
    const w = level(chaser(30, 38), box(33, 30, 2, 10));
    watch(w, 1, 45, 40);
    watch(w, 1, 37, 40);
    expect(w.hunters.chasers[0]).toMatchObject({ x: 30, y: 38, doing: 'rest' });
  });

  it('slide along ground, and never get into it', () => {
    // It sees over the top of the hill, which it is too large to pass straight.
    const w = level(chaser(30, 28), shape([[33, 34], [39, 34], [36, 28.7]]));
    const [c] = w.hunters.chasers;
    let near = Infinity;
    watch(w, 2, 41, 30, () => {
      near = Math.min(near, w.solid.near(c!.x - 0.45, c!.y - 0.45, c!.x + 0.45, c!.y + 0.45, []).filter((e) => {
        const [ex, ey] = [e.bx - e.ax, e.by - e.ay];
        const t = Math.max(0, Math.min(1, ((c!.x - e.ax) * ex + (c!.y - e.ay) * ey) / (ex * ex + ey * ey)));
        return Math.hypot(c!.x - e.ax - ex * t, c!.y - e.ay - ey * t) < 0.45;
      }).length === 0 ? 1 : 0);
      return false;
    });
    expect(near).toBe(1);
    expect(c!.x).toBeGreaterThan(39);
  });

  it('go to where they last saw the character, wait, and go back the way they came', () => {
    // Round a corner: from its place it cannot see where it gets to.
    const w = level(box(20, 24, 12, 2), box(30, 26, 2, 6), chaser(22, 22));
    const [c] = w.hunters.chasers;
    watch(w, 2, 33, 24);
    watch(w, 1.5, 36, 32);
    expect(c!.doing).toBe('chase');
    expect(c!.y).toBeGreaterThan(24);
    // It loses sight of them.
    const away = [90, 40] as const;
    expect(watch(w, 5, ...away, () => c!.doing === 'wait')).toBeLessThan(3);
    expect(c!.x).toBeCloseTo(36, 0);
    expect(watch(w, 5, ...away, () => c!.doing === 'back')).toBeCloseTo(CHASER_WAIT, 1);
    expect(watch(w, 20, ...away, () => c!.doing === 'rest')).toBeLessThan(10);
    expect([c!.x, c!.y]).toEqual([22, 22]);
  });

  it('give up when they are held by ground', () => {
    const w = level(chaser(30, 38), box(34, 30, 2, 8.2), box(34, 38.4, 2, 1.6));
    const [c] = w.hunters.chasers;
    // Seen through a gap that is too narrow.
    c!.doing = 'chase';
    c!.last = { x: 40, y: 38.3 };
    expect(watch(w, 6, 90, 40, () => c!.doing === 'wait')).toBeLessThan(2);
    expect(c!.x).toBeLessThan(34);
    expect(watch(w, 10, 90, 40, () => c!.doing === 'rest')).toBeLessThan(6);
  });
});

describe('rocket turrets', () => {
  it('fire after a clear view, one at a time, and wait after it went off', () => {
    const w = level(turret(30, 30), box(50, 20, 2, 20));
    const [t] = w.hunters.turrets;
    expect(watch(w, 2, 40, 31, () => t!.rocket !== null)).toBeCloseTo(TURRET_AIM, 2);
    const first = t!.rocket;
    // Out of reach behind the wall: it flies on, and goes off there.
    expect(watch(w, 5, 60, 31, () => t!.rocket === null)).toBeLessThan(3);
    expect(w.hunters.bursts).toHaveLength(1);
    expect(watch(w, 5, 40, 31, () => t!.rocket !== null)).toBeCloseTo(TURRET_WAIT, 1);
    expect(t!.rocket).not.toBe(first);
  });

  it('do not fire through ground, too far, or at a glimpse', () => {
    const fires = (x: number, y: number, seconds: number, ...more: LevelElement[]) => {
      const w = level(turret(30, 30), ...more);
      watch(w, seconds, x, y);
      return w.hunters.turrets[0]!.rocket !== null;
    };
    expect(fires(40, 31, 0.6)).toBe(true);
    expect(fires(40, 31, 0.4)).toBe(false);
    expect(fires(47, 31, 2)).toBe(false);
    expect(fires(40, 31, 2, shape([[34, 40], [38, 40], [38, 20]]))).toBe(false);
  });

  it('a rocket kills, and the turret itself does not', () => {
    const hit = run([turret(30, 38)], 40);
    hit.hold({}, 3);
    expect(hit.dead).toBe(true);
    const touch = run([turret(30, 39.5), box(31, 30, 1, 8)], 24);
    const [t] = touch.w.hunters.turrets;
    t!.on = false;
    expect(touch.hold({ move: 1 }, 3, (c) => c.x > 34)).toBe(true);
  });

  it('a rocket turns after the character, but not at once, and does not fly for ever', () => {
    const w = level(turret(30, 20, { range: 40 }));
    const [t] = w.hunters.turrets;
    watch(w, 1, 40, 21, () => t!.rocket !== null);
    expect(t!.rocket!.angle).toBeCloseTo(0, 1);
    // Now behind it.
    watch(w, 0.5, 20, 21);
    expect(Math.abs(t!.rocket!.angle)).toBeCloseTo(1.1, 1);
    // Always turning about someone too near to hit.
    let longest = 0;
    const [x, y] = [t!.rocket!.x, t!.rocket!.y + 1.2];
    watch(w, 10, x, y, () => ((longest = Math.max(longest, t!.rocket?.age ?? 0)), false));
    expect(longest).toBeLessThanOrEqual(ROCKET_LIFE);
  });
});

describe('waiting and coming back', () => {
  it('what is wired does nothing, and does no harm, until its trigger is on', () => {
    const lever = trigger('lever', 5, FLOOR - 1);
    const things = [crusher(20, 30, 's'), chaser(30, 36), turret(44, 30)];
    const wires = things.map((e) => wire(lever, e));
    const calm = run([lever, ...things, ...wires], 5);
    expect(calm.hold({ move: 1 }, 15, (c) => c.x > 60)).toBe(true);
    expect(calm.w.hunters.chasers[0]).toMatchObject({ x: 30, y: 36 });
    const live = run([lever, ...things, ...wires], 5);
    live.hold({ use: true }, 0.1);
    expect([live.w.hunters.crushers[0]!.block.on, live.w.hunters.chasers[0]!.on, live.w.hunters.turrets[0]!.on]).toEqual([true, true, true]);
    expect(live.hold({ move: 1 }, 15, (c) => c.x > 60)).toBe(false);
  });

  it('a respawn puts them all back, also at a save point', () => {
    const icon = (kind: string, x: number) => ({ id: kind, type: 'item', kind, x: x * TILE, y: (FLOOR - 0.5) * TILE, size: TILE, label: '', givesRequirementId: null, requirementId: null }) as LevelElement;
    const w = level(icon('save', 12), crusher(16, 20, 's', { range: 30 }), chaser(20, 26, { range: 30 }), turret(30, 20, { range: 30 }));
    const s = new PlaySession({ world: w, kit: kitWith(FRESH), exits: [], height: 2, start: { x: 10, y: FLOOR }, screen: { width: 32, height: 18 }, zones: [] });
    const none = { move: 0, run: false, jump: false, down: false, dash: false, grab: false, up: false, upJumps: false, use: false, tilt: 0 } satisfies Controls;
    const play = (n: number, move: number) => {
      (s as unknown as { controls: Controls }).controls = { ...none, move };
      for (let i = 0; i < n; i++) (s as unknown as { tick(): void }).tick();
    };
    play(60, 1);
    play(40, 0);
    expect(s.frame().savedAt).toBe('save');
    const { chasers, crushers, turrets } = w.hunters;
    expect(chasers[0]!.y).toBeGreaterThan(26);
    s.respawn();
    expect(chasers[0]).toMatchObject({ x: 20, y: 26, doing: 'rest' });
    expect(crushers[0]!.block).toMatchObject({ x: 16, y: 20 });
    expect(turrets[0]).toMatchObject({ rocket: null, seen: 0 });
    expect(w.hunters.bursts).toEqual([]);
  });
});

describe('anything goes', () => {
  it('never ends up in the ground, drones always get home, and the same controls give the same run', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const make = () => {
        const { next: r } = rng(seed);
        const between = (a: number, b: number) => a + r() * (b - a);
        const things: LevelElement[] = [];
        for (let i = 0; i < 8; i++) things.push(box(Math.floor(between(0, 90)), Math.floor(between(10, 38)), 4, 2));
        for (let i = 0; i < 4; i++) {
          const [x, y] = [between(5, 90), between(10, 36)];
          things.push(shape([[x, y], [x + between(3, 9), y + between(-3, 3), 1], [x + between(1, 5), y + between(3, 6), 1]]));
        }
        for (let i = 0; i < 4; i++) things.push(crusher(between(5, 95), between(5, 38), (['n', 'e', 's', 'w'] as const)[Math.floor(r() * 4)] as Side), chaser(between(5, 95), between(5, 38)), turret(between(5, 95), between(5, 38)));
        const s = run(things, 50, 5, { ...ALL }, bodyOf(between(1, 3)));
        const trail: number[] = [];
        let deep = 0;
        for (let i = 0; i < 40 && !s.dead; i++) {
          s.hold({ move: Math.floor(r() * 3) - 1, run: r() < 0.5, jump: r() < 0.4, dash: r() < 0.2 }, 0.15);
          if (!s.dead) deep = Math.max(deep, s.inGround);
          trail.push(s.c.x, s.c.y, ...s.w.hunters.chasers.flatMap((c) => [c.x, c.y]), ...s.w.hunters.crushers.flatMap((c) => [c.block.x, c.block.y]));
        }
        // With nobody about, everything goes home.
        for (const h of [...s.w.hunters.chasers, ...s.w.hunters.turrets, ...s.w.hunters.crushers]) (h as { range: number }).range = 0;
        watch(s.w, 60, 50, 5);
        const home = s.w.hunters.chasers.every((c) => c.x === c.home.x && c.y === c.home.y) && s.w.hunters.crushers.every((c) => Math.hypot(c.block.x - c.home.x, c.block.y - c.home.y) < 1e-6);
        return { trail, deep, home };
      };
      const [a, b] = [make(), make()];
      expect(a.trail, `seed ${seed}`).toEqual(b.trail);
      expect(a.deep, `seed ${seed}`).toBeLessThan(0.03);
      expect(a.home, `seed ${seed}`).toBe(true);
      expect(a.trail.every(Number.isFinite), `seed ${seed}`).toBe(true);
    }
  });
});

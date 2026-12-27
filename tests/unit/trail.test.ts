import { describe, expect, it } from 'vitest';
import { NO_CONTROLS, TICK } from '../../src/play/character';
import { PlaySession } from '../../src/play/session';
import { ATTEMPTS, LONGEST, MOST, thinned, Trail, Trails } from '../../src/play/trail';
import type { BlockElement } from '../../src/model/types';
import { box, kitWith, MOVES, TILE, world } from './helpers/play';
import { Go, worldOf } from './helpers/rooms';

const session = () => new PlaySession({ world: world(60, 30, [box(0, 28, 20, 2), box(20, 29, 40, 1, 'kill')]), kit: kitWith(MOVES), exits: [], height: 2, screen: { width: 32, height: 18 }, zones: [], start: { x: 5, y: 28 } });
/** Runs a session for some seconds with one set of controls. */
function go(s: PlaySession, clock: { now: number }, seconds: number, controls = {}): void {
  s.control(clock.now, { ...NO_CONTROLS, ...controls });
  for (const end = clock.now + seconds * 1000; clock.now < end; clock.now += 1000 / 60) s.advance(clock.now);
}

describe('run trails', () => {
  it('follow the middle of the body, one line for each attempt, and mark deaths', () => {
    const s = session();
    const clock = { now: 0 };
    s.advance(0);
    go(s, clock, 0.5);
    go(s, clock, 0.5, { move: 1 });
    let [first] = s.trail.attempts;
    expect(s.trail.attempts).toHaveLength(1);
    expect(first!.died).toBe(false);
    expect(first!.points[0]).toBeCloseTo(5, 1);
    expect(first!.points[1]).toBeCloseTo(27, 1);
    expect(Math.abs(first!.points.at(-2)! - s.character.x)).toBeLessThan(1);
    go(s, clock, 6, { move: 1, run: true });
    expect(s.deaths).toBeGreaterThan(0);
    const all = s.trail.attempts;
    expect(all.length).toBe(Math.min(ATTEMPTS, s.deaths + 1));
    [first] = all;
    expect(first!.died).toBe(true);
    expect(first!.points.at(-2)!).toBeGreaterThan(20);
    // The next one begins where it came back.
    expect(all[1]!.points[0]).toBeCloseTo(5, 0);
    expect(all.at(-1)!.died).toBe(false);
  });

  it('end without a cross when you go back yourself', () => {
    const s = session();
    const clock = { now: 0 };
    s.advance(0);
    go(s, clock, 0.5, { move: 1 });
    s.respawn();
    go(s, clock, 0.5, { move: -1 });
    expect(s.trail.attempts.map((a) => a.died)).toEqual([false, false]);
  });

  it('are only the last few, and of a long one only the end', () => {
    const t = new Trail();
    for (let n = 0; n < 9; n++) {
      for (let i = 0; i < 40; i++) t.mark(n, i);
      t.end({ x: n, y: 40 });
    }
    expect(t.attempts.map((a) => a.points[0])).toEqual([4, 5, 6, 7, 8]);
    for (let i = 0; i < 200 / TICK; i++) t.mark(i, 0);
    const last = t.attempts.at(-1)!;
    expect(last.points.length).toBeLessThanOrEqual(LONGEST * 2.5);
    expect(last.points.at(-2)).toBeGreaterThan(200 / TICK - 10);
  });
});

/** How far a place is from a line. */
function off(points: readonly number[], x: number, y: number): number {
  let best = Infinity;
  for (let i = 2; i < points.length; i += 2) {
    const [ax, ay, bx, by] = [points[i - 2]!, points[i - 1]!, points[i]!, points[i + 1]!];
    const long = (bx - ax) ** 2 + (by - ay) ** 2;
    const share = long > 0 ? Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / long)) : 0;
    best = Math.min(best, Math.hypot(x - ax - share * (bx - ax), y - ay - share * (by - ay)));
  }
  return best;
}

describe('a finished line', () => {
  it('has far fewer points, and is still where the character was', () => {
    const jump = Array.from({ length: 200 }, (_, i) => (i < 100 ? [i / 10, 5] : [i / 10, 5 - 4 * Math.sin(((i - 100) / 100) * Math.PI)])).flat();
    const line = thinned(jump);
    expect(line.length).toBeLessThan(jump.length / 5);
    expect(line.slice(0, 2)).toEqual(jump.slice(0, 2));
    expect(line.slice(-2)).toEqual(jump.slice(-2));
    for (let i = 0; i < jump.length; i += 2) expect(off(line, jump[i]!, jump[i + 1]!)).toBeLessThan(0.031);
  });

  it('is quick to make, also when it is long and no point can be left out', () => {
    const wild = Array.from({ length: LONGEST * 1.25 }, (_, i) => [i, (i % 2) * 5]).flat();
    let best = Infinity;
    for (let n = 0; n < 5; n++) {
      const t0 = performance.now();
      expect(thinned(wild)).toHaveLength(wild.length);
      best = Math.min(best, performance.now() - t0);
    }
    expect(best).toBeLessThan(12);
    // One point is a line too.
    expect(thinned([4, 5])).toEqual([4, 5]);
  });

  it('keeps a way back over itself', () => {
    expect(thinned([0, 0, 1, 0, 2, 0, 3, 0, 2, 0, 1, 0])).toEqual([0, 0, 3, 0, 1, 0]);
  });
});

describe('trails in every room', () => {
  const RIGHT = { move: 1 } as const;
  const LEFT = { move: -1 } as const;
  const floor = (id: string, y: number): BlockElement => ({ id, type: 'block', rects: [{ x: 0, y: y * TILE, width: 32 * TILE, height: (16 - y) * TILE }] });
  /** Two rooms next to each other whose levels are measured from different places. */
  const two = () =>
    new Go(
      worldOf(
        { a: { at: [0, 0, 32, 16], has: [floor('f', 12)] }, b: { at: [32, 4, 32, 16], has: [floor('g', 8)] } },
        [{ room: 'a', side: 'e', from: 8, long: 4 }],
      ),
      'a',
    );

  it('are kept for each room, and meet at the door', () => {
    const go = two();
    expect(go.into('b', RIGHT)).toBe(true);
    go.hold(RIGHT, 1);
    const [ab] = [go.s.room.origin.y];
    const all = go.s.trails.finish();
    expect([...all.keys()]).toEqual(['a', 'b']);
    const [a, b] = [all.get('a')![0]!.points, all.get('b')![0]!.points];
    expect(a.at(-2)!).toBeCloseTo(b[0]! + 32, 5);
    expect(a.at(-1)!).toBeCloseTo(b[1]! + ab, 5);
    // The door is where the wall is.
    expect(b[0]!).toBeCloseTo(0, 0);
  });

  it('coming back adds a pass, with the ones before it still there', () => {
    const go = two();
    go.into('b', RIGHT);
    go.hold(RIGHT, 0.5);
    go.into('a', LEFT);
    go.hold(LEFT, 0.5);
    expect(go.s.frame().attempts).toHaveLength(2);
    go.into('b', RIGHT);
    go.hold(RIGHT, 0.3);
    go.s.respawn();
    go.hold(RIGHT, 0.5);
    const all = go.s.trails.finish();
    expect([all.get('a')!.length, all.get('b')!.length]).toEqual([2, 3]);
    expect([...all.values()].flat().every((t) => !t.died)).toBe(true);
  });

  it('starting elsewhere with a click keeps them', () => {
    const go = two();
    go.into('b', RIGHT);
    go.hold(RIGHT, 0.5);
    go.s.place({ x: 20, y: 8 });
    go.hold(RIGHT, 0.5);
    expect([...go.s.trails.finish()].map(([id, l]) => [id, l.length])).toEqual([['a', 1], ['b', 2]]);
  });

  it('of a very long go lose the oldest passes first', () => {
    const t = new Trails('0');
    // Wild lines, of which no point can be left out.
    const wild = () => {
      for (let i = 0; i < 1000; i++) t.now.add(i, (i % 2) * 5);
    };
    for (let n = 1; n <= 200; n++) {
      wild();
      t.enter(String(n), { x: 0, y: 0 });
    }
    const all = t.finish();
    const points = [...all.values()].flat().reduce((n, a) => n + a.points.length / 2, 0);
    expect(points).toBeLessThanOrEqual(MOST);
    expect(points).toBeGreaterThan(MOST * 0.7);
    const ids = [...all.keys()].map(Number);
    expect(ids).toEqual(Array.from({ length: ids.length }, (_, i) => 200 - ids.length + i));
  });
});

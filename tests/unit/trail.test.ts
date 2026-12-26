import { describe, expect, it } from 'vitest';
import { NO_CONTROLS, TICK } from '../../src/play/character';
import { PlaySession } from '../../src/play/session';
import { ATTEMPTS, LONGEST, Trail } from '../../src/play/trail';
import { box, kitWith, MOVES, world } from './helpers/play';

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

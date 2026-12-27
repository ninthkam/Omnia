import { NO_CONTROLS, TICK, type Character, type Controls } from '../../src/play/character';
import type { PlaySession } from '../../src/play/session';

/**
 * Plays the sample level from start to finish, as a list of what to hold and
 * until when. Runs are always the same, so the unit tests and the speed test
 * in the browser both use it. If the course in `src/samples/sampleLevel.ts`
 * changes, this has to change with it.
 */

export interface Step {
  name: string;
  hold: Partial<Controls> | ((c: Character, s: PlaySession) => Partial<Controls>);
  until: (c: Character, s: PlaySession) => boolean;
}

/** Longest a step may take, in seconds. */
const LONGEST = 12;

const RIGHT = { move: 1, run: true };
const LEFT = { move: -1, run: true };
const step = (name: string, hold: Step['hold'], until: Step['until']): Step => ({ name, hold, until });
const mover = (s: PlaySession, near: number) => s.setup.world.travel.movers.filter((m) => !m.strip).reduce((a, b) => (Math.abs(b.track.points[0]!.x - near) < Math.abs(a.track.points[0]!.x - near) ? b : a));
const item = (s: PlaySession, label: string) => s.setup.world.items.list.find((i) => i.label === label)!;

export const COURSE: readonly Step[] = [
  // The top floor.
  step('run over the hill and up the slope', RIGHT, (c) => c.x > 31.2),
  step('jump the pit', { ...RIGHT, jump: true }, (c) => c.grounded && c.x > 38.4),
  step('cross the crumbling ground', RIGHT, (c) => c.x > 60),
  step('stop', {}, (c) => c.vx === 0),
  step('onto the bumper', (c) => ({ move: c.x < 63.5 ? 0.6 : 0, jump: true }), (c) => c.y < 11.5),
  step('bounce', { move: 1 }, (c) => c.grounded && c.x > 67.2 && c.y < 10.1),
  step('down the other side', RIGHT, (c) => c.grounded && c.y > 15.9),
  step('up to the cracked wall', RIGHT, (c) => c.x > 75),
  step('dash through it', { ...RIGHT, dash: true }, (c) => c.x > 81),
  step('save, and on under the first wall', RIGHT, (c) => c.x > 88.2),
  step('jump', { ...RIGHT, jump: true }, (c) => c.wallSide === 1 && c.y < 14),
  step('let go', RIGHT, () => true),
  step('kick to the left', { move: -1, run: true, jump: true }, (c) => c.wallSide === -1 && c.vx <= 0),
  step('let go', LEFT, () => true),
  step('kick to the right', { move: 1, run: true, jump: true }, (c) => c.wallSide === 1 && c.vx >= 0 && c.x > 90),
  step('let go', RIGHT, () => true),
  step('kick to the left again', { move: -1, run: true, jump: true }, (c) => c.wallSide === -1 && c.vx <= 0),
  step('let go', LEFT, () => true),
  step('over the top', { move: 1, run: true, jump: true }, (c) => (c.grounded && c.y < 5.1) || (c.wallSide === 1 && c.x > 90)),
  step('onto the wall', RIGHT, (c) => c.grounded && c.x > 94.4),
  step('jump off', { ...RIGHT, jump: true }, (c) => c.vy > -2 && !c.grounded),
  step('let go', RIGHT, () => true),
  step('glide over the spikes', { ...RIGHT, jump: true }, (c) => c.x > 109),
  step('land', {}, (c) => c.grounded),
  step('through the trap door', { move: 1 }, (c) => c.y > 18),
  // The middle floor.
  step('fall into the pool', {}, (c) => c.wet),
  step('swim down for the Deep Breath', (c) => ({ move: Math.sign(116 - c.x) * (Math.abs(116 - c.x) > 0.3 ? 1 : 0), down: true }), (_, s) => item(s, 'Deep Breath').on),
  step('into the tunnel', (c) => ({ move: -1, down: c.y < 37 }), (c) => c.x < 96),
  step('up to the bank', { move: -1, up: true }, (c) => c.x < 92.6 && c.y < 33.5),
  step('leap out', { move: -1, up: true, jump: true }, (c) => c.grounded && c.x < 91.8),
  step('up to the climbable wall', LEFT, (c) => c.x < 84.8),
  step('climb', { move: -1, grab: true, up: true }, (c) => c.grounded && c.y < 23.1),
  step('over the top and onto the launch pad', { move: -1 }, (c) => !c.grounded && c.vy < -5),
  step('fly', {}, (c) => c.grounded && c.y < 29.1),
  step('up to the lever', (c) => ({ move: Math.sign(62.5 - c.x) }), (c) => Math.abs(c.x - 62.5) < 0.3),
  step('pull it', { use: true }, (_, s) => s.setup.world.signals.triggers.some((t) => t.kind === 'lever' && t.on)),
  step('wait for the ferry', (c) => ({ move: c.x > 60.6 ? -1 : 0 }), (_, s) => mover(s, 58).dx > 0 && mover(s, 58).x > 57.6),
  step('onto the ferry', LEFT, (c, s) => c.ride === mover(s, 58) && c.x < 59),
  step('ride', {}, (_, s) => mover(s, 58).x < 46.6),
  step('get off and run from the boulder', LEFT, (c) => c.x < 13),
  step('wait on the trap door until the boulder opens it', (c) => ({ move: Math.abs(c.x - 4.5) > 0.5 ? Math.sign(4.5 - c.x) : 0 }), (c) => c.y > 40),
  // The bottom floor.
  step('land', { move: 0.3 }, (c) => c.grounded),
  step('up to the mine', RIGHT, (c) => c.x > 9.6),
  step('jump it', { ...RIGHT, jump: true }, (c) => c.grounded && c.x > 13),
  step('past the second mine', RIGHT, (c) => c.x > 19),
  step('wait for the drone', {}, (c, s) => { const d = s.setup.world.travel.rollers.find((r) => r.kind === 'drone')!; return c.grounded && d.dy < 0 && d.y < 54.5; }),
  step('run under it and the crusher', RIGHT, (c) => c.x > 36.6),
  step('wait for the block', {}, (_, s) => { const m = mover(s, 42.5); return m.y > 57.4 && m.x < 43.5 && m.dx > 0; }),
  step('jump onto it', { ...RIGHT, jump: true }, (c, s) => c.ride === mover(s, 42.5)),
  step('ride', (c, s) => ({ move: Math.max(-1, Math.min(1, mover(s, 42.5).x - c.x)) }), (_, s) => mover(s, 42.5).x > 50.5),
  step('jump off', { ...RIGHT, jump: true }, (c) => c.grounded && c.x > 54.3),
  step('to the first shelter', RIGHT, (c) => c.x > 57.5),
  step('over it', { ...RIGHT, jump: true }, (c) => c.x > 63 && c.grounded),
  step('on', RIGHT, (c) => c.x > 69.5),
  step('over the second', { ...RIGHT, jump: true }, (c) => c.x > 75 && c.grounded),
  step('into the wind', (c) => ({ move: c.x < 80.2 ? 1 : 0, run: c.x < 79 }), (c) => c.x > 80 && Math.abs(c.vx) < 1),
  step('jump', { jump: true }, (c) => c.vy < 0),
  step('let go', {}, (c) => c.y < 58),
  step('glide up', { jump: true }, (c) => c.y < 48.5),
  step('onto the ledge', (c) => ({ move: 1, jump: c.x < 84.5 }), (c) => c.grounded && c.x > 84.5),
  step('take the key', RIGHT, (_, s) => item(s, 'Red Key').on),
  step('down', RIGHT, (c) => c.grounded && c.y > 59.9),
  step('open the lock', RIGHT, (_, s) => item(s, 'Red lock').on),
  step('wait for the lift', (c) => ({ move: c.x < 100.2 ? 1 : 0 }), (_, s) => mover(s, 102.5).dy > 0 && mover(s, 102.5).y > 59.2),
  step('onto the lift', (c) => ({ move: c.x < 102.2 ? 1 : 0, run: true }), (c, s) => c.ride === mover(s, 102.5) && c.x > 101.9),
  step('ride up', {}, (_, s) => mover(s, 102.5).y < 47.9),
  step('over the wall', RIGHT, (c) => c.grounded && c.y > 59.9),
  step('beat the Warden and leave', RIGHT, (_, s) => s.room !== s.rooms.first),
  // The Lookout.
  step('look round', RIGHT, (c) => c.x > 20),
  step('stop', {}, (c) => c.vx === 0),
];

/** Holds what the course asks for, tick by tick. */
export class CourseRunner {
  private at = 0;
  private since = 0;
  /** What went wrong, if anything did. */
  failed: string | null = null;

  constructor(private readonly steps: readonly Step[] = COURSE) {}

  get done(): boolean {
    return this.at >= this.steps.length;
  }

  /** What to hold in the next tick. */
  next(s: PlaySession): Controls {
    const c = s.character;
    const now = this.steps[this.at];
    if (!now || this.failed) return NO_CONTROLS;
    const where = `"${now.name}" at (${c.x.toFixed(1)}, ${c.y.toFixed(1)})`;
    if (s.deaths > 0) this.failed = `died in ${where}`;
    else if (this.since > 0 && now.until(c, s)) {
      this.at++;
      this.since = 0;
      return this.next(s);
    } else if (this.since > LONGEST / TICK) this.failed = `got stuck in ${where}`;
    this.since++;
    return { ...NO_CONTROLS, ...(typeof now.hold === 'function' ? now.hold(c, s) : now.hold) };
  }
}

/** Plays a session by the course from now on: its clock goes on as usual, but the controls come from here. */
export function steer(s: PlaySession, runner = new CourseRunner()): CourseRunner {
  const inside = s as unknown as { takeControls: () => void; controls: Controls };
  inside.takeControls = () => void (inside.controls = runner.next(s));
  return runner;
}

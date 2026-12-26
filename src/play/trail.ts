/**
 * The way the character went in the last few attempts. It is part of a run and
 * never of the document. Measured in tiles.
 */

export interface Attempt {
  /** Where the middle of the body was, as x and y in turn. */
  readonly points: readonly number[];
  /** Whether it died at the last one. */
  readonly died: boolean;
}

/** How many attempts are shown, with the one that goes on. */
export const ATTEMPTS = 5;
/** Ticks from one mark to the next, and how long an attempt can get: the last minute of moving. */
const EVERY = 4;
export const LONGEST = 60 * 30;
/** Standing still leaves no marks. */
const MOVED = 0.02;

export class Trail {
  private list: { points: number[]; died: boolean }[] = [];
  private ticks = 0;

  /** A tick has passed. */
  mark(x: number, y: number): void {
    if (this.ticks++ % EVERY === 0) this.add(x, y);
  }

  private add(x: number, y: number): void {
    const { points } = this.list.at(-1) ?? this.begin();
    const n = points.length;
    if (n > 0 && Math.hypot(points[n - 2]! - x, points[n - 1]! - y) < MOVED) return;
    points.push(x, y);
    // Cut a good piece at a time, as cutting is slow.
    if (points.length > LONGEST * 2.5) points.splice(0, points.length - LONGEST * 2);
  }

  private begin(): { points: number[]; died: boolean } {
    const next = { points: [], died: false };
    this.list.push(next);
    // One more than is shown, as this one has not gone anywhere yet.
    if (this.list.length > ATTEMPTS + 1) this.list.shift();
    return next;
  }

  /** The attempt is over, here if it died. One that went nowhere is not kept. */
  end(died: { x: number; y: number } | null): void {
    const last = this.list.at(-1);
    if (!last) return;
    if (died) {
      last.points.push(died.x, died.y);
      last.died = true;
    }
    if (last.points.length < 4) this.list.pop();
    this.ticks = 0;
    if (this.list.length > 0) this.begin();
  }

  /** The attempts so far, the oldest first. */
  get attempts(): readonly Attempt[] {
    return this.list.filter((a) => a.points.length >= 4).slice(-ATTEMPTS);
  }
}

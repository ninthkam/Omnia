import type { Rect } from '../model/types';

/**
 * Snapping to other rooms, smart guides and distances.
 *
 * Targets are plain rectangles (the parts of nearby rooms). A moving
 * rectangle offers "probes" on each axis: its near edge (min), centre (mid)
 * and far edge (max). Edge probes snap to target edges; the centre snaps to
 * target centres.
 *
 * Priority (from the design): edges and corners of rooms beside the moving
 * rectangle first (the target lies alongside it on the other axis, so the
 * two would touch or line up wall to wall), then alignment with rooms
 * further away. Grid snapping, when on, comes before both and is handled by
 * the caller.
 */

export type Probe = 'min' | 'mid' | 'max';

export interface Probes {
  x: readonly Probe[];
  y: readonly Probe[];
}

export const ALL_PROBES: Probes = { x: ['min', 'mid', 'max'], y: ['min', 'mid', 'max'] };

/** A guide line: `axis: 'x'` is a vertical line at x = `at`, running from y = `from` to `to`. */
export interface Guide {
  axis: 'x' | 'y';
  at: number;
  from: number;
  to: number;
}

/** A gap to the nearest room: `axis: 'x'` runs from x = `from` to `to` at height y = `at`. */
export interface Gap {
  axis: 'x' | 'y';
  from: number;
  to: number;
  at: number;
}

interface Span {
  lo: number;
  hi: number;
}

const EPS = 1e-6;

function span(r: Rect, axis: 'x' | 'y'): Span {
  return axis === 'x' ? { lo: r.x, hi: r.x + r.width } : { lo: r.y, hi: r.y + r.height };
}

function probeValue(s: Span, p: Probe): number {
  return p === 'min' ? s.lo : p === 'max' ? s.hi : (s.lo + s.hi) / 2;
}

function spansNear(a: Span, b: Span, slack: number): boolean {
  return a.lo <= b.hi + slack && b.lo <= a.hi + slack;
}

/**
 * The offset along one axis that snaps the moving rectangle to the best
 * target within `threshold`, or 0 if none is close enough.
 */
function snapAxis(moving: Rect, targets: readonly Rect[], probes: readonly Probe[], axis: 'x' | 'y', threshold: number): number {
  if (probes.length === 0) return 0;
  const other = axis === 'x' ? 'y' : 'x';
  const m = span(moving, axis);
  const mo = span(moving, other);
  let best = 0;
  let bestRank = Infinity;
  let bestDist = Infinity;
  const consider = (d: number, rank: number) => {
    const dist = Math.abs(d);
    if (dist > threshold) return;
    if (rank < bestRank || (rank === bestRank && dist < bestDist)) {
      best = d;
      bestRank = rank;
      bestDist = dist;
    }
  };
  for (const t of targets) {
    const ts = span(t, axis);
    const beside = spansNear(mo, span(t, other), threshold);
    for (const p of probes) {
      const v = probeValue(m, p);
      if (p === 'mid') {
        consider((ts.lo + ts.hi) / 2 - v, 1);
      } else {
        const rank = beside ? 0 : 1;
        consider(ts.lo - v, rank);
        consider(ts.hi - v, rank);
      }
    }
  }
  return best;
}

/** Offset that snaps `moving` to nearby target edges, corners and alignments. */
export function smartSnap(moving: Rect, targets: readonly Rect[], probes: Probes, threshold: number): { dx: number; dy: number } {
  return {
    dx: snapAxis(moving, targets, probes.x, 'x', threshold),
    dy: snapAxis(moving, targets, probes.y, 'y', threshold),
  };
}

/**
 * Guide lines for every edge or centre of `r` that lines up exactly with a
 * target's. Each line runs to the nearest target lined up with it, so a busy
 * map does not fill with long lines.
 */
export function alignmentGuides(r: Rect, targets: readonly Rect[], probes: Probes = ALL_PROBES): Guide[] {
  const guides: Guide[] = [];
  for (const axis of ['x', 'y'] as const) {
    const other = axis === 'x' ? 'y' : 'x';
    const m = span(r, axis);
    const mo = span(r, other);
    for (const p of probes[axis]) {
      const v = probeValue(m, p);
      let nearest: Span | null = null;
      let nearestDist = Infinity;
      for (const t of targets) {
        const ts = span(t, axis);
        const hit = p === 'mid' ? Math.abs((ts.lo + ts.hi) / 2 - v) < EPS : Math.abs(ts.lo - v) < EPS || Math.abs(ts.hi - v) < EPS;
        if (!hit) continue;
        const to = span(t, other);
        const dist = Math.max(0, to.lo - mo.hi, mo.lo - to.hi);
        if (dist < nearestDist) {
          nearest = to;
          nearestDist = dist;
        }
      }
      if (nearest) guides.push({ axis, at: v, from: Math.min(mo.lo, nearest.lo), to: Math.max(mo.hi, nearest.hi) });
    }
  }
  return guides;
}

/**
 * The gap from `r` to the nearest target on each side (left, right, up,
 * down), counting only targets that sit alongside it, and only gaps up to
 * `maxDistance`.
 */
export function nearestGaps(r: Rect, targets: readonly Rect[], maxDistance: number): Gap[] {
  const gaps: Gap[] = [];
  for (const axis of ['x', 'y'] as const) {
    const other = axis === 'x' ? 'y' : 'x';
    const m = span(r, axis);
    const mo = span(r, other);
    let before: { gap: number; edge: number; at: number } | null = null;
    let after: { gap: number; edge: number; at: number } | null = null;
    for (const t of targets) {
      const to = span(t, other);
      const lo = Math.max(mo.lo, to.lo);
      const hi = Math.min(mo.hi, to.hi);
      if (hi - lo <= EPS) continue; // not alongside
      const ts = span(t, axis);
      const at = (lo + hi) / 2;
      const gapAfter = ts.lo - m.hi;
      if (gapAfter > EPS && gapAfter <= maxDistance && (!after || gapAfter < after.gap)) after = { gap: gapAfter, edge: ts.lo, at };
      const gapBefore = m.lo - ts.hi;
      if (gapBefore > EPS && gapBefore <= maxDistance && (!before || gapBefore < before.gap)) before = { gap: gapBefore, edge: ts.hi, at };
    }
    if (before) gaps.push({ axis, from: before.edge, to: m.lo, at: before.at });
    if (after) gaps.push({ axis, from: m.hi, to: after.edge, at: after.at });
  }
  return gaps;
}

/** Which probes a resize handle moves: the edges it drags. */
export function handleProbes(handle: string): Probes {
  return {
    x: handle.includes('e') ? ['max'] : handle.includes('w') ? ['min'] : [],
    y: handle.includes('s') ? ['max'] : handle.includes('n') ? ['min'] : [],
  };
}

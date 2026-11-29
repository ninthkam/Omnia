import { describe, expect, it } from 'vitest';
import { fuseRects, outlineContains, signedArea, type IdRect } from '../../src/geometry/outline';
import { rng } from './helpers/rng';

const R = (id: string, x: number, y: number, w: number, h: number): IdRect => ({ id, x, y, width: w, height: h });
const insideAny = (rects: IdRect[], x: number, y: number) =>
  rects.some((r) => x > r.x && x < r.x + r.width && y > r.y && y < r.y + r.height);

describe('fusing rectangles into outlines', () => {
  it('one rectangle is one clockwise loop of four corners', () => {
    const o = fuseRects([R('a', 0, 0, 4, 2)]);
    expect(o.loops).toHaveLength(1);
    expect(o.loops[0]!.points).toEqual([
      { x: 0, y: 0 },
      { x: 4, y: 0 },
      { x: 4, y: 2 },
      { x: 0, y: 2 },
    ]);
    expect(o.loops[0]!.hole).toBe(false);
    expect(signedArea(o.loops[0]!.points)).toBe(8);
  });

  it('an L shape is one loop of six corners', () => {
    const o = fuseRects([R('a', 0, 0, 4, 2), R('b', 0, 2, 2, 2)]);
    expect(o.loops).toHaveLength(1);
    expect(o.loops[0]!.points).toHaveLength(6);
  });

  it('overlapping and side-by-side parts fuse with no internal walls', () => {
    const o = fuseRects([R('a', 0, 0, 3, 3), R('b', 2, 0, 3, 3), R('c', 5, 0, 2, 3)]);
    expect(o.loops).toHaveLength(1);
    expect(o.loops[0]!.points).toHaveLength(4);
    expect(signedArea(o.loops[0]!.points)).toBe(21);
  });

  it('a ring has an outer loop and a hole running the other way', () => {
    const o = fuseRects([R('t', 0, 0, 6, 2), R('b', 0, 4, 6, 2), R('l', 0, 2, 2, 2), R('r', 4, 2, 2, 2)]);
    expect(o.loops).toHaveLength(2);
    const hole = o.loops.find((l) => l.hole)!;
    expect(signedArea(hole.points)).toBe(-4);
    expect(outlineContains(o, 3, 3)).toBe(false);
    expect(outlineContains(o, 1, 1)).toBe(true);
  });

  it('parts touching only at a corner stay as two separate loops', () => {
    const o = fuseRects([R('a', 0, 0, 2, 2), R('b', 2, 2, 2, 2)]);
    expect(o.loops).toHaveLength(2);
    for (const l of o.loops) expect(l.points).toHaveLength(4);
  });

  it('parts that do not touch give one loop each', () => {
    expect(fuseRects([R('a', 0, 0, 1, 1), R('b', 5, 5, 1, 1)]).loops).toHaveLength(2);
  });

  it('each edge records which side of which part it lies on', () => {
    const o = fuseRects([R('a', 0, 0, 4, 2), R('b', 4, 0, 2, 2)]);
    const top = o.loops[0]!.edges.find((e) => e.side === 'n')!;
    expect(top.a).toEqual({ x: 0, y: 0 });
    expect(top.b).toEqual({ x: 6, y: 0 });
    expect(top.sources).toEqual([
      { partId: 'a', side: 'n', from: 0, to: 4 },
      { partId: 'b', side: 'n', from: 4, to: 6 },
    ]);
    const east = o.loops[0]!.edges.find((e) => e.side === 'e')!;
    expect(east.sources).toEqual([{ partId: 'b', side: 'e', from: 0, to: 2 }]);
  });

  it('empty or zero-size input gives no loops', () => {
    expect(fuseRects([]).loops).toEqual([]);
    expect(fuseRects([R('a', 0, 0, 0, 5)]).loops).toEqual([]);
  });

  for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
    it(`random parts: a point is inside the outline exactly when it is inside a part (seed ${seed})`, () => {
      const r = rng(seed);
      const rects = Array.from({ length: r.int(1, 12) }, (_, i) => R(`p${i}`, r.int(0, 12), r.int(0, 12), r.int(1, 6), r.int(1, 6)));
      const o = fuseRects(rects);
      for (let x = -0.5; x < 19; x += 0.5) {
        for (let y = -0.5; y < 19; y += 0.5) {
          if (Number.isInteger(x) || Number.isInteger(y)) continue; // stay off grid lines
          expect(outlineContains(o, x, y)).toBe(insideAny(rects, x, y));
        }
      }
      // Every loop is closed and axis-aligned, with no two edges in a row on the same side.
      for (const loop of o.loops) {
        loop.edges.forEach((e, i) => {
          const next = loop.edges[(i + 1) % loop.edges.length]!;
          expect(next.a).toEqual(e.b);
          expect(e.a.x === e.b.x || e.a.y === e.b.y).toBe(true);
          if (loop.edges.length > 1) expect(next.side).not.toBe(e.side);
        });
        expect(loop.hole).toBe(signedArea(loop.points) < 0);
      }
    });
  }
});

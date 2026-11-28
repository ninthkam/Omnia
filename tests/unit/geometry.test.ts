import { describe, expect, it } from 'vitest';
import { isSnapActive, snapPoint, snapStep, snapValue } from '../../src/geometry/snap';
import { DEFAULT_GRID } from '../../src/model/project';
import { gridLevels, MIN_LINE_PX } from '../../src/render/gridLevels';
import { clampZoom, fitRect, MAX_ZOOM, MIN_ZOOM, panBy, screenToWorld, worldToScreen, zoomAt } from '../../src/view/camera';

describe('snapping', () => {
  const grid = { ...DEFAULT_GRID, cellSize: 32 };

  it('snaps to full, half and quarter cells', () => {
    expect(snapStep({ cellSize: 32, snapDivision: 1 })).toBe(32);
    expect(snapStep({ cellSize: 32, snapDivision: 2 })).toBe(16);
    expect(snapStep({ cellSize: 32, snapDivision: 4 })).toBe(8);
    expect(snapPoint({ x: 47, y: 49 }, { ...grid, snapDivision: 1 }, false)).toEqual({ x: 32, y: 64 });
    expect(snapPoint({ x: 47, y: 49 }, { ...grid, snapDivision: 2 }, false)).toEqual({ x: 48, y: 48 });
    expect(snapPoint({ x: 47, y: 49 }, { ...grid, snapDivision: 4 }, false)).toEqual({ x: 48, y: 48 });
  });

  it('handles negative coordinates without -0', () => {
    expect(snapValue(-47, 32)).toBe(-32);
    expect(Object.is(snapValue(-3, 32), 0)).toBe(true);
  });

  it('holding Mod flips the mode', () => {
    expect(isSnapActive({ mode: 'snap' }, false)).toBe(true);
    expect(isSnapActive({ mode: 'snap' }, true)).toBe(false);
    expect(isSnapActive({ mode: 'guide' }, false)).toBe(false);
    expect(isSnapActive({ mode: 'guide' }, true)).toBe(true);
    expect(snapPoint({ x: 47, y: 49 }, { ...grid, mode: 'guide' }, false)).toEqual({ x: 47, y: 49 });
    expect(snapPoint({ x: 47, y: 49 }, { ...grid, mode: 'guide' }, true)).toEqual({ x: 32, y: 64 });
  });
});

describe('camera', () => {
  const cam = { x: 100, y: -50, zoom: 2.5 };

  it('world and screen conversions are inverses', () => {
    const p = { x: 123.4, y: -56.7 };
    const back = screenToWorld(cam, worldToScreen(cam, p));
    expect(back.x).toBeCloseTo(p.x, 9);
    expect(back.y).toBeCloseTo(p.y, 9);
  });

  it('zooming keeps the point under the cursor fixed', () => {
    const at = { x: 300, y: 200 };
    const before = screenToWorld(cam, at);
    for (const f of [0.5, 1.7, 3]) {
      const after = screenToWorld(zoomAt(cam, at, f), at);
      expect(after.x).toBeCloseTo(before.x, 9);
      expect(after.y).toBeCloseTo(before.y, 9);
    }
  });

  it('zoom is clamped', () => {
    expect(clampZoom(1e-9)).toBe(MIN_ZOOM);
    expect(clampZoom(1e9)).toBe(MAX_ZOOM);
    expect(zoomAt(cam, { x: 0, y: 0 }, 1e6).zoom).toBe(MAX_ZOOM);
  });

  it('panning moves content with the pointer', () => {
    const p = { x: 10, y: 10 };
    const s = worldToScreen(cam, p);
    const moved = worldToScreen(panBy(cam, 40, -20), p);
    expect(moved.x).toBeCloseTo(s.x + 40);
    expect(moved.y).toBeCloseTo(s.y - 20);
  });

  it('fit puts the whole rectangle in view, centred', () => {
    const rect = { x: 0, y: 0, width: 4096, height: 2304 };
    const vp = { width: 1000, height: 700 };
    const c = fitRect(rect, vp, 50);
    const tl = worldToScreen(c, rect);
    const br = worldToScreen(c, { x: rect.width, y: rect.height });
    expect(tl.x).toBeGreaterThanOrEqual(49.99);
    expect(br.x).toBeLessThanOrEqual(950.01);
    expect(tl.y).toBeGreaterThanOrEqual(0);
    expect(br.y).toBeLessThanOrEqual(700);
    expect((tl.x + br.x) / 2).toBeCloseTo(500);
  });
});

describe('grid level of detail', () => {
  it('draws cells and major lines at normal zoom', () => {
    const levels = gridLevels(32, 4, 1);
    expect(levels.map((l) => [l.spacing, l.major])).toEqual([
      [32, false],
      [128, true],
    ]);
    expect(levels[0]!.strength).toBe(1);
  });

  it('never draws lines closer than the minimum spacing, at any zoom', () => {
    for (let zoom = MIN_ZOOM; zoom <= MAX_ZOOM; zoom *= 1.07) {
      for (const [cell, major] of [
        [32, 4],
        [8, 1],
        [1, 2],
        [100, 10],
      ] as const) {
        for (const level of gridLevels(cell, major, zoom)) {
          expect(level.spacing * zoom).toBeGreaterThanOrEqual(MIN_LINE_PX - 1e-9);
          // A 4000px-wide view never needs more than 1000 lines per axis.
          expect(4000 / (level.spacing * zoom)).toBeLessThanOrEqual(1000);
        }
      }
    }
  });

  it('brightness changes smoothly as the zoom crosses a level', () => {
    // Just above and below the point where cells give way to major lines.
    const z = MIN_LINE_PX / 32;
    const above = gridLevels(32, 4, z * 1.001);
    const below = gridLevels(32, 4, z * 0.999);
    expect(above[0]!.strength).toBeLessThan(0.01); // cells have faded out
    expect(below[0]!.spacing).toBe(128); // majors are now the finest level...
    expect(below[0]!.strength).toBe(1); // ...at the same full strength as before
  });
});

import { expect, it } from 'vitest';
import { pointOnCurve, shapeRings } from '../../src/geometry/curves';
import { twiceArea } from '../../src/geometry/polygon';
import type { ShapeElement, Vec } from '../../src/model/types';
import { groundPath } from '../../src/render/terrain';

/** Records a path as points, with curves in 64 steps. */
class Recorder {
  points: Vec[] = [];
  moveTo(x: number, y: number) {
    this.points.push({ x, y });
  }
  lineTo(x: number, y: number) {
    this.points.push({ x, y });
  }
  bezierCurveTo(ax: number, ay: number, bx: number, by: number, x: number, y: number) {
    const from = this.points.at(-1)!;
    for (let i = 1; i <= 64; i++) this.points.push(pointOnCurve(from, [{ x: ax, y: ay }, { x: bx, y: by }], { x, y }, i / 64));
  }
}

it('ground is filled exactly up to its curves, whichever edge the shape starts with', () => {
  // A ramp that sags below the straight line between its points.
  const ramp = [{ x: 112, y: 160 }, { x: 152, y: 148.8, smooth: true }, { x: 184, y: 132 }, { x: 184, y: 192 }, { x: 112, y: 192 }];
  const blob = [{ x: 0, y: 0, smooth: true }, { x: 80, y: 20, smooth: true }, { x: 60, y: 90, smooth: true }, { x: -20, y: 60, smooth: true }];
  for (const ring of [ramp, blob]) {
    for (let turn = 0; turn < ring.length; turn++) {
      const shape = { id: 's', type: 'shape', points: [...ring.slice(turn), ...ring.slice(0, turn)] } as ShapeElement;
      const path = new Recorder();
      groundPath(path as unknown as Path2D, { camera: { x: 0, y: 0, zoom: 1 }, dpr: 8, origin: { x: 0, y: 0 } } as Parameters<typeof groundPath>[1], [shape]);
      // Closing the path as filling does adds nothing to its area.
      const area = Math.abs(twiceArea(path.points)) / 2;
      const real = Math.abs(twiceArea(shapeRings(shape)[0]!)) / 2;
      expect(Math.abs(area - real), `starting at point ${turn}`).toBeLessThan(real * 0.004);
    }
  }
});

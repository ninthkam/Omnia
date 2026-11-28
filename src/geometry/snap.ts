import type { GridSettings, Vec } from '../model/types';

/** Snap step in map units: a full, half or quarter cell. */
export function snapStep(grid: Pick<GridSettings, 'cellSize' | 'snapDivision'>): number {
  return grid.cellSize / grid.snapDivision;
}

/**
 * Whether snapping applies right now. Holding Mod (Cmd on Mac, Ctrl
 * elsewhere) temporarily flips the grid mode.
 */
export function isSnapActive(grid: Pick<GridSettings, 'mode'>, modHeld: boolean): boolean {
  return (grid.mode === 'snap') !== modHeld;
}

export function snapValue(v: number, step: number): number {
  if (!(step > 0)) return v;
  const s = Math.round(v / step) * step;
  return s === 0 ? 0 : s; // avoid -0
}

export function snapPoint(p: Vec, grid: GridSettings, modHeld: boolean): Vec {
  if (!isSnapActive(grid, modHeld)) return p;
  const step = snapStep(grid);
  return { x: snapValue(p.x, step), y: snapValue(p.y, step) };
}

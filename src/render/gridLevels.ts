/**
 * Which grid lines to draw at a zoom level. Keeps the number of lines bounded
 * however far out the user zooms.
 *
 * Line families have spacing cell × r^k (k = 0 is cells, k = 1 is major lines,
 * k = 2 is every r² cells, ...; r = majorEvery, or 4 when there are no major
 * lines). Only the finest family that is at least MIN_LINE_PX apart is drawn,
 * fading in between MIN_LINE_PX and twice that, plus the next coarser family
 * at full strength. Brightness is continuous as the zoom crosses a level.
 */
export interface GridLevel {
  /** Spacing in map units. */
  spacing: number;
  /** 0..1 strength before grid opacity is applied. */
  strength: number;
  /** Major lines use the theme's major boost. */
  major: boolean;
  /** Lines whose index is a multiple of this belong to the coarser level and are skipped. */
  skipEvery: number | null;
}

export const MIN_LINE_PX = 4;
/** Dots are drawn per intersection, so they need wider spacing to stay cheap. */
export const MIN_DOT_PX = 10;

export function gridLevels(
  cellSize: number,
  majorEvery: number,
  zoom: number,
  minPx: number = MIN_LINE_PX,
): GridLevel[] {
  if (!(cellSize > 0) || !(zoom > 0)) return [];
  const hasMajor = Math.round(majorEvery) > 1;
  const r = hasMajor ? Math.round(majorEvery) : 4;

  let k = 0;
  let spacing = cellSize;
  while (spacing * zoom < minPx) {
    spacing *= r;
    k++;
  }
  const px = spacing * zoom;
  const strength = Math.min(1, (px - minPx) / minPx); // fades in from minPx to 2 x minPx
  return [
    { spacing, strength, major: hasMajor && k >= 1, skipEvery: r },
    { spacing: spacing * r, strength: 1, major: hasMajor, skipEvery: null },
  ];
}

/** Index range of grid lines with spacing `s` that fall inside [min, max]. */
export function lineRange(min: number, max: number, s: number): [number, number] {
  return [Math.ceil(min / s), Math.floor(max / s)];
}

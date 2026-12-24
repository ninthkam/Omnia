import type { IconKind } from '../model/types';

/**
 * The built-in icon glyphs, as SVG path data in a 24 × 24 box. The same data
 * draws on the canvas (Path2D), in the toolbar and inspector (inline SVG),
 * and later in SVG export.
 *
 * Filled with the nonzero rule: solid shapes are drawn clockwise and holes
 * (eyes, the hole in a token) anticlockwise, so overlapping solid shapes
 * join and holes cut through.
 */

const circle = (cx: number, cy: number, r: number, hole = false) => {
  const s = hole ? 0 : 1;
  return `M${cx - r} ${cy}A${r} ${r} 0 1 ${s} ${cx + r} ${cy}A${r} ${r} 0 1 ${s} ${cx - r} ${cy}Z`;
};
const rect = (x0: number, y0: number, x1: number, y1: number, hole = false) =>
  hole ? `M${x0} ${y0}L${x0} ${y1}L${x1} ${y1}L${x1} ${y0}Z` : `M${x0} ${y0}L${x1} ${y0}L${x1} ${y1}L${x0} ${y1}Z`;

/** Eyes and mouth cut out of a face, shifted down by `dy`. */
const face = (dy: number) =>
  `M7.5 ${12 + dy}L7.5 ${14.5 + dy}L11 ${15.5 + dy}L11 ${13.5 + dy}Z` +
  `M13 ${13.5 + dy}L13 ${15.5 + dy}L16.5 ${14.5 + dy}L16.5 ${12 + dy}Z` +
  rect(10, 17.5 + dy, 14, 18.7 + dy, true);

export const GLYPHS: Record<IconKind, string> = {
  // A horned face.
  enemy: circle(12, 13.5, 7) + 'M3 2.5L10 7.2L5.5 10Z' + 'M21 2.5L18.5 10L14 7.2Z' + face(0),
  // A smaller horned face inside a ring.
  miniBoss:
    circle(12, 12, 11) +
    circle(12, 12, 9.3, true) +
    circle(12, 13.2, 6) +
    'M6.5 5.5L10.2 8.6L7.2 10.8Z' +
    'M17.5 5.5L16.8 10.8L13.8 8.6Z' +
    'M8.3 12.3L8.3 14.2L11.1 15L11.1 13.4Z' +
    'M12.9 13.4L12.9 15L15.7 14.2L15.7 12.3Z' +
    rect(10.4, 16.6, 13.6, 17.5, true),
  // A face wearing a crown.
  boss: 'M4.5 10L4.5 3.5L8.3 6.8L12 2L15.7 6.8L19.5 3.5L19.5 10Z' + circle(12, 14.5, 7) + face(1),
  // A four-pointed sparkle.
  upgrade: 'M12 1.5L14.5 9.5L22.5 12L14.5 14.5L12 22.5L9.5 14.5L1.5 12L9.5 9.5Z',
  // A heart.
  health: 'M12 20.5C5 15 2.5 11.5 2.5 8.5C2.5 5.5 4.8 3.5 7.5 3.5C9.4 3.5 11 4.6 12 6.2C13 4.6 14.6 3.5 16.5 3.5C19.2 3.5 21.5 5.5 21.5 8.5C21.5 11.5 19 15 12 20.5Z',
  // A cut gem.
  collectible: 'M7 3.5L17 3.5L21.5 9L12 21L2.5 9Z' + rect(4.2, 8.4, 19.8, 9.6, true),
  // A key: ring, shaft and two teeth.
  key: circle(7, 12, 5) + circle(7, 12, 2.2, true) + rect(11, 10.8, 22, 13.2) + rect(17.5, 13.2, 19.5, 17) + rect(20, 13.2, 22, 16),
  // A hexagonal token with a hole.
  token: 'M12 2L20.66 7L20.66 17L12 22L3.34 17L3.34 7Z' + circle(12, 12, 3.5, true),
  // A coin with a rim and a diamond.
  currency: circle(12, 12, 9.5) + circle(12, 12, 7.3, true) + 'M12 7L15 12L12 17L9 12Z',
  // A checkpoint flag.
  save: rect(5, 2.5, 7, 21.5) + 'M7 3.5L19.5 8L7 12.5Z' + rect(3, 20, 9.5, 22),
  // Two arrows, there and back.
  fastTravel: rect(3, 6, 16, 8.4) + 'M16 3L21.5 7.2L16 11.4Z' + rect(8, 15.6, 21, 18) + 'M8 12.6L8 21L2.5 16.8Z',
  // A shopping bag.
  shop: 'M4 8L20 8L21 21L3 21Z' + 'M7.5 8A4.5 4.5 0 0 1 16.5 8L14.8 8A2.8 2.8 0 0 0 9.2 8Z' + circle(12, 14.5, 2, true),
  // A person.
  npc: circle(12, 7, 4) + 'M4 21C4 15.5 7.5 13 12 13C16.5 13 20 15.5 20 21Z',
  // A warning triangle.
  hazard: 'M12 2.5L22.5 20.5L1.5 20.5Z' + rect(11, 8.5, 13, 14.5, true) + rect(11, 16.3, 13, 18.3, true),
  // A padlock.
  lock: 'M6 11L6 8A6 6 0 0 1 18 8L18 11L15.4 11L15.4 8A3.4 3.4 0 0 0 8.6 8L8.6 11Z' + rect(4, 10.5, 20, 21.5) + circle(12, 15, 1.8, true) + rect(11.2, 15.5, 12.8, 19, true),
  // An arrow leaving through a doorway.
  exit: 'M3 2.5L13 2.5L13 7L10.6 7L10.6 4.9L5.4 4.9L5.4 19.1L10.6 19.1L10.6 17L13 17L13 21.5L3 21.5Z' + rect(8, 10.6, 16.5, 13.4) + 'M15.5 6.8L22 12L15.5 17.2Z',
};

/** Drawn for an icon kind this build does not know (from a newer file). */
export const FALLBACK_GLYPH = circle(12, 12, 7);

export function glyphPath(kind: string): string {
  return GLYPHS[kind as IconKind] ?? FALLBACK_GLYPH;
}

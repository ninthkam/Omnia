/**
 * The Omnia logo as shape data (no font needed): the O is two rooms, an
 * L-shaped room with a square room in its corner, separated by a thin wall,
 * followed by geometric M, N, I and A with one stroke weight. Drawn on a
 * 100-unit cap height; the whole word is LOGO_WIDTH wide.
 */

/** The O's L-shaped room and its square room (each a closed path). */
export const LOGO_O_L = 'M0 0H34V66H100V100H0Z';
export const LOGO_O_SQUARE = 'M40 0H100V60H40Z';

export const LOGO_LETTERS: { id: string; d: string }[] = [
  { id: 'M', d: 'M120 100V0H144L166 40L188 0H212V100H190V40L168 78H164L142 40V100Z' },
  { id: 'N', d: 'M230 100V0H254L290 62V0H312V100H288L252 38V100Z' },
  { id: 'I', d: 'M330 0H352V100H330Z' },
  // The A, with its counter cut out (even-odd fill).
  { id: 'A', d: 'M361 100L396 0H418L453 100H429.7L424.1 84H389.9L384.3 100ZM407 35L396.9 64H417.1Z' },
];

export const LOGO_WIDTH = 453;
export const LOGO_HEIGHT = 100;

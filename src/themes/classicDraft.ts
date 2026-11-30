import type { Theme } from './theme';
import { NEON_DRAFT } from './neonDraft';

/**
 * Classic Draft, the default: the look Omnia was built with (the mockup's
 * dark canvas, faint grid, crisp region-coloured outlines over translucent
 * fills), without Neon Draft's glow.
 */
export const CLASSIC_DRAFT: Theme = {
  ...NEON_DRAFT,
  id: 'classic-draft',
  name: 'Classic Draft',
  room: { ...NEON_DRAFT.room, glow: null },
};

import { CLASSIC_DRAFT } from './classicDraft';
import { FLAT_BLOCKS } from './flatBlocks';
import { NEON_DRAFT } from './neonDraft';
import { OUTLINE } from './outline';
import type { Theme } from './theme';

export const THEMES: readonly Theme[] = [CLASSIC_DRAFT, NEON_DRAFT, FLAT_BLOCKS, OUTLINE];

/** Unknown theme ids fall back to the default, so files from newer builds still open. */
export function getTheme(id: string): Theme {
  return THEMES.find((t) => t.id === id) ?? CLASSIC_DRAFT;
}

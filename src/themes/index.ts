import { NEON_DRAFT } from './neonDraft';
import type { Theme } from './theme';

export const THEMES: readonly Theme[] = [NEON_DRAFT];

/** Unknown theme ids fall back to the default, so files from newer builds still open. */
export function getTheme(id: string): Theme {
  return THEMES.find((t) => t.id === id) ?? NEON_DRAFT;
}

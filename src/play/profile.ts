import { canUse, currentCharacter } from '../model/characters';
import type { Project } from '../model/types';

/**
 * How the character moves in a run, as plain data: the numbers of its
 * profile, and which of its abilities it can use now. Distances are in tiles
 * and times in seconds.
 */
export interface Moves {
  walkSpeed: number;
  runSpeed: number;
  /** How high a full jump from flat ground goes. */
  jumpHeight: number;
  /** How far a full running jump goes over flat ground. */
  jumpDistance: number;
  /** Getting up to speed, and slowing down with no direction held, on the ground (tiles a second, each second). */
  acceleration: number;
  friction: number;
  canRun: boolean;
  canJump: boolean;
  /** Falls up to `safe` tiles do no harm and `deadly` ones take all health; null when falls never hurt. */
  fall: { safe: number; deadly: number } | null;
}

/** What the world's character in use can do now. */
export function movesOf(doc: Project): Moves {
  const c = currentCharacter(doc);
  const { walkSpeed, runSpeed, jumpHeight, jumpDistance, acceleration, friction } = c;
  return {
    walkSpeed,
    runSpeed,
    jumpHeight,
    jumpDistance,
    acceleration,
    friction,
    canRun: canUse(doc, c, 'run'),
    canJump: canUse(doc, c, 'jump'),
    fall: c.fallDamage ? { safe: c.safeFall, deadly: c.deadlyFall } : null,
  };
}

/** Gravity and the speed a jump starts at, so a jump is exactly as high and as long as the profile says. */
export function jumpNumbers(p: Pick<Moves, 'runSpeed' | 'jumpHeight' | 'jumpDistance'>): { gravity: number; jumpSpeed: number } {
  const time = p.jumpDistance / p.runSpeed;
  return { gravity: (8 * p.jumpHeight) / (time * time), jumpSpeed: (4 * p.jumpHeight) / time };
}

/** The share of its health a landing takes, for a fall of some height. */
export function harmOf(height: number, fall: Moves['fall']): number {
  if (!fall || height <= fall.safe) return 0;
  return Math.min(1, (height - fall.safe) / Math.max(1e-6, fall.deadly - fall.safe));
}

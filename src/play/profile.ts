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
  slideSpeed: number;
  glideSpeed: number;
  doubleJumpHeight: number;
  dashLength: number;
  climbSpeed: number;
  swimSpeed: number;
  /** How fast it floats up when nothing is held; below 0 it sinks. */
  buoyancy: number;
  swimDashLength: number;
  /** How high above the water a swim dash straight up through the surface goes. */
  leapHeight: number;
  /** 1 is ordinary. */
  weight: number;
  /** Landing on breakable ground after a fall this high breaks it. */
  breakHeight: number;
  /** The size of the bar, and what it loses and gains a second; null when it never tires. */
  stamina: { size: number; run: number; climb: number; air: number; refill: number } | null;
  canRun: boolean;
  canJump: boolean;
  canWallSlide: boolean;
  /** Jumping off walls and in the air also need `canJump`. */
  canWallJump: boolean;
  canDoubleJump: boolean;
  canDash: boolean;
  canGlide: boolean;
  canClimb: boolean;
  canSwim: boolean;
  /** Needs `canSwim` too. */
  canSwimDash: boolean;
  /** Being under water takes no air. */
  canBreathe: boolean;
  /** Falls up to `safe` tiles do no harm and `deadly` ones take all health; null when falls never hurt. */
  fall: { safe: number; deadly: number } | null;
}

/** How much slower it floats up for each time its ordinary weight is added (tiles a second). */
const HEAVY = 2;

/** What the world's character in use can do now. */
export function movesOf(doc: Project): Moves {
  const c = currentCharacter(doc);
  const { walkSpeed, runSpeed, jumpHeight, jumpDistance, acceleration, friction, slideSpeed, glideSpeed, doubleJumpHeight, dashLength, climbSpeed, swimSpeed, buoyancy, swimDashLength, leapHeight, weight, breakHeight } = c;
  const canJump = canUse(doc, c, 'jump');
  const canSwim = canUse(doc, c, 'swim');
  return {
    walkSpeed,
    runSpeed,
    jumpHeight,
    jumpDistance,
    acceleration,
    friction,
    slideSpeed,
    glideSpeed,
    doubleJumpHeight,
    dashLength,
    climbSpeed,
    swimSpeed,
    buoyancy: buoyancy + (1 - weight) * HEAVY,
    swimDashLength,
    leapHeight,
    weight,
    breakHeight,
    stamina: c.infiniteStamina ? null : { size: c.stamina, run: c.runDrain, climb: c.climbDrain, air: c.airDrain, refill: c.refill },
    canRun: canUse(doc, c, 'run'),
    canJump,
    canWallSlide: canUse(doc, c, 'wallSlide'),
    canWallJump: canJump && canUse(doc, c, 'wallJump'),
    canDoubleJump: canJump && canUse(doc, c, 'doubleJump'),
    canDash: canUse(doc, c, 'dash'),
    canGlide: canUse(doc, c, 'glide'),
    canClimb: canUse(doc, c, 'climb'),
    canSwim,
    canSwimDash: canSwim && canUse(doc, c, 'swimDash'),
    canBreathe: canUse(doc, c, 'waterBreath'),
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

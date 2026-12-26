/**
 * How the character moves, as plain data. Distances are in tiles and times in
 * seconds. The character panel (v3 step 2) will change these numbers.
 */
export interface CharacterProfile {
  walkSpeed: number;
  runSpeed: number;
  /** How high a full jump from flat ground goes. */
  jumpHeight: number;
  /** How far a full running jump goes over flat ground. */
  jumpDistance: number;
  /** Getting up to speed, and slowing down with no direction held, on the ground (tiles a second, each second). */
  acceleration: number;
  friction: number;
}

export const DEFAULT_PROFILE: CharacterProfile = {
  walkSpeed: 6,
  runSpeed: 12,
  jumpHeight: 4,
  jumpDistance: 10,
  acceleration: 60,
  friction: 55,
};

/** Gravity and the speed a jump starts at, so a jump is exactly as high and as long as the profile says. */
export function jumpNumbers(p: CharacterProfile): { gravity: number; jumpSpeed: number } {
  const time = p.jumpDistance / p.runSpeed;
  return { gravity: (8 * p.jumpHeight) / (time * time), jumpSpeed: (4 * p.jumpHeight) / time };
}

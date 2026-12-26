import type { AbilityId, AbilitySetting, CharacterProfile, Project, Requirement } from './types';

/**
 * Character profiles: how the test character of play mode moves and what it
 * can do. Distances are in level tiles and times in seconds. Each later step
 * of v3 adds its own numbers and abilities here.
 */

/** The id of the profile every world starts with. Ids only have to differ within a world. */
export const FIRST_CHARACTER = 'character-1';

export type CharacterNumber = 'walkSpeed' | 'runSpeed' | 'jumpHeight' | 'jumpDistance' | 'acceleration' | 'friction' | 'slideSpeed' | 'doubleJumpHeight' | 'dashLength' | 'glideSpeed' | 'climbSpeed' | 'swimSpeed' | 'buoyancy' | 'swimDashLength' | 'leapHeight' | 'stamina' | 'runDrain' | 'climbDrain' | 'airDrain' | 'refill' | 'safeFall' | 'deadlyFall' | 'weight' | 'breakHeight';

export interface NumberSpec {
  label: string;
  unit: string;
  /** What it starts at, and how far its slider goes. */
  start: number;
  min: number;
  max: number;
  step: number;
  hint: string;
}

/** Every number of a profile, as data: the panel, the file format and the tests all read this. */
export const CHARACTER_NUMBERS: Readonly<Record<CharacterNumber, NumberSpec>> = {
  walkSpeed: { label: 'Walk speed', unit: 'tiles/s', start: 6, min: 1, max: 20, step: 0.5, hint: 'How fast it goes without the run button.' },
  runSpeed: { label: 'Run speed', unit: 'tiles/s', start: 12, min: 1, max: 30, step: 0.5, hint: 'How fast it goes with the run button. Jumps stay as high and as far as they are set, so a faster runner jumps quicker.' },
  jumpHeight: { label: 'Jump height', unit: 'tiles', start: 4, min: 0.5, max: 16, step: 0.25, hint: 'A full jump from flat ground. Slopes and speed can add to it.' },
  jumpDistance: { label: 'Jump distance', unit: 'tiles', start: 10, min: 2, max: 40, step: 0.5, hint: 'A full jump at a run, over flat ground.' },
  acceleration: { label: 'Acceleration', unit: 'tiles/s²', start: 60, min: 5, max: 300, step: 5, hint: 'How quickly it gets up to speed on the ground.' },
  friction: { label: 'Friction', unit: 'tiles/s²', start: 55, min: 0, max: 300, step: 5, hint: 'How quickly it stops on the ground when you let go. Low is slippery.' },
  slideSpeed: { label: 'Slide speed', unit: 'tiles/s', start: 4, min: 0.5, max: 15, step: 0.5, hint: 'How fast it comes down a wall it holds on to.' },
  doubleJumpHeight: { label: 'Extra height', unit: 'tiles', start: 3, min: 0.5, max: 16, step: 0.25, hint: 'How high the second jump goes from where it is pressed.' },
  dashLength: { label: 'Dash length', unit: 'tiles', start: 5, min: 1, max: 20, step: 0.5, hint: 'How far one dash goes. It does not fall on the way.' },
  glideSpeed: { label: 'Fall speed', unit: 'tiles/s', start: 3, min: 0.5, max: 15, step: 0.5, hint: 'How fast it comes down while gliding.' },
  climbSpeed: { label: 'Climb speed', unit: 'tiles/s', start: 4, min: 0.5, max: 15, step: 0.5, hint: 'How fast it goes up and down climbable ground.' },
  swimSpeed: { label: 'Swim speed', unit: 'tiles/s', start: 7, min: 1, max: 30, step: 0.5, hint: 'How fast it swims, in any direction.' },
  buoyancy: { label: 'Buoyancy', unit: 'tiles/s', start: 1.5, min: -8, max: 8, step: 0.5, hint: 'How fast it floats up when you let go in water. At 0 it hangs still, and below 0 it sinks.' },
  swimDashLength: { label: 'Dash length', unit: 'tiles', start: 5, min: 1, max: 20, step: 0.5, hint: 'How far one dash under water goes.' },
  leapHeight: { label: 'Leap height', unit: 'tiles', start: 6, min: 0.5, max: 20, step: 0.5, hint: 'How high above the water it goes when it dashes straight up through the surface.' },
  stamina: { label: 'Bar size', unit: 'points', start: 100, min: 10, max: 500, step: 10, hint: 'The size of the bar.' },
  runDrain: { label: 'Running drain', unit: '/s', start: 10, min: 0, max: 100, step: 1, hint: 'What running takes from the bar.' },
  climbDrain: { label: 'Climbing drain', unit: '/s', start: 14, min: 0, max: 100, step: 1, hint: 'What climbing takes from the bar. Holding still takes half.' },
  airDrain: { label: 'Air drain', unit: '/s', start: 10, min: 0, max: 100, step: 1, hint: 'What being under water takes from the bar. When it is empty there is one second left to reach air.' },
  refill: { label: 'Refill', unit: '/s', start: 33, min: 1, max: 200, step: 1, hint: 'What comes back while it stands, walks or has its head out of water.' },
  safeFall: { label: 'Safe fall', unit: 'tiles', start: 8, min: 0, max: 60, step: 1, hint: 'Falls up to this high do no harm.' },
  deadlyFall: { label: 'Deadly fall', unit: 'tiles', start: 20, min: 1, max: 100, step: 1, hint: 'A fall this high takes all of its health. In between, the harm grows evenly.' },
  weight: { label: 'Weight', unit: '×', start: 1, min: 0.25, max: 4, step: 0.25, hint: 'A heavier character is thrown less high by bumpers, makes crumbling ground fall sooner and floats less. Jumping and falling stay the same.' },
  breakHeight: { label: 'Break height', unit: 'tiles', start: 6, min: 1, max: 40, step: 0.5, hint: 'Landing on breakable ground after a fall this high breaks it.' },
};

export const NUMBER_KEYS = Object.keys(CHARACTER_NUMBERS) as CharacterNumber[];

export interface AbilitySpec {
  id: AbilityId;
  label: string;
  hint: string;
  /** Whether a new character has it switched on. */
  start: boolean;
  /** Its numbers, which the panel shows under it while it is on. */
  numbers: readonly CharacterNumber[];
}

/** The abilities the panel lists, in order. */
export const ABILITIES: readonly AbilitySpec[] = [
  { id: 'run', label: 'Run', hint: 'Off: it only walks.', start: true, numbers: [] },
  { id: 'jump', label: 'Jump', hint: 'Off: it cannot jump at all, from walls or in the air either.', start: true, numbers: [] },
  { id: 'wallSlide', label: 'Wall slide', hint: 'Hold towards a wall while falling to come down it slowly.', start: true, numbers: ['slideSpeed'] },
  { id: 'wallJump', label: 'Wall jump', hint: 'Jump on a wall to kick up and away from it, as high as a jump. One wall alone cannot be climbed this way.', start: true, numbers: [] },
  { id: 'doubleJump', label: 'Double jump', hint: 'Jump once more in the air. It comes back on landing, or on reaching a facing wall.', start: false, numbers: ['doubleJumpHeight'] },
  { id: 'dash', label: 'Dash', hint: 'A burst sideways. One in the air, until it lands or touches a wall.', start: false, numbers: ['dashLength'] },
  { id: 'glide', label: 'Glide', hint: 'Press jump in the air and keep holding to float down.', start: false, numbers: ['glideSpeed'] },
  { id: 'climb', label: 'Climb', hint: 'Hold the grab button beside climbable ground to hold on to it, then go up and down. It uses stamina.', start: true, numbers: ['climbSpeed'] },
  { id: 'swim', label: 'Swim', hint: 'Swim in any direction, and leap out at the surface. Off: it sinks and walks along the bottom.', start: true, numbers: ['swimSpeed', 'buoyancy'] },
  { id: 'swimDash', label: 'Swim dash', hint: 'The dash button under water: a burst the way you hold, in eight directions. Through the surface it leaps out. It needs Swim, but not Dash.', start: false, numbers: ['swimDashLength', 'leapHeight'] },
  { id: 'waterBreath', label: 'Water breath', hint: 'Its air never runs out under water.', start: false, numbers: [] },
];

export const startingNumbers = (): Record<CharacterNumber, number> => Object.fromEntries(NUMBER_KEYS.map((k) => [k, CHARACTER_NUMBERS[k].start])) as Record<CharacterNumber, number>;

export function createCharacter(id: string, name = 'Default'): CharacterProfile {
  return {
    id,
    name,
    ...startingNumbers(),
    fallDamage: false,
    infiniteStamina: false,
    abilities: Object.fromEntries(ABILITIES.map((a) => [a.id, { on: a.start, requirementId: null }])) as Record<AbilityId, AbilitySetting>,
  };
}

/** A number within the range of its slider. */
export function clampNumber(key: CharacterNumber, value: number): number {
  const { start, min, max } = CHARACTER_NUMBERS[key];
  return Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : start;
}

/** The profile play uses. */
export function currentCharacter(doc: Project): CharacterProfile {
  return doc.characters.find((c) => c.id === doc.play.characterId) ?? doc.characters[0]!;
}

/** Whether the player has a key or ability of the world. Anything new counts as had until it is unticked. */
export const playerHas = (doc: Project, requirementId: string): boolean => !doc.play.lacks.includes(requirementId);

/** Whether the character can use an ability: it is switched on, and the player has what it is linked to. `has` tells what that is, if not what the Player has list says. */
export function canUse(doc: Project, character: CharacterProfile, ability: AbilityId, has = (id: string) => playerHas(doc, id)): boolean {
  const { on, requirementId } = character.abilities[ability];
  return on && (requirementId === null || has(requirementId));
}

/** The names of the moves a key or ability gives the character. */
export function movesGivenBy(character: CharacterProfile, requirementId: string): string[] {
  return ABILITIES.filter(({ id }) => character.abilities[id].on && character.abilities[id].requirementId === requirementId).map((a) => a.label);
}

/** What the Player has list shows: the world's abilities, then its keys. */
export function listedForPlayer(doc: Project): Requirement[] {
  return [...doc.requirements.filter((r) => r.kind === 'ability'), ...doc.requirements.filter((r) => r.kind !== 'ability')];
}

/** "Default 2", "Heavy 2", ...: the name for a copy, skipping names already used. */
export function copyName(name: string, characters: readonly CharacterProfile[]): string {
  const used = new Set(characters.map((c) => c.name));
  const base = name.replace(/ \d+$/, '');
  for (let i = 2; ; i++) if (!used.has(`${base} ${i}`)) return `${base} ${i}`;
}

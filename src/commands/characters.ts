import { ABILITIES, CHARACTER_NUMBERS, clampNumber, copyName, startingNumbers, type CharacterNumber } from '../model/characters';
import { newId } from '../model/ids';
import type { AbilityId, AbilitySetting, CharacterProfile, Project } from '../model/types';
import type { Command, Lens } from './command';
import { patchCommand } from './patch';

/** Edits of character profiles and of what the player has. They never touch rooms or levels. */

const projectLens: Lens<Project> = { get: (d) => d, set: (_d, next) => next };

function characterLens(id: string): Lens<CharacterProfile> {
  return {
    get: (d) => d.characters.find((c) => c.id === id)!,
    set: (d, next) => ({ ...d, characters: d.characters.map((c) => (c.id === id ? next : c)) }),
  };
}

function patchCharacter(doc: Project, id: string, patch: Partial<CharacterProfile>, label: string): Command | null {
  return doc.characters.some((c) => c.id === id) ? patchCommand(label, characterLens(id), doc, patch) : null;
}

/** Sets one number. The safe fall stays below the deadly one: moving either past the other takes it along. */
export function setCharacterNumber(doc: Project, id: string, key: CharacterNumber, value: number): Command | null {
  const v = clampNumber(key, value);
  const c = doc.characters.find((x) => x.id === id);
  if (!c) return null;
  const patch: Partial<CharacterProfile> = { [key]: v };
  if (key === 'safeFall' && v >= c.deadlyFall) patch.deadlyFall = v + 1;
  if (key === 'deadlyFall' && v <= c.safeFall) patch.safeFall = v - 1;
  return patchCharacter(doc, id, patch, `Change ${CHARACTER_NUMBERS[key].label.toLowerCase()}`);
}

export function setFallDamage(doc: Project, id: string, fallDamage: boolean): Command | null {
  return patchCharacter(doc, id, { fallDamage }, fallDamage ? 'Turn fall damage on' : 'Turn fall damage off');
}

export function setInfiniteStamina(doc: Project, id: string, infiniteStamina: boolean): Command | null {
  return patchCharacter(doc, id, { infiniteStamina }, infiniteStamina ? 'Turn infinite stamina on' : 'Turn infinite stamina off');
}

export function setAbility(doc: Project, id: string, ability: AbilityId, patch: Partial<AbilitySetting>): Command | null {
  const c = doc.characters.find((x) => x.id === id);
  if (!c) return null;
  const name = ABILITIES.find((a) => a.id === ability)!.label;
  const label = 'requirementId' in patch ? `Link ${name}` : `Turn ${name} ${patch.on ? 'on' : 'off'}`;
  return patchCharacter(doc, id, { abilities: { ...c.abilities, [ability]: { ...c.abilities[ability], ...patch } } }, label);
}

export function renameCharacter(doc: Project, id: string, name: string): Command | null {
  return name ? patchCharacter(doc, id, { name }, 'Rename character') : null;
}

/** Puts every number back to where it started. Abilities and their links stay. */
export function resetCharacter(doc: Project, id: string): Command | null {
  return patchCharacter(doc, id, startingNumbers(), 'Reset character');
}

/** Plays with another profile from now on. */
export function pickCharacter(doc: Project, id: string): Command | null {
  return doc.characters.some((c) => c.id === id) ? patchCommand('Change character', projectLens, doc, { play: { ...doc.play, characterId: id } }) : null;
}

/** Adds a copy of a profile and plays with it. */
export function copyCharacter(doc: Project, id: string): Command | null {
  const c = doc.characters.find((x) => x.id === id);
  if (!c) return null;
  const copy = { ...c, id: newId(), name: copyName(c.name, doc.characters) };
  return patchCommand('Add character', projectLens, doc, { characters: [...doc.characters, copy], play: { ...doc.play, characterId: copy.id } });
}

/** Deletes a profile and plays with the one beside it. The last one stays. */
export function deleteCharacter(doc: Project, id: string): Command | null {
  const at = doc.characters.findIndex((c) => c.id === id);
  if (at < 0 || doc.characters.length === 1) return null;
  const characters = doc.characters.filter((c) => c.id !== id);
  const characterId = doc.play.characterId === id ? characters[Math.max(0, at - 1)]!.id : doc.play.characterId;
  return patchCommand('Delete character', projectLens, doc, { characters, play: { ...doc.play, characterId } });
}

/** Ticks or unticks an ability of the world in the Player has list. */
export function setPlayerHas(doc: Project, requirementId: string, has: boolean): Command | null {
  const lacks = doc.play.lacks.filter((id) => id !== requirementId);
  return patchCommand('Change what the player has', projectLens, doc, { play: { ...doc.play, lacks: has ? lacks : [...lacks, requirementId] } });
}

/** The same profiles and list without a requirement that is being deleted. */
export function withoutRequirement(doc: Project, id: string): Pick<Project, 'characters' | 'play'> {
  const linked = (c: CharacterProfile) => Object.values(c.abilities).some((a) => a.requirementId === id);
  return {
    characters: doc.characters.some(linked)
      ? doc.characters.map((c) => (linked(c) ? { ...c, abilities: Object.fromEntries(Object.entries(c.abilities).map(([k, a]) => [k, a.requirementId === id ? { ...a, requirementId: null } : a])) as CharacterProfile['abilities'] } : c))
      : doc.characters,
    play: doc.play.lacks.includes(id) ? { ...doc.play, lacks: doc.play.lacks.filter((x) => x !== id) } : doc.play,
  };
}

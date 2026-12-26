import { clampNumber, createCharacter, FIRST_CHARACTER, NUMBER_KEYS } from '../model/characters';
import { deepFreeze } from '../model/freeze';
import { withoutUnusedPictures } from '../model/photos';
import { DEFAULT_SCREEN_FRAME, DEFAULT_SETTINGS, createSheet } from '../model/project';
import { FILE_FORMAT } from '../model/schema';
import type { CharacterProfile, LevelPreset, PlaySettings, Project } from '../model/types';
import { doorDefaults, iconDefaults, levelPresetDefaults, migrate, noteDefaults, presetDefaults, ProjectFileError, roomDefaults, type RawProject } from './migrate';

/** Writes a project as human-readable JSON. */
export function serializeProject(doc: Project): string {
  return JSON.stringify(withoutUnusedPictures(doc), null, 2) + '\n';
}

/**
 * Reads a project file: parse, check it is an Omnia file, migrate it to the
 * current schema, then fill in any missing known fields with defaults.
 * Fields this build does not know about are kept as they are.
 */
export function parseProject(text: string): Project {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new ProjectFileError('This file is not valid JSON.');
  }
  if (!isObject(data)) throw new ProjectFileError('This file is not an Omnia world.');
  if (data.format !== undefined && data.format !== FILE_FORMAT) {
    throw new ProjectFileError('This file is not an Omnia world.');
  }
  return deepFreeze(normalize(migrate(data)));
}

/** Fills defaults for missing known fields; never removes anything. */
function normalize(raw: RawProject): Project {
  const settings = withDefaults(raw.settings, DEFAULT_SETTINGS);
  const rawSheets = Array.isArray(raw.sheets) ? raw.sheets : [];
  const sheets = rawSheets.filter(isObject).map((s) => {
    const base = createSheet(typeof s.name === 'string' ? s.name : 'World');
    const sheet: RawProject = { ...s };
    for (const key of ['layers', 'groups', 'regions', 'rooms', 'doors', 'icons', 'notes'] as const) {
      if (!Array.isArray(sheet[key])) sheet[key] = base[key];
    }
    sheet.rooms = (sheet.rooms as unknown[]).map((r) => (isObject(r) ? roomDefaults(r) : r));
    sheet.doors = (sheet.doors as unknown[]).map((d) => (isObject(d) ? doorDefaults(d) : d));
    sheet.icons = (sheet.icons as unknown[]).map((d) => (isObject(d) ? iconDefaults(d) : d));
    sheet.notes = (sheet.notes as unknown[]).map((d) => (isObject(d) ? noteDefaults(d) : d));
    if (typeof sheet.id !== 'string') sheet.id = base.id;
    if (typeof sheet.name !== 'string') sheet.name = base.name;
    if (!('mapBounds' in sheet)) sheet.mapBounds = null;
    sheet.screenFrame = withDefaults(sheet.screenFrame, DEFAULT_SCREEN_FRAME);
    return sheet;
  });
  if (sheets.length === 0) throw new ProjectFileError('This world has no map sheets.');

  const characters = readCharacters(raw.characters);
  return {
    ...raw,
    format: FILE_FORMAT,
    id: typeof raw.id === 'string' ? raw.id : crypto.randomUUID(),
    name: typeof raw.name === 'string' ? raw.name : 'Untitled world',
    settings,
    requirements: Array.isArray(raw.requirements)
      ? raw.requirements.map((r) => (isObject(r) ? { ...r, kind: r.kind === 'key' ? 'key' : 'ability' } : r))
      : [],
    characters,
    play: readPlay(raw.play, characters),
    presets: Array.isArray(raw.presets)
      ? raw.presets.map((p) => (isObject(p) ? presetDefaults({ ...p, id: typeof p.id === 'string' ? p.id : crypto.randomUUID() }) : p))
      : [],
    levelPresets: readLevelPresets(raw.levelPresets),
    pictures: Array.isArray(raw.pictures) ? raw.pictures.filter((p) => isObject(p) && typeof p.id === 'string' && typeof p.data === 'string') : [],
    sheets,
  } as unknown as Project;
}

/** Character profiles, each complete and with its numbers in range. There is always at least one. */
function readCharacters(list: unknown): CharacterProfile[] {
  const out = (Array.isArray(list) ? list : []).filter(isObject).map((raw, i) => {
    const c = withDefaults(raw, createCharacter(`character-${i + 1}`)) as unknown as CharacterProfile;
    for (const key of NUMBER_KEYS) c[key] = clampNumber(key, c[key]);
    return c;
  });
  return out.length > 0 ? out : [createCharacter(FIRST_CHARACTER)];
}

function readPlay(value: unknown, characters: readonly CharacterProfile[]): PlaySettings {
  const play = isObject(value) ? value : {};
  return {
    ...play,
    characterId: characters.some((c) => c.id === play.characterId) ? (play.characterId as string) : characters[0]!.id,
    lacks: Array.isArray(play.lacks) ? play.lacks.filter((id): id is string => typeof id === 'string') : [],
  };
}

/** Level presets from a world or library file. */
export function readLevelPresets(list: unknown): LevelPreset[] {
  if (!Array.isArray(list)) return [];
  return list.filter(isObject).map((p) => levelPresetDefaults({ ...p, id: typeof p.id === 'string' ? p.id : crypto.randomUUID(), name: typeof p.name === 'string' ? p.name : 'Preset' }) as unknown as LevelPreset);
}

export function isObject(v: unknown): v is RawProject {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/**
 * Deep-merges defaults under a value: plain objects are merged key by key,
 * anything present in the value wins, unknown keys are kept.
 */
function withDefaults<T>(value: unknown, defaults: T): T {
  if (!isObject(value)) return structuredClone(defaults);
  const out: RawProject = { ...value };
  for (const [k, d] of Object.entries(defaults as RawProject)) {
    if (!(k in out)) out[k] = structuredClone(d);
    else if (isObject(d)) out[k] = withDefaults(out[k], d);
  }
  return out as T;
}

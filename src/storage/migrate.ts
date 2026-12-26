import { DEFAULT_SCALE } from '../model/project';
import { createCharacter, FIRST_CHARACTER } from '../model/characters';
import { CURRENT_SCHEMA_VERSION } from '../model/schema';

export type RawProject = Record<string, unknown>;

/**
 * Upgrades a file one schema version at a time. Key N upgrades version N to
 * version N + 1. A migration must change only what it needs to and leave all
 * other fields (including unknown ones) untouched.
 *
 * When the layout changes: bump CURRENT_SCHEMA_VERSION, add a migration here,
 * and freeze a sample of the old layout in tests/fixtures.
 */
export const MIGRATIONS: Readonly<Record<number, (data: RawProject) => RawProject>> = {
  /** 1 -> 2 (step 3): rooms gain `tags` and `notes`. */
  1: (data) => ({
    ...data,
    sheets: mapArray(data.sheets, (sheet) => ({
      ...sheet,
      rooms: mapArray(sheet.rooms, (room) => ({
        ...room,
        tags: Array.isArray(room.tags) ? room.tags : [],
        notes: typeof room.notes === 'string' ? room.notes : '',
      })),
    })),
  }),
  /**
   * 2 -> 3 (step 5): requirements gain a kind (ability or key); doors gain
   * their wall attachment, type and connection. Files before step 5 had no
   * way to place doors, so door lists are empty and only defaults are added.
   */
  2: (data) => ({
    ...data,
    requirements: mapArray(data.requirements, (req) => ({ ...req, kind: req.kind === 'key' ? 'key' : 'ability' })),
    sheets: mapArray(data.sheets, (sheet) => ({ ...sheet, doors: mapArray(sheet.doors, doorDefaults) })),
  }),
  /**
   * 3 -> 4 (step 6): icons and notes gain their fields (kind, position,
   * size, colour, label or text, room attachment). Files before step 6 had
   * no way to place them, so the lists are empty and only defaults are added.
   */
  3: (data) => ({
    ...data,
    sheets: mapArray(data.sheets, (sheet) => ({
      ...sheet,
      icons: mapArray(sheet.icons, iconDefaults),
      notes: mapArray(sheet.notes, noteDefaults),
    })),
  }),
  /**
   * 4 -> 5 (step 7): presets gain their contents. Files before step 7 had
   * no way to save a preset, so only empty lists are added.
   */
  4: (data) => ({ ...data, presets: mapArray(data.presets, presetDefaults) }),
  /**
   * 5 -> 6 (v2 step 1): rooms gain a level (null: nothing drawn in it), on
   * sheets and in presets, and the scale settings gain level tiles per cell.
   */
  5: (data) => ({
    ...data,
    ...(isRaw(data.settings) && {
      settings: { ...data.settings, scale: { tilesPerCell: DEFAULT_SCALE.tilesPerCell, ...(isRaw(data.settings.scale) ? data.settings.scale : {}) } },
    }),
    sheets: mapArray(data.sheets, (sheet) => ({ ...sheet, rooms: mapArray(sheet.rooms, roomDefaults) })),
    presets: mapArray(data.presets, presetDefaults),
  }),
  /**
   * 6 -> 7 (editable shapes): slopes in levels (a box and its solid corner)
   * become shapes (a ring of points), on sheets and in presets.
   */
  6: (data) => ({
    ...data,
    sheets: mapArray(data.sheets, (sheet) => ({ ...sheet, rooms: mapArray(sheet.rooms, roomDefaults) })),
    presets: mapArray(data.presets, presetDefaults),
  }),
  /**
   * 7 -> 8 (v2 step 3): shapes may have rounded points (`smooth`) and holes.
   * Both are optional, so older shapes are already right.
   */
  7: (data) => data,
  /**
   * 8 -> 9 (v2 step 4a): the scale settings gain the player's height. Ground
   * may have a surface type, levels hold items and player figures, and icons
   * may have a place of their own in a level; all of those are optional.
   */
  8: (data) => ({
    ...data,
    ...(isRaw(data.settings) && {
      settings: { ...data.settings, scale: { playerHeight: DEFAULT_SCALE.playerHeight, ...(isRaw(data.settings.scale) ? data.settings.scale : {}) } },
    }),
  }),
  // 10 adds moving things to levels. Nothing older changes; the new number keeps builds that cannot show them from opening the file.
  9: (data) => data,
  // 11 adds markup (jump arcs, routes and callouts) in the same way.
  10: (data) => data,
  // 12 adds triggers and wires in the same way.
  11: (data) => data,
  /** 12 -> 13 (v2 step 6b): the scale settings gain the camera size. Levels may hold camera zones. */
  12: (data) => ({
    ...data,
    ...(isRaw(data.settings) && {
      settings: {
        ...data.settings,
        scale: { cameraWidth: DEFAULT_SCALE.cameraWidth, cameraHeight: DEFAULT_SCALE.cameraHeight, ...(isRaw(data.settings.scale) ? data.settings.scale : {}) },
      },
    }),
  }),
  /** 13 -> 14 (v2 step 7a): worlds hold the pictures that trace photos in levels show. */
  13: (data) => ({ ...data, pictures: Array.isArray(data.pictures) ? data.pictures : [] }),
  /** 14 -> 15 (v2 step 7b): worlds and library files hold presets of pieces of levels. */
  14: (data) => ({ ...data, levelPresets: Array.isArray(data.levelPresets) ? data.levelPresets : [] }),
  /** 15 -> 16 (v3 step 2): worlds hold character profiles, and which one play mode uses. */
  15: (data) => ({
    ...data,
    characters: Array.isArray(data.characters) ? data.characters : [createCharacter(FIRST_CHARACTER)],
    play: isRaw(data.play) ? data.play : { characterId: FIRST_CHARACTER, lacks: [] },
  }),
  /** 16 -> 17 (v3 step 3a): characters gain wall slide and jump, double jump, dash and glide. */
  16: (data) => ({
    ...data,
    characters: mapArray(data.characters, (c) => {
      const { slideSpeed, glideSpeed, doubleJumpHeight, dashLength, abilities } = createCharacter(FIRST_CHARACTER);
      return { slideSpeed, glideSpeed, doubleJumpHeight, dashLength, ...c, abilities: { ...abilities, ...(isRaw(c.abilities) ? c.abilities : {}) } };
    }),
  }),
  /** 17 -> 18 (v3 step 3b): characters gain stamina and climbing. Ground can be climbable, which is a new value and changes no file. */
  17: (data) => ({
    ...data,
    characters: mapArray(data.characters, (c) => {
      const { climbSpeed, stamina, runDrain, climbDrain, refill, infiniteStamina, abilities } = createCharacter(FIRST_CHARACTER);
      return { climbSpeed, stamina, runDrain, climbDrain, refill, infiniteStamina, ...c, abilities: { climb: abilities.climb, ...(isRaw(c.abilities) ? c.abilities : {}) } };
    }),
  }),
  /** 18 -> 19 (v3 step 4a): characters gain swimming, and air under water. */
  18: (data) => ({
    ...data,
    characters: mapArray(data.characters, (c) => {
      const { swimSpeed, buoyancy, airDrain, abilities } = createCharacter(FIRST_CHARACTER);
      return { swimSpeed, buoyancy, airDrain, ...c, abilities: { swim: abilities.swim, ...(isRaw(c.abilities) ? c.abilities : {}) } };
    }),
  }),
  /** 19 -> 20 (v3 step 4b): characters gain the swim dash and water breath. Currents can say how strong they are; those that do not are gentle. */
  19: (data) => ({
    ...data,
    characters: mapArray(data.characters, (c) => {
      const { swimDashLength, leapHeight, abilities } = createCharacter(FIRST_CHARACTER);
      return { swimDashLength, leapHeight, ...c, abilities: { swimDash: abilities.swimDash, waterBreath: abilities.waterBreath, ...(isRaw(c.abilities) ? c.abilities : {}) } };
    }),
  }),
  /** 20 -> 21 (v3 step 5a): characters gain a weight, and the fall that breaks breakable ground. */
  20: (data) => ({
    ...data,
    characters: mapArray(data.characters, (c) => {
      const { weight, breakHeight } = createCharacter(FIRST_CHARACTER);
      return { weight, breakHeight, ...c };
    }),
  }),
  /** 21 -> 22 (v3 step 5b): movers and rolling objects can say how fast they go. Those that do not go at the usual speed. */
  21: (data) => data,
  /** 22 -> 23 (v3 step 6a): mines, patrol drones and wind, which are new types in a level. */
  22: (data) => data,
  /** 23 -> 24 (v3 step 6b): crushers, chase drones and rocket turrets, which are new types in a level. */
  23: (data) => data,
};

/**
 * A future migration that changes rooms, doors, icons or notes must change
 * them inside presets too (each preset holds the same kinds of items). One
 * that changes what is in levels must also change it in `levelPresets`.
 */

/** Missing preset fields get defaults (and its items get theirs); anything present is kept. */
export function presetDefaults(preset: RawProject): RawProject {
  const list = (v: unknown) => (Array.isArray(v) ? v : []);
  return {
    name: 'Preset',
    ...preset,
    rooms: mapArray(list(preset.rooms), roomDefaults),
    groups: list(preset.groups),
    doors: mapArray(list(preset.doors), doorDefaults),
    icons: mapArray(list(preset.icons), iconDefaults),
    notes: mapArray(list(preset.notes), noteDefaults),
    regions: list(preset.regions),
    requirements: list(preset.requirements),
  };
}

/** Missing level preset fields get defaults; anything present is kept. */
export function levelPresetDefaults(preset: RawProject): RawProject {
  const list = (v: unknown) => (Array.isArray(v) ? v : []);
  return { name: 'Preset', ...preset, elements: mapArray(list(preset.elements).filter(isRaw), elementDefaults), requirements: list(preset.requirements) };
}

/** Missing room fields get defaults; anything present is kept. */
export function roomDefaults(room: RawProject): RawProject {
  const { level } = room;
  return {
    ...room,
    tags: Array.isArray(room.tags) ? room.tags : [],
    notes: typeof room.notes === 'string' ? room.notes : '',
    level: isRaw(level) ? { x: 0, y: 0, ...level, elements: mapArray(Array.isArray(level.elements) ? level.elements : [], elementDefaults) } : null,
  };
}

/** Slopes were a type of their own before schema 7. One that is not well formed is left as it is. */
export function elementDefaults(element: RawProject): RawProject {
  if (element.type !== 'slope') return element;
  const { x, y, width, height, solid, ...rest } = element;
  if (![x, y, width, height].every(Number.isFinite)) return element;
  const [x0, y0, x1, y1] = [x as number, y as number, (x as number) + (width as number), (y as number) + (height as number)];
  const [nw, ne, se, sw] = [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
  const points = solid === 'sw' ? [sw, nw, se] : solid === 'se' ? [se, sw, ne] : solid === 'nw' ? [nw, ne, sw] : solid === 'ne' ? [ne, se, nw] : null;
  return points ? { ...rest, type: 'shape', points } : element;
}

/** Missing icon fields get defaults; anything present is kept. */
export function iconDefaults(icon: RawProject): RawProject {
  return { kind: 'enemy', x: 0, y: 0, size: 32, color: null, label: '', roomId: null, givesRequirementId: null, ...icon };
}

/** Missing note fields get defaults; anything present is kept. */
export function noteDefaults(note: RawProject): RawProject {
  return { kind: 'label', x: 0, y: 0, text: '', size: 16, width: 0, height: 0, color: null, roomId: null, ...note };
}

/** Missing door fields get defaults; anything present is kept. */
export function doorDefaults(door: RawProject): RawProject {
  return {
    type: 'open',
    requirementId: null,
    direction: 'out',
    toRoomId: null,
    offset: 0,
    width: 32,
    ...door,
  };
}

/** Maps an array of objects, leaving anything that is not an array of objects untouched. */
function mapArray(value: unknown, fn: (item: RawProject) => RawProject): unknown {
  if (!Array.isArray(value)) return value;
  return value.map((item) => (isRaw(item) ? fn(item) : item));
}

function isRaw(v: unknown): v is RawProject {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

export class ProjectFileError extends Error {
  override name = 'ProjectFileError';
}

export function migrate(
  data: RawProject,
  target: number = CURRENT_SCHEMA_VERSION,
  migrations: Readonly<Record<number, (data: RawProject) => RawProject>> = MIGRATIONS,
): RawProject {
  const version = data.schemaVersion;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 0) {
    throw new ProjectFileError('This file has no valid schemaVersion, so it is not an Omnia world.');
  }
  if (version > target) {
    throw new ProjectFileError(
      `This file was saved by a newer version of Omnia (schema ${version}); this build reads up to schema ${target}.`,
    );
  }
  let current = data;
  for (let v = version; v < target; v++) {
    const step = migrations[v];
    if (!step) throw new ProjectFileError(`No migration from schema ${v} to ${v + 1}.`);
    current = { ...step(current), schemaVersion: v + 1 };
  }
  return current;
}

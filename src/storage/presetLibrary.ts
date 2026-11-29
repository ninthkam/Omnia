import { CURRENT_SCHEMA_VERSION } from '../model/schema';
import type { Preset } from '../model/types';
import { migrate, presetDefaults, ProjectFileError } from './migrate';
import { isObject } from './serialize';

/**
 * A preset library file (`.omnia-presets.json`): the presets of a project,
 * to share between projects. It uses the project file's schema version and
 * migrations, because presets hold the same rooms, doors, icons and notes.
 */
export const LIBRARY_FORMAT = 'omnia-presets';

export function serializeLibrary(presets: readonly Preset[]): string {
  return JSON.stringify({ format: LIBRARY_FORMAT, schemaVersion: CURRENT_SCHEMA_VERSION, presets }, null, 2) + '\n';
}

/** Reads a preset library file (migrated to the current schema). Fields this build does not know are kept. */
export function parseLibrary(text: string): Preset[] {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new ProjectFileError('This file is not valid JSON.');
  }
  if (!isObject(data) || data.format !== LIBRARY_FORMAT) throw new ProjectFileError('This file is not an Omnia preset library.');
  // Library files began at schema 5; the project migrations upgrade presets from there on.
  const migrated = migrate({ ...data, sheets: [] });
  const list = Array.isArray(migrated.presets) ? migrated.presets : [];
  return list
    .filter(isObject)
    .map((p) => presetDefaults({ ...p, id: typeof p.id === 'string' ? p.id : crypto.randomUUID(), name: typeof p.name === 'string' ? p.name : 'Preset' }) as unknown as Preset);
}

import { CURRENT_SCHEMA_VERSION } from '../model/schema';
import { doorDefaults, elementDefaults, iconDefaults, noteDefaults, roomDefaults } from '../storage/migrate';
import { picturesOf } from '../model/photos';
import { isKnown } from '../model/terrain';
import type { Door, Group, Icon, LevelElement, Note, Picture, Room } from '../model/types';

/**
 * What Omnia puts on the system clipboard: plain JSON text with its own
 * format marker and schema version, so it can be pasted into another tab or
 * project and is never mistaken for other text.
 */
export const CLIP_FORMAT = 'omnia-clipboard';

export interface ClipPayload {
  format: typeof CLIP_FORMAT;
  schemaVersion: number;
  rooms: Room[];
  /** Groups copied whole, so pasting recreates them. */
  groups: Group[];
  /** Doors on the copied rooms' walls. */
  doors: Door[];
  /** Icons and notes in the copied rooms, and any copied on their own. */
  icons: Icon[];
  notes: Note[];
  /** Ground, items and figures copied inside a level (then there is nothing else). */
  terrain?: LevelElement[];
  /** Pictures that photos among it show, for pasting in another world. */
  pictures?: Picture[];
}

export interface Clip {
  rooms: Room[];
  groups: Group[];
  doors: Door[];
  icons: Icon[];
  notes: Note[];
  pictures?: Picture[];
}

export function serializeClip(
  rooms: readonly Room[],
  groups: readonly Group[] = [],
  doors: readonly Door[] = [],
  items: { icons: readonly Icon[]; notes: readonly Note[] } = { icons: [], notes: [] },
  pictures: readonly Picture[] = [],
): string {
  const payload: ClipPayload = {
    format: CLIP_FORMAT,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    rooms: [...rooms],
    groups: [...groups],
    doors: [...doors],
    icons: [...items.icons],
    notes: [...items.notes],
    ...usedPictures(pictures, rooms.flatMap((r) => r.level?.elements ?? [])),
  };
  return JSON.stringify(payload);
}

/** Terrain copied from inside a level, placed as in that level. */
export function serializeTerrain(terrain: readonly LevelElement[], pictures: readonly Picture[] = []): string {
  const payload: ClipPayload = { ...(JSON.parse(serializeClip([])) as ClipPayload), terrain: [...terrain], ...usedPictures(pictures, terrain) };
  return JSON.stringify(payload);
}

function usedPictures(pictures: readonly Picture[], elements: readonly LevelElement[]): { pictures?: Picture[] } {
  const used = picturesOf(pictures, elements);
  return used.length ? { pictures: used } : {};
}

/** The pictures that came along with what is on the clipboard. */
export function parsePictures(text: string): Picture[] {
  return readPictures(readPayload(text)?.pictures);
}

function readPictures(list: unknown): Picture[] {
  return Array.isArray(list) ? list.filter((p): p is Picture => !!p && typeof p === 'object' && typeof p.id === 'string' && typeof p.data === 'string') : [];
}

/** The terrain on the clipboard, or null if it holds something else. */
export function parseTerrain(text: string): LevelElement[] | null {
  const terrain = readPayload(text)?.terrain;
  if (!Array.isArray(terrain)) return null;
  const known = terrain
    .filter((e) => !!e && typeof e === 'object' && typeof e.id === 'string')
    .map((e) => elementDefaults(e as unknown as Record<string, unknown>) as unknown as LevelElement)
    .filter(isKnown);
  return known.length ? known : null;
}

function readPayload(text: string): Partial<ClipPayload> | null {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  if (!data || typeof data !== 'object') return null;
  const d = data as Partial<ClipPayload>;
  if (d.format !== CLIP_FORMAT || typeof d.schemaVersion !== 'number') return null;
  return d.schemaVersion > CURRENT_SCHEMA_VERSION ? null : d;
}

/** Returns what is on the clipboard (rooms with whole groups and their doors, icons and notes), or null if it holds something else. */
export function parseClip(text: string): Clip | null {
  const d = readPayload(text);
  if (!d) return null;
  const rooms = (Array.isArray(d.rooms) ? d.rooms : [])
    .filter((r): r is Room => !!r && typeof r === 'object' && typeof r.id === 'string' && Array.isArray(r.parts))
    // Clipboard text from an older build may lack fields added since.
    .map((r) => roomDefaults(r as unknown as Record<string, unknown>) as unknown as Room);
  const groups = Array.isArray(d.groups)
    ? d.groups.filter((g): g is Group => !!g && typeof g === 'object' && typeof g.id === 'string')
    : [];
  const doors = Array.isArray(d.doors)
    ? d.doors
        .filter((x): x is Door => !!x && typeof x === 'object' && typeof x.id === 'string' && typeof x.partId === 'string')
        .map((x) => doorDefaults(x as unknown as Record<string, unknown>) as unknown as Door)
    : [];
  const items = <T>(list: unknown, fill: (x: Record<string, unknown>) => Record<string, unknown>): T[] =>
    Array.isArray(list)
      ? list.filter((x) => !!x && typeof x === 'object' && typeof (x as { id?: unknown }).id === 'string').map((x) => fill(x as Record<string, unknown>) as unknown as T)
      : [];
  const icons = items<Icon>(d.icons, iconDefaults);
  const notes = items<Note>(d.notes, noteDefaults);
  const pictures = readPictures(d.pictures);
  return rooms.length || icons.length || notes.length ? { rooms, groups, doors, icons, notes, ...(pictures.length > 0 && { pictures }) } : null;
}

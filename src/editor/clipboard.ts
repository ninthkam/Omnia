import { CURRENT_SCHEMA_VERSION } from '../model/schema';
import { doorDefaults } from '../storage/migrate';
import type { Door, Group, Room } from '../model/types';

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
}

export function serializeClip(rooms: readonly Room[], groups: readonly Group[] = [], doors: readonly Door[] = []): string {
  const payload: ClipPayload = { format: CLIP_FORMAT, schemaVersion: CURRENT_SCHEMA_VERSION, rooms: [...rooms], groups: [...groups], doors: [...doors] };
  return JSON.stringify(payload);
}

/** Returns the rooms (with whole groups and their doors) on the clipboard, or null if it holds something else. */
export function parseClip(text: string): { rooms: Room[]; groups: Group[]; doors: Door[] } | null {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  if (!data || typeof data !== 'object') return null;
  const d = data as Partial<ClipPayload>;
  if (d.format !== CLIP_FORMAT || typeof d.schemaVersion !== 'number') return null;
  if (d.schemaVersion > CURRENT_SCHEMA_VERSION) return null;
  if (!Array.isArray(d.rooms)) return null;
  const rooms = d.rooms
    .filter((r): r is Room => !!r && typeof r === 'object' && typeof r.id === 'string' && Array.isArray(r.parts))
    // Clipboard text from an older build may lack fields added since.
    .map((r) => ({ ...r, tags: Array.isArray(r.tags) ? r.tags : [], notes: typeof r.notes === 'string' ? r.notes : '' }));
  const groups = Array.isArray(d.groups)
    ? d.groups.filter((g): g is Group => !!g && typeof g === 'object' && typeof g.id === 'string')
    : [];
  const doors = Array.isArray(d.doors)
    ? d.doors
        .filter((x): x is Door => !!x && typeof x === 'object' && typeof x.id === 'string' && typeof x.partId === 'string')
        .map((x) => doorDefaults(x as unknown as Record<string, unknown>) as unknown as Door)
    : [];
  return rooms.length ? { rooms, groups, doors } : null;
}

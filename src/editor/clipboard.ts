import { CURRENT_SCHEMA_VERSION } from '../model/schema';
import type { Room } from '../model/types';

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
}

export function serializeClip(rooms: readonly Room[]): string {
  const payload: ClipPayload = { format: CLIP_FORMAT, schemaVersion: CURRENT_SCHEMA_VERSION, rooms: [...rooms] };
  return JSON.stringify(payload);
}

/** Returns the rooms on the clipboard, or null if it holds something else. */
export function parseClip(text: string): Room[] | null {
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
  const rooms = d.rooms.filter(
    (r): r is Room => !!r && typeof r === 'object' && typeof r.id === 'string' && Array.isArray(r.parts),
  );
  return rooms.length ? rooms : null;
}

import type { Project, ProjectSettings, Room, Sheet } from '../model/types';

/** Settings whose effect can be seen inside an open level. */
const LEVEL_SETTINGS: ReadonlySet<string> = new Set<keyof ProjectSettings>(['themeId', 'grid', 'scale', 'showRoomNames']);

/**
 * Whether everything that differs between two documents shows in the open
 * level: that room's level, or settings a level uses. Undoing anything else
 * from inside a level goes back to the map, so the change is in sight.
 */
export function showsInLevel(before: Project, after: Project, roomId: string): boolean {
  return (
    differing(before, after).every((k) => k === 'settings' || k === 'sheets') &&
    differing(before.settings, after.settings).every((k) => LEVEL_SETTINGS.has(k)) &&
    before.sheets.length === after.sheets.length &&
    before.sheets.every((s, i) => sheetShows(s, after.sheets[i]!, roomId))
  );
}

function sheetShows(a: Sheet, b: Sheet, roomId: string): boolean {
  if (a === b) return true;
  if (!differing(a, b).every((k) => k === 'rooms') || a.rooms.length !== b.rooms.length) return false;
  return a.rooms.every((r: Room, i) => {
    const o = b.rooms[i]!;
    return r === o || (r.id === roomId && differing(r, o).every((k) => k === 'level'));
  });
}

function differing(a: object, b: object): string[] {
  if (a === b) return [];
  const x = a as Record<string, unknown>;
  const y = b as Record<string, unknown>;
  return [...new Set([...Object.keys(x), ...Object.keys(y)])].filter((k) => x[k] !== y[k]);
}

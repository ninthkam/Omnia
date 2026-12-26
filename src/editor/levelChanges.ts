import type { Icon, Project, ProjectSettings, Room, Sheet } from '../model/types';

/** Settings whose effect can be seen inside an open level. */
const LEVEL_SETTINGS: ReadonlySet<string> = new Set<keyof ProjectSettings>(['themeId', 'grid', 'scale', 'showRoomNames']);

/** What can change about a world and still be in sight. Settings and sheets are looked at more closely. */
const IN_LEVEL: ReadonlySet<string> = new Set<keyof Project>(['settings', 'sheets', 'characters', 'play']);

/**
 * Whether everything that differs between two documents shows in the open
 * level: that room's level, its icons, the test character (with a key or
 * ability made for either), or settings a level uses. Undoing anything else
 * from inside a level goes back to the map, so the change is in sight.
 */
export function showsInLevel(before: Project, after: Project, roomId: string): boolean {
  return (
    differing(before, after).every((k) => IN_LEVEL.has(k) || (k === 'requirements' && (before.sheets !== after.sheets || before.characters !== after.characters))) &&
    differing(before.settings, after.settings).every((k) => LEVEL_SETTINGS.has(k)) &&
    before.sheets.length === after.sheets.length &&
    before.sheets.every((s, i) => sheetShows(s, after.sheets[i]!, roomId))
  );
}

/** What changes about an icon only on the map, not in the level it is in. */
const MAP_ONLY: readonly string[] = ['x', 'y', 'size', 'layerId'];

function sheetShows(a: Sheet, b: Sheet, roomId: string): boolean {
  if (a === b) return true;
  if (!differing(a, b).every((k) => k === 'rooms' || k === 'icons') || a.rooms.length !== b.rooms.length) return false;
  if (a.icons !== b.icons && !iconsShow(a.icons, b.icons, roomId)) return false;
  return a.rooms.every((r: Room, i) => {
    const o = b.rooms[i]!;
    return r === o || (r.id === roomId && differing(r, o).every((k) => k === 'level'));
  });
}

/** Whether every icon that differs is in this room's level, before and after, and differs in something seen there. */
function iconsShow(a: readonly Icon[], b: readonly Icon[], roomId: string): boolean {
  const before = new Map(a.map((i) => [i.id, i]));
  const after = new Set(b.map((i) => i.id));
  if (a.some((i) => !after.has(i.id) && i.roomId !== roomId)) return false;
  return b.every((now) => {
    const was = before.get(now.id);
    if (was === now) return true;
    if (now.roomId !== roomId || (was && was.roomId !== roomId)) return false;
    return !was || differing(was, now).every((k) => !MAP_ONLY.includes(k));
  });
}

function differing(a: object, b: object): string[] {
  if (a === b) return [];
  const x = a as Record<string, unknown>;
  const y = b as Record<string, unknown>;
  return [...new Set([...Object.keys(x), ...Object.keys(y)])].filter((k) => x[k] !== y[k]);
}

import type { Room, Sheet } from '../model/types';
import { translateLevel } from '../model/levels';
import { translation } from './attachments';

/**
 * Keeps level contents in step with their rooms after an edit, like icons:
 * when an edit moved every part of a room by the same amount without moving
 * its level too (moving the parts themselves, or typing a position), the
 * level moves along. When the room is resized the level stays where it is.
 * Returns the new room list, or null when nothing needs to change.
 */
export function syncLevels(before: Sheet, after: Sheet): Room[] | null {
  if (before.rooms === after.rooms) return null;
  let old: Map<string, Room> | null = null;
  let next: Room[] | null = null;
  after.rooms.forEach((room, i) => {
    if (!room.level) return;
    old ??= new Map(before.rooms.map((r) => [r.id, r]));
    const was = old.get(room.id);
    if (!was || was === room || was.level !== room.level) return;
    const d = translation(was, room);
    if (!d || d === 'same') return;
    next ??= [...after.rooms];
    next[i] = { ...room, level: translateLevel(room.level, d.dx, d.dy) };
  });
  return next;
}

/** Whether two room lists have the same rooms in the same order, with nothing changed but what is in their levels. */
export function onlyLevelsDiffer(before: readonly Room[], after: readonly Room[]): boolean {
  return (
    before.length === after.length &&
    after.every((room, i) => {
      const was = before[i]!;
      if (was === room) return true;
      const keys = Object.keys(room) as (keyof Room)[];
      return keys.length === Object.keys(was).length && keys.every((k) => k === 'level' || room[k] === was[k]);
    })
  );
}

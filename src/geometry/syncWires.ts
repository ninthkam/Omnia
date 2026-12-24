import { isWire } from '../model/logic';
import { levelOrigin } from '../model/levels';
import type { Id, Level, Room, Sheet, WireElement } from '../model/types';

/**
 * Keeps wires in step after an edit, in the same undo step. They hold only
 * the ids of their ends, so moving, resizing and merging need nothing. When
 * an end is deleted (in the level, or an icon or door on the map) its wires
 * go too, and when a room is split each wire goes with what sets it off. A
 * wire whose other end is now in another room is kept: it is shown as loose,
 * and joins up again if the rooms are merged.
 * Returns the new room list, or null when nothing needs to change.
 */
export function syncWires(before: Sheet | null, after: Sheet): Room[] | null {
  const holders = after.rooms.filter((r) => wiresOf(r.level).length > 0);
  if (holders.length === 0) return null;
  const wanted = new Set(holders.flatMap((r) => wiresOf(r.level).flatMap((w) => [w.from, w.to])));
  const now = whereIs(after, wanted);
  const gone = new Set<Id>();
  const missing = new Set([...wanted].filter((id) => !now.has(id)));
  // An end this build never knew is left alone.
  if (missing.size > 0 && before) for (const id of whereIs(before, missing).keys()) gone.add(id);

  const leaves = new Set<Id>();
  const arrives = new Map<Id, WireElement[]>();
  for (const room of holders) {
    for (const w of wiresOf(room.level)) {
      const home = now.get(w.from);
      const deleted = gone.has(w.from) || gone.has(w.to);
      if (!deleted && (!home || home === room.id)) continue;
      leaves.add(w.id);
      if (!deleted) arrives.set(home!, [...(arrives.get(home!) ?? []), w]);
    }
  }
  if (leaves.size === 0) return null;
  return after.rooms.map((room) => {
    const more = arrives.get(room.id);
    const fewer = wiresOf(room.level).some((w) => leaves.has(w.id));
    if (!more && !fewer) return room;
    const level: Level = room.level ?? { ...levelOrigin(room), elements: [] };
    const elements = [...level.elements.filter((e) => !leaves.has(e.id)), ...(more ?? [])];
    const plain = Object.keys(level).every((k) => k === 'x' || k === 'y' || k === 'elements');
    return { ...room, level: elements.length === 0 && plain ? null : { ...level, elements } };
  });
}

/** The room each of these is in, for things in levels and icons. Doors and loose icons are in none, but are there. */
function whereIs(sheet: Sheet, ids: ReadonlySet<Id>): Map<Id, Id | null> {
  const out = new Map<Id, Id | null>();
  for (const room of sheet.rooms) for (const e of room.level?.elements ?? []) if (ids.has(e.id)) out.set(e.id, room.id);
  for (const i of sheet.icons) if (ids.has(i.id)) out.set(i.id, i.roomId);
  for (const d of sheet.doors) if (ids.has(d.id)) out.set(d.id, null);
  return out;
}

const found = new WeakMap<Level, readonly WireElement[]>();
const NONE: readonly WireElement[] = [];

/** The wires in a level. */
export function wiresOf(level: Level | null): readonly WireElement[] {
  if (!level) return NONE;
  let wires = found.get(level);
  if (!wires) found.set(level, (wires = level.elements.filter(isWire)));
  return wires;
}

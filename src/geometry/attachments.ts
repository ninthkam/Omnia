import { attachPoint } from '../model/items';
import { roomContainsPoint } from '../model/rooms';
import type { Icon, Note, Room, Sheet } from '../model/types';

/**
 * Keeps icons and notes in step with the rooms after an edit (the editor runs
 * this as part of every command, in the same undo step):
 * - an item placed or moved by the edit is attached to the room it lands in
 *   (the topmost shown room under its attach point), or to none;
 * - an item whose room was moved moves with it;
 * - when its room is merged into another or split by a detach, it goes with
 *   the room that now holds that part of the map;
 * - when its room is deleted, it is deleted too;
 * - when its room is resized, it stays where it is on the map (and stays
 *   attached, even if it is now outside the room).
 *
 * Returns the new lists, or null when nothing needs to change.
 */
export function syncAttachments(
  before: Sheet | null,
  after: Sheet,
  /** The topmost shown room containing a point, in `after`. */
  roomAt: (x: number, y: number) => Room | null,
): { icons?: Icon[]; notes?: Note[] } | null {
  if (after.icons.length === 0 && after.notes.length === 0) return null;
  if (before && before.rooms === after.rooms && before.icons === after.icons && before.notes === after.notes) return null;

  const roomsChanged = !before || before.rooms !== after.rooms;
  const beforeRooms = new Map<string, Room>();
  const changed = new Set<string>();
  let afterRooms: Map<string, Room> | null = null;
  if (roomsChanged) {
    for (const r of before?.rooms ?? []) beforeRooms.set(r.id, r);
    afterRooms = new Map(after.rooms.map((r) => [r.id, r]));
    for (const r of after.rooms) if (beforeRooms.get(r.id) !== r) changed.add(r.id);
    for (const id of beforeRooms.keys()) if (!afterRooms.has(id)) changed.add(id);
  }
  let partOwner: Map<string, Room> | null = null;
  const holdersOf = (old: Room): Room[] => {
    partOwner ??= new Map(after.rooms.flatMap((room) => room.parts.map((p) => [p.id, room] as const)));
    const out: Room[] = [];
    for (const p of old.parts) {
      const r = partOwner.get(p.id);
      if (r && !out.includes(r)) out.push(r);
    }
    return out;
  };

  /** Where an item attached to a changed room goes: moved along, re-attached, or deleted (null). */
  const follow = <T extends Icon | Note>(item: T): T | null => {
    const old = beforeRooms.get(item.roomId!);
    const now = afterRooms!.get(item.roomId!);
    if (!old) return item; // attached to a room this sheet never had: leave it
    if (now) {
      const d = translation(old, now);
      if (d === 'same') return item;
      if (d) return { ...item, x: item.x + d.dx, y: item.y + d.dy };
    }
    const candidates = holdersOf(old);
    if (now && !candidates.includes(now)) candidates.unshift(now);
    if (candidates.length === 0) return null;
    const p = attachPoint(item);
    const pick = candidates.find((r) => roomContainsPoint(r, p.x, p.y)) ?? now ?? candidates[0]!;
    return pick.id === item.roomId ? item : { ...item, roomId: pick.id };
  };

  const attach = <T extends Icon | Note>(item: T): T => {
    const p = attachPoint(item);
    const id = roomAt(p.x, p.y)?.id ?? null;
    return id === item.roomId ? item : { ...item, roomId: id };
  };

  const fix = <T extends Icon | Note>(list: readonly T[], beforeList: readonly T[] | undefined): T[] | null => {
    if (list.length === 0) return null;
    const same = beforeList === list;
    if (same && changed.size === 0) return null;
    const beforeById = same ? null : new Map((beforeList ?? []).map((x) => [x.id, x]));
    let next: (T | null)[] | null = null;
    for (let i = 0; i < list.length; i++) {
      const item = list[i]!;
      const prev = beforeById ? beforeById.get(item.id) : item;
      let out: T | null = item;
      if (!prev) {
        // Placed or pasted: copies of attached items arrive attached to the copied room.
        out = item.roomId === null || (afterRooms ?? roomMap(after)).get(item.roomId) === undefined ? attach(item) : item;
      } else if (prev !== item && (prev.x !== item.x || prev.y !== item.y)) {
        out = attach(item);
      } else if (item.roomId !== null && changed.has(item.roomId)) {
        out = follow(item);
      }
      if (out !== item) {
        next ??= [...list];
        next[i] = out;
      }
    }
    return next ? next.filter((x): x is T => x !== null) : null;
  };

  const icons = fix(after.icons, before?.icons);
  const notes = fix(after.notes, before?.notes);
  if (!icons && !notes) return null;
  const out: { icons?: Icon[]; notes?: Note[] } = {};
  if (icons) out.icons = icons;
  if (notes) out.notes = notes;
  return out;
}

let cachedRooms: readonly Room[] | null = null;
let cachedMap = new Map<string, Room>();
function roomMap(sheet: Sheet): Map<string, Room> {
  if (sheet.rooms !== cachedRooms) {
    cachedRooms = sheet.rooms;
    cachedMap = new Map(sheet.rooms.map((r) => [r.id, r]));
  }
  return cachedMap;
}

/**
 * How a room changed: 'same' when its parts are where they were (any other
 * change, such as name or layer), a shift when every part moved by the same
 * amount, or null when its shape changed.
 */
export function translation(a: Room, b: Room): 'same' | { dx: number; dy: number } | null {
  if (a.parts === b.parts) return 'same';
  if (a.parts.length !== b.parts.length) return null;
  let dx = 0;
  let dy = 0;
  for (let i = 0; i < a.parts.length; i++) {
    const p = a.parts[i]!;
    const q = b.parts[i]!;
    if (p.id !== q.id || p.width !== q.width || p.height !== q.height) return null;
    if (i === 0) {
      dx = q.x - p.x;
      dy = q.y - p.y;
    } else if (q.x - p.x !== dx || q.y - p.y !== dy) return null;
  }
  return dx === 0 && dy === 0 ? 'same' : { dx, dy };
}

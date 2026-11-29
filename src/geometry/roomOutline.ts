import { partBounds } from '../model/rooms';
import type { Room } from '../model/types';
import { fuseRects, type IdRect, type Outline } from './outline';

/**
 * The fused outline of a room, cached per room object. Rooms are immutable,
 * so a room that has not changed is the same object and is never re-fused.
 */
const cache = new WeakMap<Room, Outline>();

export function roomOutline(room: Room): Outline {
  let o = cache.get(room);
  if (!o) {
    const rects: IdRect[] = [];
    for (const p of room.parts) {
      const b = partBounds(p);
      if (b) rects.push({ id: p.id, ...b });
    }
    o = fuseRects(rects);
    cache.set(room, o);
  }
  return o;
}

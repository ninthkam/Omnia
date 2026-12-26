import type { ZoneKind } from '../model/types';

/** Where the camera looks while a level is played. Measured in tiles. */

export interface CameraZone {
  kind: ZoneKind;
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Shown past the room, so its walls are not cut in half at the edge of the view. */
const WALL = 0.3;

interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/**
 * The middle of the view for a character whose middle is at (x, y). In a
 * Fixed zone it is the middle of the zone. In a Follow zone it follows, but
 * never shows past the zone; outside every zone it does the same with the
 * room. Where zones overlap, the smallest one counts. A room or zone smaller
 * than the view is shown in the middle.
 */
export function aim(x: number, y: number, zones: readonly CameraZone[], room: Box, screen: { width: number; height: number }): { x: number; y: number } {
  let zone: CameraZone | null = null;
  for (const z of zones) {
    if (x < z.x || x > z.x + z.width || y < z.y || y > z.y + z.height) continue;
    if (!zone || z.width * z.height < zone.width * zone.height) zone = z;
  }
  if (zone?.kind === 'fixed') return { x: zone.x + zone.width / 2, y: zone.y + zone.height / 2 };
  const box = zone
    ? { x0: zone.x, y0: zone.y, x1: zone.x + zone.width, y1: zone.y + zone.height }
    : { x0: room.x0 - WALL, y0: room.y0 - WALL, x1: room.x1 + WALL, y1: room.y1 + WALL };
  return { x: within(x, box.x0, box.x1, screen.width), y: within(y, box.y0, box.y1, screen.height) };
}

function within(at: number, from: number, to: number, size: number): number {
  return to - from <= size ? (from + to) / 2 : Math.max(from + size / 2, Math.min(to - size / 2, at));
}

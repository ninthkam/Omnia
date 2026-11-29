import { doorSegment, placeOnWall, segmentsClash, wallAt, type DoorSegment, type WallHit } from '../geometry/doors';
import { isSnapActive, snapStep, snapValue } from '../geometry/snap';
import type { Door, Vec } from '../model/types';
import type { ToolHost } from './tool';

/** How close (screen px) the pointer must be to a wall to put a door on it. */
export const WALL_PICK_PX = 10;

export interface Placement {
  hit: WallHit;
  attach: Pick<Door, 'roomId' | 'partId' | 'side' | 'offset' | 'width'>;
  seg: DoorSegment;
  /** False when the door would overlap another door on the same wall. */
  ok: boolean;
}

/**
 * Where a door of `width` would go for a pointer at `world`: on the nearest
 * outer wall of a pickable room, centred on the pointer, snapped along the
 * wall to the snap step (when snapping is in charge) and kept on the wall.
 */
export function placementAt(host: ToolHost, world: Vec, width: number, mod: boolean, ignoreDoorId: string | null = null): Placement | null {
  const { editor } = host;
  const index = editor.index;
  const tol = WALL_PICK_PX * host.worldPerPixel();
  const rooms = index
    .roomsIn({ x: world.x - tol, y: world.y - tol, width: tol * 2, height: tol * 2 })
    .filter((r) => index.isPickable(r.id));
  const hit = wallAt(world, rooms, tol);
  if (!hit) return null;
  const grid = editor.displayDoc.settings.grid;
  const step = snapStep(grid);
  const along = hit.axis === 'x' ? world.x : world.y;
  // Snap the door's start to the grid, so a one-cell door fills one cell of wall.
  const centre = isSnapActive(grid, mod) ? snapValue(along - width / 2, step) + width / 2 : along;
  const place = placeOnWall(hit, centre, width, Math.min(step, width));
  if (!place) return null;
  const part = hit.room.parts.find((p) => p.id === hit.partId)!;
  const attach = { roomId: hit.room.id, partId: hit.partId, side: hit.side, ...place };
  const seg = doorSegment({ ...attach } as Door, part)!;
  // Doors on the same line (either room's side of a shared wall) may not overlap.
  const near = index.doorsIn({ x: Math.min(seg.a.x, seg.b.x) - 1, y: Math.min(seg.a.y, seg.b.y) - 1, width: Math.abs(seg.b.x - seg.a.x) + 2, height: Math.abs(seg.b.y - seg.a.y) + 2 });
  const ok = !near.some((e) => e.door.id !== ignoreDoorId && segmentsClash(e.seg, seg));
  return { hit, attach, seg, ok };
}

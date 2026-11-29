import { addRooms } from '../commands/rooms';
import { rectsIntersect } from '../geometry/rect';
import { snapPoint } from '../geometry/snap';
import { cloneRooms, roomBounds, unionRects } from '../model/rooms';
import type { Rect, Room } from '../model/types';
import type { Editor } from './editor';

/**
 * Places copies of rooms (from the clipboard or a duplicate) as one undo step
 * and selects them. Copies always get new ids.
 *
 * `step` is how many cells to offset from the originals (0 = in place, used
 * for the first paste after a cut). If that spot is off screen, the copies
 * land in the middle of the view instead.
 */
export function placeCopies(editor: Editor, source: readonly Room[], step: number, view: Rect | null, label: string): boolean {
  const bounds = unionRects(source.map(roomBounds).filter((b): b is Rect => b !== null));
  if (!bounds) return false;
  const { grid } = editor.doc.settings;
  let dx = grid.cellSize * step;
  let dy = grid.cellSize * step;
  const target = { ...bounds, x: bounds.x + dx, y: bounds.y + dy };
  if (view && !rectsIntersect(target, view)) {
    const centre = snapPoint(
      { x: view.x + view.width / 2 - bounds.width / 2, y: view.y + view.height / 2 - bounds.height / 2 },
      grid,
      false,
    );
    dx = centre.x - bounds.x;
    dy = centre.y - bounds.y;
  }

  // Keep references that make sense on this sheet; drop the rest.
  const sheet = editor.activeSheet;
  const layers = new Set(sheet.layers.map((l) => l.id));
  const regions = new Set(sheet.regions.map((r) => r.id));
  const groups = new Set(sheet.groups.map((g) => g.id));
  const copies = cloneRooms(source, dx, dy).map((r) => ({
    ...r,
    layerId: layers.has(r.layerId) ? r.layerId : editor.activeLayerId,
    regionId: r.regionId && regions.has(r.regionId) ? r.regionId : null,
    groupId: r.groupId && groups.has(r.groupId) ? r.groupId : null,
  }));
  const ids = copies.map((r) => r.id);
  return editor.dispatch(addRooms(editor.activeSheetId, copies, label), { touched: ids, select: ids });
}

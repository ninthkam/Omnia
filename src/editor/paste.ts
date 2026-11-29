import { rectsIntersect } from '../geometry/rect';
import { snapPoint } from '../geometry/snap';
import { roomBounds, unionRects } from '../model/rooms';
import type { Door, Group, Rect, Room } from '../model/types';
import { addCopies, makeCopies } from './copies';
import type { Editor } from './editor';

/**
 * Places copies of rooms (from the clipboard or a duplicate) as one undo step
 * and selects them. Copies always get new ids; whole groups are recreated.
 *
 * `step` is how many cells to offset from the originals (0 = in place, used
 * for the first paste after a cut). If that spot is off screen, the copies
 * land in the middle of the view instead.
 */
export function placeCopies(
  editor: Editor,
  source: readonly Room[],
  step: number,
  view: Rect | null,
  label: string,
  groups: readonly Group[] = [],
  doors: readonly Door[] = [],
): boolean {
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
  const copies = makeCopies(editor.activeSheet, source, groups, dx, dy, editor.activeLayerId, doors);
  const ids = copies.rooms.map((r) => r.id);
  // Pasting always happens on the map, outside any group or part editing.
  editor.resetContext();
  return editor.dispatch(addCopies(editor.doc, editor.activeSheetId, copies, label), { touched: ids, select: ids });
}

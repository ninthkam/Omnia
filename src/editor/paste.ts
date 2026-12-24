import { rectsIntersect } from '../geometry/rect';
import { snapPoint } from '../geometry/snap';
import { withPictures } from '../commands/photos';
import { iconBounds, noteBounds } from '../model/items';
import { roomBounds, unionRects } from '../model/rooms';
import type { Door, Group, Icon, Note, Picture, Rect, Room } from '../model/types';
import { addCopies, copyIds, makeCopies } from './copies';
import type { Editor } from './editor';

/** What to place copies of: rooms (with whole groups and their doors), icons and notes. */
export interface CopySource {
  rooms: readonly Room[];
  groups?: readonly Group[];
  doors?: readonly Door[];
  icons?: readonly Icon[];
  notes?: readonly Note[];
  /** Pictures that photos in the rooms' levels show, if they may come from another world. */
  pictures?: readonly Picture[];
}

/**
 * Places copies (from the clipboard or a duplicate) as one undo step and
 * selects them. Copies always get new ids; whole groups are recreated.
 *
 * `step` is how many cells to offset from the originals (0 = in place, used
 * for the first paste after a cut). If that spot is off screen, the copies
 * land in the middle of the view instead.
 */
export function placeCopies(editor: Editor, source: CopySource, step: number, view: Rect | null, label: string): boolean {
  const icons = source.icons ?? [];
  const notes = source.notes ?? [];
  const bounds = unionRects(
    [...source.rooms.map(roomBounds), ...icons.map(iconBounds), ...notes.map((n) => noteBounds(n))].filter((b): b is Rect => b !== null),
  );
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
  const copies = makeCopies(editor.activeSheet, source.rooms, source.groups ?? [], dx, dy, editor.activeLayerId, source.doors ?? [], { icons, notes });
  const ids = copies.rooms.map((r) => r.id);
  // Pasting always happens on the map, outside any group or part editing.
  editor.resetContext();
  return editor.dispatch(withPictures(editor.doc, source.pictures ?? [], label, (doc) => addCopies(doc, editor.activeSheetId, copies, label)), { touched: ids, select: copyIds(copies) });
}

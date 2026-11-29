import { moveRooms, removeRooms } from '../commands/rooms';
import { setGrid } from '../commands/settings';
import { snapStep } from '../geometry/snap';
import type { ActionId } from '../input/keymap';
import type { CanvasView } from '../view/canvasView';
import type { Editor } from './editor';
import { placeCopies } from './paste';

const NUDGE: Record<string, [number, number]> = {
  left: [-1, 0],
  right: [1, 0],
  up: [0, -1],
  down: [0, 1],
};

/**
 * Runs a keymap action. Edits go through commands like everything else.
 * `repeat` is true when the key is being held down.
 */
export function runAction(id: ActionId, editor: Editor, view: CanvasView | null, repeat = false): void {
  const grid = editor.doc.settings.grid;
  const sheetId = editor.activeSheetId;
  const selected = [...editor.selection];
  switch (id) {
    case 'tool.select':
      view?.setTool('select');
      return;
    case 'tool.room':
      view?.setTool('room');
      return;
    case 'edit.undo':
      view?.cancelGesture();
      editor.undo();
      return;
    case 'edit.redo':
      view?.cancelGesture();
      editor.redo();
      return;
    case 'edit.delete':
      if (view?.tool.active) return;
      editor.dispatch(removeRooms(editor.doc, sheetId, selected));
      return;
    case 'edit.selectAll':
      editor.setSelection(editor.activeSheet.rooms.map((r) => r.id));
      return;
    case 'edit.duplicate':
      if (view?.tool.active || selected.length === 0) return;
      placeCopies(editor, editor.selectedRooms, 1, view?.visibleRect() ?? null, 'Duplicate');
      return;
    case 'grid.toggleVisible':
      editor.dispatch(setGrid(editor.doc, { visible: !grid.visible }));
      return;
    case 'grid.toggleSnap':
      editor.dispatch(setGrid(editor.doc, { mode: grid.mode === 'snap' ? 'guide' : 'snap' }));
      return;
    case 'view.fit':
      view?.fitToContent();
      return;
    case 'cancel':
      // Esc steps back one level: gesture, then Room tool, then selection.
      if (view?.tool.active || editor.hasPreview) {
        view?.cancelGesture();
        editor.cancelPreview();
      } else if (view && view.toolId !== 'select') {
        view.setTool('select');
      } else {
        editor.setSelection([]);
      }
      return;
  }
  if (id.startsWith('nudge')) {
    if (view?.tool.active || selected.length === 0) return;
    const [ux, uy] = NUDGE[id.split('.')[1]!]!;
    // Arrow: one snap step (1 unit in guide mode). Shift+Arrow: one whole cell.
    const step = id.startsWith('nudgeCell') ? grid.cellSize : grid.mode === 'snap' ? snapStep(grid) : 1;
    editor.dispatch(moveRooms(editor.doc, sheetId, selected, ux * step, uy * step, 'Nudge'), {
      touched: selected,
      merge: repeat,
    });
  }
}

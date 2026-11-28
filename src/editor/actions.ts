import { setGrid } from '../commands/settings';
import type { ActionId } from '../input/keymap';
import type { CanvasView } from '../view/canvasView';
import type { Editor } from './editor';

/** Runs a keymap action. Edits go through commands like everything else. */
export function runAction(id: ActionId, editor: Editor, view: CanvasView | null): void {
  const grid = editor.doc.settings.grid;
  switch (id) {
    case 'tool.select':
      return;
    case 'edit.undo':
      view?.cancelGesture();
      editor.undo();
      return;
    case 'edit.redo':
      view?.cancelGesture();
      editor.redo();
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
      view?.cancelGesture();
      editor.cancelPreview();
      return;
  }
}

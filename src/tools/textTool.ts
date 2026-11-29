import { createNote } from '../commands/items';
import { layerFor } from '../model/project';
import type { Tool, ToolHost, ToolPointer } from './tool';

/** Default sizes, in cells. */
export const LABEL_SIZE_CELLS = 0.5;
export const STICKY_TEXT_CELLS = 0.4;
export const STICKY_CELLS = { width: 5, height: 3 };

/**
 * Text tool: click to type a label (or, with Sticky note picked, a sticky
 * note) at that spot; click an existing note to edit its text. Enter (or
 * Esc, or clicking elsewhere) finishes; the note is added in one undo step,
 * and only if it has text. New notes go on the Annotations layer.
 */
export class TextTool implements Tool {
  readonly id = 'text' as const;
  readonly active = false;

  down(p: ToolPointer, host: ToolHost): boolean {
    const { editor } = host;
    const hit = editor.index.itemAt(p.world);
    if (hit?.kind === 'note') {
      editor.setSelection([hit.note.id]);
      host.editText(hit.note, false);
      return false;
    }
    const cell = editor.displayDoc.settings.grid.cellSize;
    const at = host.snap(p.world, p.mod);
    const sheet = editor.activeSheet;
    const layerId = layerFor(sheet, 'Annotations', editor.activeLayerId);
    const note =
      editor.noteKind === 'sticky'
        ? createNote({ layerId, kind: 'sticky', x: at.x, y: at.y, size: cell * STICKY_TEXT_CELLS, width: cell * STICKY_CELLS.width, height: cell * STICKY_CELLS.height })
        : createNote({ layerId, kind: 'label', x: at.x, y: at.y - (cell * LABEL_SIZE_CELLS) / 2, size: cell * LABEL_SIZE_CELLS });
    host.editText(note, true);
    return false;
  }

  move(): void {}
  up(): void {}
  cancel(): void {}

  hoverCursor(p: ToolPointer, host: ToolHost): string {
    return host.editor.index.itemAt(p.world)?.kind === 'note' ? 'text' : 'crosshair';
  }
}

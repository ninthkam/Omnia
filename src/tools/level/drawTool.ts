import { addElements } from '../../commands/levels';
import { elementBounds } from '../../model/terrain';
import type { LevelElement } from '../../model/types';
import type { LevelFrame, Tool, ToolHost, ToolId, ToolPointer } from '../tool';
import { toWorldRect } from './tiles';

/**
 * What the tools that add one piece of terrain share: a drag shows the piece
 * live, and letting go adds it as one undo step and selects it. The tool
 * stays active, so pieces can be drawn one after another.
 */
export abstract class DrawTool<Gesture> implements Tool {
  abstract readonly id: ToolId;
  protected abstract readonly label: string;
  private gesture: { state: Gesture; frame: LevelFrame } | null = null;

  /** Starts a gesture. */
  protected abstract begin(p: ToolPointer, f: LevelFrame, host: ToolHost): Gesture;
  /** The piece as it is now, or null if there is nothing to draw yet. */
  protected abstract shape(g: Gesture, p: ToolPointer, f: LevelFrame, host: ToolHost): LevelElement | null;

  /** What to say about the size of the piece; null for its width and height. */
  protected sizeText(_piece: LevelElement, _f: LevelFrame): string | null {
    return null;
  }

  get active(): boolean {
    return this.gesture !== null;
  }

  down(p: ToolPointer, host: ToolHost): boolean {
    const frame = host.levelFrame();
    if (!frame) return false;
    this.gesture = { state: this.begin(p, frame, host), frame };
    this.move(p, host);
    return true;
  }

  move(p: ToolPointer, host: ToolHost): void {
    const g = this.gesture;
    if (!g) return;
    const { editor } = host;
    const piece = this.shape(g.state, p, g.frame, host);
    const bounds = piece && elementBounds(piece);
    if (!piece || !bounds) {
      editor.cancelPreview();
      host.setMeasure(null);
      return;
    }
    editor.setPreview(addElements(editor.doc, editor.activeSheetId, g.frame.room.id, [piece], this.label));
    const rect = toWorldRect(g.frame, bounds);
    host.setMeasure({ rect, text: this.sizeText(piece, g.frame) ?? host.sizeLabel(rect) });
  }

  up(_p: ToolPointer, host: ToolHost): void {
    const g = this.gesture;
    if (!g) return;
    this.gesture = null;
    host.setMeasure(null);
    const { editor } = host;
    if (!editor.hasPreview) return;
    const added = editor.index.room(g.frame.room.id)?.level?.elements.at(-1);
    if (editor.commitPreview() && added) editor.setElementSelection([added.id]);
  }

  cancel(host: ToolHost): void {
    if (!this.gesture) return;
    this.gesture = null;
    host.setMeasure(null);
    host.editor.cancelPreview();
  }

  hoverCursor(): string {
    return 'crosshair';
  }
}

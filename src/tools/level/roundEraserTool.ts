import { eraseTerrain, setElements } from '../../commands/levels';
import { RoundErase } from '../../geometry/cutShapes';
import type { Rect, Vec } from '../../model/types';
import type { LevelFrame, Tool, ToolHost, ToolPointer } from '../tool';
import { boxBetween, toLocal, toWorldRect } from './tiles';

type Gesture = { frame: LevelFrame; from: Vec; brush: RoundErase | null };

/** The eraser by hand: a round brush cuts away what it passes over, Shift+drag cuts a box, click for one dab. */
export class RoundEraserTool implements Tool {
  readonly id = 'eraser' as const;
  private gesture: Gesture | null = null;

  get active(): boolean {
    return this.gesture !== null;
  }

  down(p: ToolPointer, host: ToolHost): boolean {
    const frame = host.levelFrame();
    if (!frame) return false;
    const brush = p.shift ? null : new RoundErase(frame.room.level?.elements ?? [], (host.editor.eraserSize * frame.tile) / 2);
    this.gesture = { frame, from: toLocal(frame, p.world), brush };
    this.move(p, host);
    return true;
  }

  move(p: ToolPointer, host: ToolHost): void {
    const g = this.gesture;
    if (!g) return;
    const { editor } = host;
    const to = toLocal(g.frame, p.world);
    if (g.brush) {
      g.brush.to(to);
      editor.setPreview(setElements(editor.doc, editor.activeSheetId, g.frame.room.id, g.brush.live, 'Erase'));
      return;
    }
    const box: Rect = boxBetween(g.from, to);
    editor.setPreview(box.width && box.height ? eraseTerrain(editor.doc, editor.activeSheetId, g.frame.room.id, [box]) : null);
    host.setMarquee(toWorldRect(g.frame, box));
  }

  up(_p: ToolPointer, host: ToolHost): void {
    const g = this.gesture;
    if (!g) return;
    this.gesture = null;
    host.setMarquee(null);
    const { editor } = host;
    if (g.brush) editor.setPreview(setElements(editor.doc, editor.activeSheetId, g.frame.room.id, g.brush.finish(), 'Erase'));
    if (g.brush?.failed) editor.say(CUT_FAILED);
    if (editor.hasPreview) editor.commitPreview();
  }

  cancel(host: ToolHost): void {
    if (!this.gesture) return;
    this.gesture = null;
    host.setMarquee(null);
    host.editor.cancelPreview();
  }

  hoverCursor(): string {
    return 'crosshair';
  }
}

export const CUT_FAILED = 'One piece could not be cut there, so it was left as it was';

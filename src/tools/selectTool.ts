import { setScreenFrame } from '../commands/settings';
import type { Vec } from '../model/types';
import type { Tool, ToolHost, ToolPointer } from './tool';

interface FrameDrag {
  startWorld: Vec;
  startFrame: Vec;
}

/**
 * Select tool. In step 1 the only thing to pick up is the screen frame,
 * grabbed by its border or label tab (so the inside stays free for rooms).
 */
export class SelectTool implements Tool {
  readonly id = 'select' as const;
  private drag: FrameDrag | null = null;

  get active(): boolean {
    return this.drag !== null;
  }

  down(p: ToolPointer, host: ToolHost): boolean {
    if (!host.hitScreenFrame(p.screen)) return false;
    const f = host.editor.activeSheet.screenFrame;
    this.drag = { startWorld: p.world, startFrame: { x: f.x, y: f.y } };
    host.setFrameHot(true);
    return true;
  }

  move(p: ToolPointer, host: ToolHost): void {
    if (!this.drag) return;
    const { startWorld, startFrame } = this.drag;
    const target = host.snap(
      { x: startFrame.x + (p.world.x - startWorld.x), y: startFrame.y + (p.world.y - startWorld.y) },
      p.mod,
    );
    const { editor } = host;
    editor.setPreview(setScreenFrame(editor.doc, editor.activeSheetId, target));
  }

  up(_p: ToolPointer, host: ToolHost): void {
    if (!this.drag) return;
    this.drag = null;
    host.editor.commitPreview();
  }

  cancel(host: ToolHost): void {
    if (!this.drag) return;
    this.drag = null;
    host.editor.cancelPreview();
  }

  hoverCursor(p: ToolPointer, host: ToolHost): string {
    const hot = host.hitScreenFrame(p.screen);
    host.setFrameHot(hot);
    return hot ? 'move' : 'default';
  }
}

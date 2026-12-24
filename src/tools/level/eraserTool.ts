import { eraseTerrain } from '../../commands/levels';
import type { LevelFrame, Tool, ToolHost, ToolPointer } from '../tool';
import { boxOf, TileStroke, tileAt, toWorldRect, type Tile } from './tiles';

/** Eraser: drag to cut away the tiles passed over, Shift+drag to cut a box, click for one tile. */
export class EraserTool implements Tool {
  readonly id = 'eraser' as const;
  private gesture: { frame: LevelFrame; start: Tile; stroke: TileStroke | null } | null = null;

  get active(): boolean {
    return this.gesture !== null;
  }

  down(p: ToolPointer, host: ToolHost): boolean {
    const frame = host.levelFrame();
    if (!frame) return false;
    const start = tileAt(frame, p.world);
    this.gesture = { frame, start, stroke: p.shift ? null : new TileStroke(start) };
    this.move(p, host);
    return true;
  }

  move(p: ToolPointer, host: ToolHost): void {
    const g = this.gesture;
    if (!g) return;
    const { editor } = host;
    const to = tileAt(g.frame, p.world);
    g.stroke?.to(to);
    const box = boxOf(g.frame, g.start, to);
    editor.setPreview(eraseTerrain(editor.doc, editor.activeSheetId, g.frame.room.id, g.stroke ? g.stroke.rects(g.frame.tile) : [box]));
    if (!g.stroke) host.setMarquee(toWorldRect(g.frame, box));
  }

  up(_p: ToolPointer, host: ToolHost): void {
    if (!this.gesture) return;
    this.gesture = null;
    host.setMarquee(null);
    if (host.editor.hasPreview) host.editor.commitPreview();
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

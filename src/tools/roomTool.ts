import { addRooms } from '../commands/rooms';
import { createRoom, nextRoomName } from '../model/rooms';
import type { Room, Vec } from '../model/types';
import type { Tool, ToolHost, ToolPointer } from './tool';

/**
 * Room tool: drag to draw a rectangular room. Corners snap to the grid. The
 * tool stays active afterwards so rooms can be drawn one after another.
 */
export class RoomTool implements Tool {
  readonly id = 'room' as const;
  private drawing: { start: Vec; room: Room } | null = null;

  get active(): boolean {
    return this.drawing !== null;
  }

  down(p: ToolPointer, host: ToolHost): boolean {
    const { editor } = host;
    const start = host.snap(p.world, p.mod);
    const room = createRoom({ x: start.x, y: start.y, width: 0, height: 0 }, editor.activeLayerId, nextRoomName(editor.activeSheet));
    this.drawing = { start, room };
    return true;
  }

  move(p: ToolPointer, host: ToolHost): void {
    if (!this.drawing) return;
    const { editor } = host;
    const { start, room } = this.drawing;
    const end = host.snap(p.world, p.mod);
    const min = host.snapStep();
    const rect = {
      x: Math.min(start.x, end.x),
      y: Math.min(start.y, end.y),
      width: Math.abs(end.x - start.x),
      height: Math.abs(end.y - start.y),
    };
    if (rect.width < min || rect.height < min) {
      editor.cancelPreview();
      host.setMeasure(null);
      host.setBlocked([]);
      return;
    }
    const sized: Room = { ...room, parts: [{ ...room.parts[0]!, ...rect }] };
    editor.setPreview(addRooms(editor.activeSheetId, [sized], 'Draw room'));
    host.setMeasure({ rect, text: host.sizeLabel(rect) });
    host.setBlocked(editor.previewBlocked([room.id]) ? [room.id] : []);
  }

  up(_p: ToolPointer, host: ToolHost): void {
    if (!this.drawing) return;
    const id = this.drawing.room.id;
    this.drawing = null;
    host.setMeasure(null);
    host.setBlocked([]);
    if (host.editor.hasPreview) host.editor.commitPreview({ touched: [id], select: [id] });
  }

  cancel(host: ToolHost): void {
    if (!this.drawing) return;
    this.drawing = null;
    host.setMeasure(null);
    host.setBlocked([]);
    host.editor.cancelPreview();
  }

  hoverCursor(): string {
    return 'crosshair';
  }
}

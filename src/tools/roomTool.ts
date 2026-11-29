import { addPart } from '../commands/parts';
import { addRooms } from '../commands/rooms';
import { newId } from '../model/ids';
import { createRoom, nextRoomName } from '../model/rooms';
import type { Rect, Room, Vec } from '../model/types';
import type { Tool, ToolHost, ToolPointer } from './tool';

/**
 * Room tool: drag to draw a rectangular room. Corners snap to the grid. The
 * tool stays active afterwards so rooms can be drawn one after another.
 *
 * Shift+drag with one room selected adds a part to that room instead. While
 * editing a room's parts, every drag adds a part to that room.
 */
export class RoomTool implements Tool {
  readonly id = 'room' as const;
  private drawing: { start: Vec; room: Room } | { start: Vec; addTo: string; partId: string } | null = null;

  get active(): boolean {
    return this.drawing !== null;
  }

  down(p: ToolPointer, host: ToolHost): boolean {
    const { editor } = host;
    const start = host.snap(p.world, p.mod);
    const ctx = editor.context;
    const target =
      ctx.kind === 'parts' ? ctx.roomId : p.shift && editor.selection.size === 1 ? [...editor.selection][0]! : null;
    if (target && editor.index.room(target)) {
      this.drawing = { start, addTo: target, partId: newId() };
    } else {
      const room = createRoom({ x: start.x, y: start.y, width: 0, height: 0 }, editor.activeLayerId, nextRoomName(editor.activeSheet));
      this.drawing = { start, room };
    }
    return true;
  }

  move(p: ToolPointer, host: ToolHost): void {
    if (!this.drawing) return;
    const { editor } = host;
    const d = this.drawing;
    const end = host.snap(p.world, p.mod);
    const min = host.snapStep();
    const rect: Rect = {
      x: Math.min(d.start.x, end.x),
      y: Math.min(d.start.y, end.y),
      width: Math.abs(end.x - d.start.x),
      height: Math.abs(end.y - d.start.y),
    };
    if (rect.width < min || rect.height < min) {
      editor.cancelPreview();
      host.setMeasure(null);
      host.setBlocked([]);
      return;
    }
    let touched: string;
    if ('room' in d) {
      const sized: Room = { ...d.room, parts: [{ ...d.room.parts[0]!, ...rect }] };
      editor.setPreview(addRooms(editor.activeSheetId, [sized], 'Draw room'));
      touched = d.room.id;
    } else {
      editor.setPreview(addPart(editor.doc, editor.activeSheetId, d.addTo, rect, d.partId));
      touched = d.addTo;
    }
    host.setMeasure({ rect, text: host.sizeLabel(rect) });
    host.setBlocked(editor.previewBlocked([touched]) ? [touched] : []);
  }

  up(_p: ToolPointer, host: ToolHost): void {
    const d = this.drawing;
    if (!d) return;
    this.drawing = null;
    host.setMeasure(null);
    host.setBlocked([]);
    const { editor } = host;
    if (!editor.hasPreview) return;
    if ('room' in d) {
      editor.commitPreview({ touched: [d.room.id], select: [d.room.id] });
    } else if (editor.commitPreview({ touched: [d.addTo] }) && editor.context.kind === 'parts') {
      editor.setPartSelection([d.partId]);
    }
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

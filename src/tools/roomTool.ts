import { addPart } from '../commands/parts';
import { addRooms } from '../commands/rooms';
import { ALL_PROBES, type Probes } from '../geometry/smartSnap';
import { newId } from '../model/ids';
import { createRoom, nextRoomName } from '../model/rooms';
import type { Rect, Room, Vec } from '../model/types';
import type { SnapExclude, Tool, ToolHost, ToolPointer } from './tool';

const CORNER: Probes = { x: ['min'], y: ['min'] };
const NOTHING: SnapExclude = {};

/**
 * Room tool: drag to draw a rectangular room. Corners snap to the grid. The
 * tool stays active afterwards so rooms can be drawn one after another.
 *
 * Shift+drag with one room selected adds a part to that room instead. While
 * editing a room's parts, every drag adds a part to that room.
 *
 * Corners snap to the grid, or (in guide mode, or holding Mod) to other
 * rooms' edges, corners and alignments. New rooms go on the active layer,
 * which must be shown and unlocked.
 */
export class RoomTool implements Tool {
  readonly id = 'room' as const;
  private drawing:
    | { start: Vec; room: Room; exclude: SnapExclude }
    | { start: Vec; addTo: string; partId: string; exclude: SnapExclude }
    | null = null;

  get active(): boolean {
    return this.drawing !== null;
  }

  down(p: ToolPointer, host: ToolHost): boolean {
    const { editor } = host;
    const start = this.snapCorner(p, host, NOTHING);
    const ctx = editor.context;
    const target =
      ctx.kind === 'parts' ? ctx.roomId : p.shift && editor.selection.size === 1 ? [...editor.selection][0]! : null;
    if (target && editor.index.room(target)) {
      const partId = newId();
      this.drawing = { start, addTo: target, partId, exclude: { parts: new Set([partId]) } };
    } else {
      const layer = editor.index.layer(editor.activeLayerId);
      if (layer && (!layer.visible || layer.locked)) {
        editor.say(`Layer "${layer.name}" is ${layer.locked ? 'locked' : 'hidden'}: pick another layer to draw on`);
        editor.dispatch(null);
        return false;
      }
      const room = createRoom({ x: start.x, y: start.y, width: 0, height: 0 }, editor.activeLayerId, nextRoomName(editor.activeSheet));
      this.drawing = { start, room, exclude: { rooms: new Set([room.id]) } };
    }
    return true;
  }

  move(p: ToolPointer, host: ToolHost): void {
    if (!this.drawing) return;
    const { editor } = host;
    const d = this.drawing;
    // The shape being drawn is not something to snap to.
    const end = this.snapCorner(p, host, d.exclude);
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
      host.clearGuides();
      return;
    }
    host.showGuides(rect, ALL_PROBES, d.exclude);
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
    host.clearGuides();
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
    host.clearGuides();
    host.editor.cancelPreview();
  }

  /** Grid snap, then (when the grid is not in charge) snapping to other rooms. */
  private snapCorner(p: ToolPointer, host: ToolHost, exclude: SnapExclude): Vec {
    const g = host.snap(p.world, p.mod);
    const d = host.smartSnap({ x: g.x, y: g.y, width: 0, height: 0 }, CORNER, p.mod, exclude);
    return { x: g.x + d.dx, y: g.y + d.dy };
  }

  hoverCursor(): string {
    return 'crosshair';
  }
}

import { addRooms, moveRooms, replaceRooms } from '../commands/rooms';
import { setScreenFrame } from '../commands/settings';
import { HANDLE_CURSORS, handleAnchor, hitHandle, resizeRect, type HandleId } from '../geometry/handles';
import { cloneRooms, roomBounds, translateRoom } from '../model/rooms';
import type { Rect, Room, Vec } from '../model/types';
import type { Tool, ToolHost, ToolPointer } from './tool';

/** Pointer travel (screen px) before a press on a room becomes a drag. */
const DRAG_THRESHOLD = 3;

type State =
  | { kind: 'idle' }
  | { kind: 'press'; startScreen: Vec; startWorld: Vec; roomId: string; alt: boolean; wasSelected: boolean }
  | { kind: 'move'; ids: string[]; startWorld: Vec; anchor: Vec; copies: Room[] | null }
  | { kind: 'resize'; room: Room; handle: HandleId; startRect: Rect; grab: Vec }
  | { kind: 'frame'; startWorld: Vec; startFrame: Vec };

/**
 * Select tool: click to select (Shift+click adds or removes), drag rooms to
 * move them (Alt+drag moves a copy), drag a handle to resize, and drag the
 * screen frame by its border or label. Click empty space to clear.
 *
 * What is under the pointer is checked in this order: resize handles, the
 * screen frame's label, rooms, the screen frame's border.
 */
export class SelectTool implements Tool {
  readonly id = 'select' as const;
  private state: State = { kind: 'idle' };

  get active(): boolean {
    return this.state.kind !== 'idle';
  }

  down(p: ToolPointer, host: ToolHost): boolean {
    const { editor } = host;
    const target = host.handleTarget();
    if (target) {
      const handle = hitHandle(host.toScreenRect(target.bounds), p.screen);
      if (handle) {
        const room = editor.index.room(target.roomId)!;
        const anchor = handleAnchor(target.bounds, handle);
        this.state = {
          kind: 'resize',
          room,
          handle,
          startRect: target.bounds,
          grab: { x: anchor.x - p.world.x, y: anchor.y - p.world.y },
        };
        return true;
      }
    }

    const frameHit = host.hitFrame(p.screen);
    if (frameHit === 'tab') return this.startFrame(p, host);

    const room = editor.index.roomAt(p.world.x, p.world.y);
    if (room) {
      const selected = editor.selection.has(room.id);
      if (p.shift) {
        const next = new Set(editor.selection);
        if (selected) next.delete(room.id);
        else next.add(room.id);
        editor.setSelection(next);
        return false;
      }
      if (!selected) editor.setSelection([room.id]);
      this.state = {
        kind: 'press',
        startScreen: p.screen,
        startWorld: p.world,
        roomId: room.id,
        alt: p.alt,
        wasSelected: selected,
      };
      return true;
    }

    if (frameHit === 'border') return this.startFrame(p, host);
    if (!p.shift) editor.setSelection([]);
    return false;
  }

  move(p: ToolPointer, host: ToolHost): void {
    const { editor } = host;
    const s = this.state;
    if (s.kind === 'press') {
      if (Math.hypot(p.screen.x - s.startScreen.x, p.screen.y - s.startScreen.y) < DRAG_THRESHOLD) return;
      const rooms = editor.selectedRooms;
      const grabbed = editor.index.room(s.roomId);
      const b = grabbed && roomBounds(grabbed);
      if (!b || rooms.length === 0) return;
      this.state = {
        kind: 'move',
        ids: rooms.map((r) => r.id),
        startWorld: s.startWorld,
        anchor: { x: b.x, y: b.y },
        copies: s.alt ? cloneRooms(rooms, 0, 0) : null,
      };
    }

    const t = this.state;
    if (t.kind === 'move') {
      // The grabbed room's corner snaps; the rest of the selection follows.
      const target = host.snap(
        { x: t.anchor.x + p.world.x - t.startWorld.x, y: t.anchor.y + p.world.y - t.startWorld.y },
        p.mod,
      );
      const dx = target.x - t.anchor.x;
      const dy = target.y - t.anchor.y;
      const sheetId = editor.activeSheetId;
      if (t.copies) {
        editor.setPreview(addRooms(sheetId, t.copies.map((r) => translateRoom(r, dx, dy)), 'Duplicate'));
      } else {
        editor.setPreview(moveRooms(editor.doc, sheetId, t.ids, dx, dy));
      }
      const touched = t.copies ? t.copies.map((r) => r.id) : t.ids;
      host.setBlocked(editor.previewBlocked(touched) ? touched : []);
    } else if (t.kind === 'resize') {
      const to = host.snap({ x: p.world.x + t.grab.x, y: p.world.y + t.grab.y }, p.mod);
      const rect = resizeRect(t.startRect, t.handle, to, host.snapStep());
      const resized: Room = { ...t.room, parts: [{ ...t.room.parts[0]!, ...rect }] };
      editor.setPreview(replaceRooms(editor.doc, editor.activeSheetId, [resized], 'Resize room'));
      host.setMeasure({ rect, text: host.sizeLabel(rect) });
      host.setBlocked(editor.previewBlocked([t.room.id]) ? [t.room.id] : []);
    } else if (t.kind === 'frame') {
      const target = host.snap(
        { x: t.startFrame.x + (p.world.x - t.startWorld.x), y: t.startFrame.y + (p.world.y - t.startWorld.y) },
        p.mod,
      );
      editor.setPreview(setScreenFrame(editor.doc, editor.activeSheetId, target));
    }
  }

  up(_p: ToolPointer, host: ToolHost): void {
    const { editor } = host;
    const s = this.state;
    this.state = { kind: 'idle' };
    host.setMeasure(null);
    host.setBlocked([]);
    host.setFrameHot(false);
    switch (s.kind) {
      case 'press':
        // A plain click on a room that was part of a larger selection selects just it.
        if (s.wasSelected && editor.selection.size > 1) editor.setSelection([s.roomId]);
        return;
      case 'move': {
        if (!editor.hasPreview) return;
        const ids = s.copies ? s.copies.map((r) => r.id) : s.ids;
        editor.commitPreview({ touched: ids, select: ids });
        return;
      }
      case 'resize':
        if (editor.hasPreview) editor.commitPreview({ touched: [s.room.id] });
        return;
      case 'frame':
        editor.commitPreview();
        return;
    }
  }

  cancel(host: ToolHost): void {
    if (this.state.kind === 'idle') return;
    this.state = { kind: 'idle' };
    host.setMeasure(null);
    host.setBlocked([]);
    host.editor.cancelPreview();
  }

  hoverCursor(p: ToolPointer, host: ToolHost): string {
    const target = host.handleTarget();
    if (target) {
      const handle = hitHandle(host.toScreenRect(target.bounds), p.screen);
      if (handle) {
        host.setFrameHot(false);
        return HANDLE_CURSORS[handle];
      }
    }
    const frameHit = host.hitFrame(p.screen);
    const overRoom = frameHit !== 'tab' && host.editor.index.roomAt(p.world.x, p.world.y) !== null;
    const frameHot = frameHit === 'tab' || (frameHit === 'border' && !overRoom);
    host.setFrameHot(frameHot);
    return frameHot ? 'move' : 'default';
  }

  private startFrame(p: ToolPointer, host: ToolHost): boolean {
    const f = host.editor.activeSheet.screenFrame;
    this.state = { kind: 'frame', startWorld: p.world, startFrame: { x: f.x, y: f.y } };
    host.setFrameHot(true);
    return true;
  }
}

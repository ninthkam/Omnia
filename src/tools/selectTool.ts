import { moveParts, setPartRect } from '../commands/parts';
import { moveRooms } from '../commands/rooms';
import { setScreenFrame } from '../commands/settings';
import { addCopies, makeCopies, wholeGroups, type Copies } from '../editor/copies';
import { HANDLE_CURSORS, handleAnchor, hitHandle, resizeRect, type HandleId } from '../geometry/handles';
import { partBounds, roomBounds, translateRoom } from '../model/rooms';
import type { Part, Rect, Room, Vec } from '../model/types';
import type { Tool, ToolHost, ToolPointer } from './tool';

/** Pointer travel (screen px) before a press becomes a drag. */
const DRAG_THRESHOLD = 3;
/** Two presses on the same thing within this time are a double-click. */
const DOUBLE_CLICK_MS = 400;

type Press = {
  kind: 'press';
  startScreen: Vec;
  startWorld: Vec;
  /** A room (on the map or inside a group) or a part (while editing parts). */
  target: { room: string } | { room: string; part: string };
  alt: boolean;
  wasSelected: boolean;
  /** Second press of a double-click: opens the room on release, unless it turns into a drag. */
  double?: boolean;
};

type State =
  | { kind: 'idle' }
  | Press
  | { kind: 'move'; ids: string[]; startWorld: Vec; anchor: Vec; copies: Copies | null }
  | { kind: 'moveParts'; roomId: string; partIds: string[]; startWorld: Vec; anchor: Vec }
  | { kind: 'resize'; roomId: string; partId: string; handle: HandleId; startRect: Rect; grab: Vec }
  | { kind: 'frame'; startWorld: Vec; startFrame: Vec };

/**
 * Select tool.
 * - On the map: click selects a room, or the whole group it belongs to;
 *   Shift+click adds or removes; drag moves (Alt+drag moves a copy); handles
 *   resize a single-part room. Double-click a grouped room to work inside its
 *   group; double-click a room to edit its parts.
 * - Inside a group: rooms of the group are picked one by one.
 * - Editing parts: parts of the one room are picked, moved and resized.
 * Clicking outside the current group or room goes back to the map.
 *
 * Checked in this order: resize handles, the screen frame's label, rooms or
 * parts, the screen frame's border.
 */
export class SelectTool implements Tool {
  readonly id = 'select' as const;
  private state: State = { kind: 'idle' };
  private lastClick: { id: string; at: number; screen: Vec } | null = null;

  get active(): boolean {
    return this.state.kind !== 'idle';
  }

  down(p: ToolPointer, host: ToolHost): boolean {
    const { editor } = host;
    const target = host.handleTarget();
    if (target) {
      const handle = hitHandle(host.toScreenRect(target.bounds), p.screen);
      if (handle) {
        const anchor = handleAnchor(target.bounds, handle);
        this.state = {
          kind: 'resize',
          roomId: target.roomId,
          partId: target.partId,
          handle,
          startRect: target.bounds,
          grab: { x: anchor.x - p.world.x, y: anchor.y - p.world.y },
        };
        return true;
      }
    }

    const frameHit = host.hitFrame(p.screen);
    if (frameHit === 'tab') return this.startFrame(p, host);

    // Editing parts: pick a part of that room, or leave part editing.
    const ctx = editor.context;
    if (ctx.kind === 'parts') {
      const room = editor.index.room(ctx.roomId);
      const part = room && partAt(room, p.world);
      if (room && part) {
        const selected = editor.partSelection.has(part.id);
        if (p.shift) {
          editor.setPartSelection(toggle(editor.partSelection, [part.id]));
          return false;
        }
        if (!selected) editor.setPartSelection([part.id]);
        this.state = { kind: 'press', startScreen: p.screen, startWorld: p.world, target: { room: room.id, part: part.id }, alt: false, wasSelected: selected };
        return true;
      }
      editor.resetContext();
    }

    const room = editor.index.roomAt(p.world.x, p.world.y);
    const now = editor.context;
    if (room && now.kind === 'group' && room.groupId !== now.groupId) editor.resetContext();

    if (room) {
      const double = this.isDoubleClick(room.id, p);
      this.lastClick = double ? null : { id: room.id, at: performance.now(), screen: p.screen };
      // On the map a grouped room stands for its whole group.
      const unit = editor.context.kind === 'map' && room.groupId ? editor.index.groupMembers(room.groupId) : [room.id];
      const selected = editor.selection.has(room.id);
      if (p.shift) {
        editor.setSelection(toggle(editor.selection, unit));
        return false;
      }
      if (!selected) editor.setSelection(unit);
      this.state = { kind: 'press', startScreen: p.screen, startWorld: p.world, target: { room: room.id }, alt: p.alt, wasSelected: selected, double };
      return true;
    }

    this.lastClick = null;
    if (frameHit === 'border') return this.startFrame(p, host);
    if (editor.context.kind === 'group') editor.resetContext();
    if (!p.shift) editor.setSelection([]);
    return false;
  }

  move(p: ToolPointer, host: ToolHost): void {
    const { editor } = host;
    const s = this.state;
    if (s.kind === 'press') {
      if (Math.hypot(p.screen.x - s.startScreen.x, p.screen.y - s.startScreen.y) < DRAG_THRESHOLD) return;
      this.lastClick = null;
      this.state = this.beginDrag(s, host) ?? { kind: 'idle' };
    }

    const t = this.state;
    if (t.kind === 'move') {
      // The grabbed room's corner snaps; the rest of the selection follows.
      const { dx, dy } = this.snappedDelta(t.anchor, t.startWorld, p, host);
      const sheetId = editor.activeSheetId;
      if (t.copies) {
        const moved = { rooms: t.copies.rooms.map((r) => translateRoom(r, dx, dy)), groups: t.copies.groups };
        editor.setPreview(addCopies(editor.doc, sheetId, moved, 'Duplicate'));
      } else {
        editor.setPreview(moveRooms(editor.doc, sheetId, t.ids, dx, dy));
      }
      const touched = t.copies ? t.copies.rooms.map((r) => r.id) : t.ids;
      host.setBlocked(editor.previewBlocked(touched) ? touched : []);
    } else if (t.kind === 'moveParts') {
      const { dx, dy } = this.snappedDelta(t.anchor, t.startWorld, p, host);
      editor.setPreview(moveParts(editor.doc, editor.activeSheetId, t.roomId, t.partIds, dx, dy));
      host.setBlocked(editor.previewBlocked([t.roomId]) ? [t.roomId] : []);
    } else if (t.kind === 'resize') {
      const to = host.snap({ x: p.world.x + t.grab.x, y: p.world.y + t.grab.y }, p.mod);
      const rect = resizeRect(t.startRect, t.handle, to, host.snapStep());
      editor.setPreview(setPartRect(editor.doc, editor.activeSheetId, t.roomId, t.partId, rect));
      host.setMeasure({ rect, text: host.sizeLabel(rect) });
      host.setBlocked(editor.previewBlocked([t.roomId]) ? [t.roomId] : []);
    } else if (t.kind === 'frame') {
      const target = host.snap(
        { x: t.startFrame.x + (p.world.x - t.startWorld.x), y: t.startFrame.y + (p.world.y - t.startWorld.y) },
        p.mod,
      );
      editor.setPreview(setScreenFrame(editor.doc, editor.activeSheetId, target));
    }
  }

  up(p: ToolPointer, host: ToolHost): void {
    const { editor } = host;
    const s = this.state;
    this.state = { kind: 'idle' };
    host.setMeasure(null);
    host.setBlocked([]);
    host.setFrameHot(false);
    switch (s.kind) {
      case 'press':
        if (s.double && !('part' in s.target)) {
          const room = editor.index.room(s.target.room);
          if (room) this.openRoom(room, p, host);
          return;
        }
        // A plain click inside a larger selection narrows it to what was clicked.
        if ('part' in s.target) {
          if (s.wasSelected && editor.partSelection.size > 1) editor.setPartSelection([s.target.part]);
        } else if (s.wasSelected) {
          const room = editor.index.room(s.target.room);
          const unit = editor.context.kind === 'map' && room?.groupId ? editor.index.groupMembers(room.groupId) : [s.target.room];
          if (editor.selection.size > unit.length) editor.setSelection(unit);
        }
        return;
      case 'move': {
        if (!editor.hasPreview) return;
        const ids = s.copies ? s.copies.rooms.map((r) => r.id) : s.ids;
        editor.commitPreview({ touched: ids, select: ids });
        return;
      }
      case 'moveParts':
      case 'resize':
        if (editor.hasPreview) editor.commitPreview({ touched: [s.roomId] });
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

  /** Double-click: enter the room's group, or edit the room's parts. */
  private openRoom(room: Room, p: ToolPointer, host: ToolHost): void {
    const { editor } = host;
    if (editor.context.kind === 'map' && room.groupId) {
      editor.enterGroup(room.groupId, [room.id]);
      return;
    }
    const part = partAt(room, p.world);
    editor.enterParts(room.id, part ? [part.id] : []);
  }

  private isDoubleClick(id: string, p: ToolPointer): boolean {
    const c = this.lastClick;
    return (
      c !== null &&
      c.id === id &&
      performance.now() - c.at < DOUBLE_CLICK_MS &&
      Math.hypot(p.screen.x - c.screen.x, p.screen.y - c.screen.y) < 5
    );
  }

  private beginDrag(s: Press, host: ToolHost): State | null {
    const { editor } = host;
    if ('part' in s.target) {
      const room = editor.index.room(s.target.room);
      const part = room?.parts.find((x) => x.id === (s.target as { part: string }).part);
      const b = part && partBounds(part);
      if (!room || !b) return null;
      return { kind: 'moveParts', roomId: room.id, partIds: [...editor.partSelection], startWorld: s.startWorld, anchor: { x: b.x, y: b.y } };
    }
    const rooms = editor.selectedRooms;
    const grabbed = editor.index.room(s.target.room);
    const b = grabbed && roomBounds(grabbed);
    if (!b || rooms.length === 0) return null;
    const sheet = editor.activeSheet;
    const copies = s.alt
      ? makeCopies(sheet, rooms, wholeGroups(sheet, rooms.map((r) => r.id)), 0, 0, editor.activeLayerId)
      : null;
    return { kind: 'move', ids: rooms.map((r) => r.id), startWorld: s.startWorld, anchor: { x: b.x, y: b.y }, copies };
  }

  private snappedDelta(anchor: Vec, startWorld: Vec, p: ToolPointer, host: ToolHost): { dx: number; dy: number } {
    const target = host.snap({ x: anchor.x + p.world.x - startWorld.x, y: anchor.y + p.world.y - startWorld.y }, p.mod);
    return { dx: target.x - anchor.x, dy: target.y - anchor.y };
  }

  private startFrame(p: ToolPointer, host: ToolHost): boolean {
    const f = host.editor.activeSheet.screenFrame;
    this.state = { kind: 'frame', startWorld: p.world, startFrame: { x: f.x, y: f.y } };
    host.setFrameHot(true);
    return true;
  }
}

/** The topmost part of a room under a point. */
function partAt(room: Room, w: Vec): Part | null {
  for (let i = room.parts.length - 1; i >= 0; i--) {
    const part = room.parts[i]!;
    const b = partBounds(part);
    if (b && w.x >= b.x && w.x <= b.x + b.width && w.y >= b.y && w.y <= b.y + b.height) return part;
  }
  return null;
}

function toggle(set: ReadonlySet<string>, ids: string[]): Set<string> {
  const next = new Set(set);
  const allIn = ids.every((id) => next.has(id));
  for (const id of ids) {
    if (allIn) next.delete(id);
    else next.add(id);
  }
  return next;
}

import { moveParts, setPartRect } from '../commands/parts';
import { moveRooms } from '../commands/rooms';
import { moveItems, updateIcons, updateNotes } from '../commands/items';
import { compound, type Command } from '../commands/command';
import type { Project } from '../model/types';
import { setScreenFrame } from '../commands/settings';
import { addCopies, doorsOfRooms, itemsToCopy, makeCopies, shiftCopies, wholeGroups, type Copies } from '../editor/copies';
import { HANDLE_CURSORS, handleAnchor, hitHandle, resizeRect, type HandleId } from '../geometry/handles';
import { ALL_PROBES, handleProbes } from '../geometry/smartSnap';
import { partBounds, roomBounds, unionRects } from '../model/rooms';
import type { Part, Rect, Room, Vec } from '../model/types';
import { updateDoors } from '../commands/doors';
import { placementAt, WALL_PICK_PX } from './doorPlacement';
import type { SnapExclude, Tool, ToolHost, ToolPointer } from './tool';

/** Pointer travel (screen px) before a press becomes a drag. */
const DRAG_THRESHOLD = 3;
/** Two presses on the same thing within this time are a double-click. */
const DOUBLE_CLICK_MS = 400;

type Press = {
  kind: 'press';
  startScreen: Vec;
  startWorld: Vec;
  /** A room (on the map or inside a group), a part (while editing parts), or an icon or note. */
  target: { room: string } | { room: string; part: string } | { item: string };
  alt: boolean;
  wasSelected: boolean;
  /** Second press of a double-click: opens the room on release, unless it turns into a drag. */
  double?: boolean;
};

/** A press on empty space: a click clears the selection, a drag draws a selection box. */
type Blank = { kind: 'blank'; startScreen: Vec; startWorld: Vec; shift: boolean };

type State =
  | { kind: 'idle' }
  | Press
  | Blank
  | { kind: 'pressDoor'; doorId: string; startScreen: Vec; wasSelected: boolean }
  | { kind: 'moveDoor'; doorId: string }
  | { kind: 'marquee'; startWorld: Vec; base: ReadonlySet<string>; parts: boolean }
  | { kind: 'move'; ids: string[]; items: string[]; startWorld: Vec; anchor: Vec; bounds: Rect; copies: Copies | null; exclude: SnapExclude }
  | { kind: 'resizeItem'; id: string; handle: HandleId; startRect: Rect; grab: Vec; square: boolean }
  | { kind: 'moveParts'; roomId: string; partIds: string[]; startWorld: Vec; anchor: Vec; bounds: Rect; exclude: SnapExclude }
  | { kind: 'resize'; roomId: string; partId: string; handle: HandleId; startRect: Rect; grab: Vec; exclude: SnapExclude }
  | { kind: 'frame'; startWorld: Vec; startFrame: Vec };

/**
 * Select tool.
 * - On the map: click selects a room, or the whole group it belongs to;
 *   Shift+click adds or removes; drag moves (Alt+drag moves a copy); handles
 *   resize a single-part room. Double-click a grouped room to work inside its
 *   group; double-click a room to edit its parts.
 * - Inside a group: rooms of the group are picked one by one.
 * - Editing parts: parts of the one room are picked, moved and resized.
 * Clicking outside the current group or room goes back to the map. Dragging
 * on empty space draws a selection box that selects every room (or part,
 * while editing parts) it touches; Shift+drag adds to the selection.
 *
 * Moves and resizes snap to the grid, or (in guide mode, or holding Mod) to
 * other rooms' edges, corners and alignments, with guides and distances.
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
    if (target?.kind === 'item') {
      const handle = hitHandle(host.toScreenRect(target.bounds), p.screen, target.square);
      if (handle) {
        const anchor = handleAnchor(target.bounds, handle);
        this.state = { kind: 'resizeItem', id: target.id, handle, startRect: target.bounds, grab: { x: anchor.x - p.world.x, y: anchor.y - p.world.y }, square: target.square };
        return true;
      }
    }
    if (target?.kind === 'room') {
      const handle = hitHandle(host.toScreenRect(target.bounds), p.screen);
      if (handle) {
        const anchor = handleAnchor(target.bounds, handle);
        const exclude: SnapExclude =
          editor.context.kind === 'parts' ? { parts: new Set([target.partId]) } : { rooms: new Set([target.roomId]) };
        this.state = {
          kind: 'resize',
          roomId: target.roomId,
          partId: target.partId,
          handle,
          startRect: target.bounds,
          grab: { x: anchor.x - p.world.x, y: anchor.y - p.world.y },
          exclude,
        };
        return true;
      }
    }

    const frameHit = host.hitFrame(p.screen);
    if (frameHit === 'tab') return this.startFrame(p, host);

    // Notes and icons are on top of everything, then doors (on walls, in front of rooms).
    if (editor.context.kind !== 'parts') {
      const item = editor.index.itemAt(p.world, 3 * host.worldPerPixel());
      if (item) {
        const id = item.kind === 'icon' ? item.icon.id : item.note.id;
        const double = this.isDoubleClick(id, p);
        this.lastClick = double ? null : { id, at: performance.now(), screen: p.screen };
        const selected = editor.selection.has(id);
        if (p.shift) {
          editor.setSelection(toggle(editor.selection, [id]));
          return false;
        }
        if (!selected) {
          editor.resetContext();
          editor.setSelection([id]);
        }
        this.state = { kind: 'press', startScreen: p.screen, startWorld: p.world, target: { item: id }, alt: p.alt, wasSelected: selected, double };
        return true;
      }
    }
    if (editor.context.kind !== 'parts') {
      const door = editor.index.doorAt(p.world, (WALL_PICK_PX / 2) * host.worldPerPixel());
      if (door) {
        this.lastClick = null;
        const id = door.door.id;
        const selected = editor.selection.has(id);
        if (p.shift) {
          editor.setSelection(toggle(editor.selection, [id]));
          return false;
        }
        if (!selected) {
          editor.resetContext();
          editor.setSelection([id]);
        }
        this.state = { kind: 'pressDoor', doorId: id, startScreen: p.screen, wasSelected: selected };
        return true;
      }
    }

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
      // Empty space: a drag boxes parts; a click (handled on release) leaves part editing.
      if (!editor.index.roomAt(p.world.x, p.world.y)) {
        this.state = { kind: 'blank', startScreen: p.screen, startWorld: p.world, shift: p.shift };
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
    this.state = { kind: 'blank', startScreen: p.screen, startWorld: p.world, shift: p.shift };
    return true;
  }

  move(p: ToolPointer, host: ToolHost): void {
    const { editor } = host;
    const s = this.state;
    if (s.kind === 'pressDoor') {
      if (Math.hypot(p.screen.x - s.startScreen.x, p.screen.y - s.startScreen.y) < DRAG_THRESHOLD) return;
      this.state = { kind: 'moveDoor', doorId: s.doorId };
    }
    if (this.state.kind === 'moveDoor') {
      // Slide the door along its wall, or onto another wall; keep the last good spot if it would overlap a door.
      const id = this.state.doorId;
      const door = editor.index.door(id)?.door ?? editor.doc.sheets.find((x) => x.id === editor.activeSheetId)?.doors.find((d) => d.id === id);
      if (!door) return;
      const place = placementAt(host, p.world, door.width, p.mod, id);
      if (place?.ok) editor.setPreview(updateDoors(editor.doc, editor.activeSheetId, [id], place.attach, 'Move door'));
      return;
    }
    if (s.kind === 'press' || s.kind === 'blank') {
      if (Math.hypot(p.screen.x - s.startScreen.x, p.screen.y - s.startScreen.y) < DRAG_THRESHOLD) return;
      this.lastClick = null;
      this.state = (s.kind === 'press' ? this.beginDrag(s, host) : this.beginMarquee(s, host)) ?? { kind: 'idle' };
    }

    const t = this.state;
    if (t.kind === 'marquee') {
      const rect = rectFrom(t.startWorld, p.world);
      host.setMarquee(rect);
      this.applyMarquee(t, rect, host);
    } else if (t.kind === 'move') {
      // The grabbed thing's corner snaps to the grid; the whole selection snaps to other rooms.
      const { dx, dy } = this.snappedDelta(t.anchor, t.startWorld, t.bounds, t.exclude, p, host);
      const sheetId = editor.activeSheetId;
      if (t.copies) {
        editor.setPreview(addCopies(editor.doc, sheetId, shiftCopies(t.copies, dx, dy), 'Duplicate'));
      } else {
        editor.setPreview(moveSelection(editor.doc, sheetId, t.ids, t.items, dx, dy));
      }
      const touched = t.copies ? t.copies.rooms.map((r) => r.id) : t.ids;
      host.setBlocked(touched.length && editor.previewBlocked(touched) ? touched : []);
    } else if (t.kind === 'resizeItem') {
      const to = host.snap({ x: p.world.x + t.grab.x, y: p.world.y + t.grab.y }, p.mod);
      const step = Math.max(host.snapStep() / 2, 4);
      let r = resizeRect(t.startRect, t.handle, to, step);
      if (t.square) r = squareFrom(t.startRect, r, t.handle);
      const sheetId = editor.activeSheetId;
      editor.setPreview(
        t.square
          ? updateIcons(editor.doc, sheetId, [t.id], { x: r.x + r.width / 2, y: r.y + r.height / 2, size: r.width }, 'Resize icon')
          : updateNotes(editor.doc, sheetId, [t.id], { x: r.x, y: r.y, width: r.width, height: r.height }, 'Resize note'),
      );
      host.setMeasure({ rect: r, text: host.sizeLabel(r) });
    } else if (t.kind === 'moveParts') {
      const { dx, dy } = this.snappedDelta(t.anchor, t.startWorld, t.bounds, t.exclude, p, host);
      editor.setPreview(moveParts(editor.doc, editor.activeSheetId, t.roomId, t.partIds, dx, dy));
      host.setBlocked(editor.previewBlocked([t.roomId]) ? [t.roomId] : []);
    } else if (t.kind === 'resize') {
      const gridTo = host.snap({ x: p.world.x + t.grab.x, y: p.world.y + t.grab.y }, p.mod);
      const probes = handleProbes(t.handle);
      const d = host.smartSnap(resizeRect(t.startRect, t.handle, gridTo, host.snapStep()), probes, p.mod, t.exclude);
      const rect = resizeRect(t.startRect, t.handle, { x: gridTo.x + d.dx, y: gridTo.y + d.dy }, host.snapStep());
      host.showGuides(rect, probes, t.exclude, false);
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
    host.clearGuides();
    host.setMarquee(null);
    switch (s.kind) {
      case 'pressDoor':
        if (s.wasSelected && editor.selection.size > 1) editor.setSelection([s.doorId]);
        return;
      case 'moveDoor':
        if (editor.hasPreview) editor.commitPreview();
        return;
      case 'blank':
        // A click on empty space: leave part editing or the group, and clear the selection.
        if (editor.context.kind !== 'map') editor.resetContext();
        if (!s.shift) {
          editor.selectRegion(null);
          editor.setSelection([]);
        }
        return;
      case 'marquee':
        return;
      case 'press':
        if ('item' in s.target) {
          const id = s.target.item;
          if (s.double) {
            const e = editor.index.item(id);
            if (e?.kind === 'note') host.editText(e.note, false);
            return;
          }
          if (s.wasSelected && editor.selection.size > 1) editor.setSelection([id]);
          return;
        }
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
        const select = s.copies ? [...ids, ...s.copies.icons.map((i) => i.id), ...s.copies.notes.map((n) => n.id)] : [...ids, ...s.items, ...doorsIn(editor.selection, host)];
        editor.commitPreview({ touched: ids, select });
        return;
      }
      case 'resizeItem':
        if (editor.hasPreview) editor.commitPreview();
        return;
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
    host.clearGuides();
    host.setMarquee(null);
    host.editor.cancelPreview();
  }

  hoverCursor(p: ToolPointer, host: ToolHost): string {
    const target = host.handleTarget();
    if (target) {
      const handle = hitHandle(host.toScreenRect(target.bounds), p.screen, target.kind === 'item' && target.square);
      if (handle) {
        host.setFrameHot(false);
        return HANDLE_CURSORS[handle];
      }
    }
    if (host.editor.context.kind !== 'parts' && host.editor.index.itemAt(p.world, 3 * host.worldPerPixel())) {
      host.setFrameHot(false);
      return 'pointer';
    }
    if (host.editor.context.kind !== 'parts' && host.editor.index.doorAt(p.world, (WALL_PICK_PX / 2) * host.worldPerPixel())) {
      host.setFrameHot(false);
      return 'pointer';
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
      const partIds = [...editor.partSelection];
      const bounds = unionRects(room.parts.filter((x) => editor.partSelection.has(x.id)).map(partBounds).filter((r): r is Rect => r !== null)) ?? b;
      return {
        kind: 'moveParts',
        roomId: room.id,
        partIds,
        startWorld: s.startWorld,
        anchor: { x: b.x, y: b.y },
        bounds,
        exclude: { parts: new Set(partIds) },
      };
    }
    const index = editor.index;
    const rooms = editor.selectedRooms;
    const items = [...editor.selection].filter((id) => index.isItem(id));
    const grabbedRoom = 'room' in s.target ? index.room(s.target.room) : undefined;
    const grabbed = 'item' in s.target ? index.item(s.target.item)?.bounds : grabbedRoom && roomBounds(grabbedRoom);
    const bounds = unionRects([...rooms.map(roomBounds), ...items.map((id) => index.item(id)!.bounds)].filter((r): r is Rect => r != null));
    if (!grabbed || !bounds || rooms.length + items.length === 0) return null;
    const sheet = editor.activeSheet;
    const ids = rooms.map((r) => r.id);
    const copies = s.alt
      ? makeCopies(sheet, rooms, wholeGroups(sheet, ids), 0, 0, editor.activeLayerId, doorsOfRooms(sheet, ids), itemsToCopy(sheet, ids, items))
      : null;
    const exclude: SnapExclude = { rooms: new Set([...ids, ...(copies?.rooms.map((r) => r.id) ?? [])]) };
    return { kind: 'move', ids, items, startWorld: s.startWorld, anchor: { x: grabbed.x, y: grabbed.y }, bounds, copies, exclude };
  }

  /** Starts a selection box. Without Shift it replaces the selection; with Shift it adds to it. */
  private beginMarquee(s: Blank, host: ToolHost): State {
    const { editor } = host;
    const parts = editor.context.kind === 'parts';
    const base = s.shift ? (parts ? editor.partSelection : editor.selection) : new Set<string>();
    if (!s.shift) {
      if (parts) editor.setPartSelection([]);
      else {
        editor.selectRegion(null);
        editor.setSelection([]);
      }
    }
    return { kind: 'marquee', startWorld: s.startWorld, base, parts };
  }

  private applyMarquee(t: Extract<State, { kind: 'marquee' }>, rect: Rect, host: ToolHost): void {
    const { editor } = host;
    const ctx = editor.context;
    const next = new Set(t.base);
    if (t.parts && ctx.kind === 'parts') {
      const room = editor.index.room(ctx.roomId);
      for (const part of room?.parts ?? []) {
        const b = partBounds(part);
        if (b && touches(b, rect)) next.add(part.id);
      }
      editor.setPartSelection(next);
      return;
    }
    if (ctx.kind === 'map') {
      // Icons and notes on their own; those in a room come with it.
      for (const e of editor.index.itemsTouching(rect)) {
        const it = e.kind === 'icon' ? e.icon : e.note;
        if (it.roomId === null || !editor.index.room(it.roomId)) next.add(it.id);
      }
    }
    for (const room of editor.index.roomsTouching(rect)) {
      if (ctx.kind === 'group') {
        if (room.groupId === ctx.groupId) next.add(room.id);
      } else if (room.groupId) {
        // On the map a grouped room stands for its whole group.
        for (const id of editor.index.groupMembers(room.groupId)) next.add(id);
      } else {
        next.add(room.id);
      }
    }
    editor.setSelection(next);
  }

  /**
   * Grid first: the grabbed corner snaps to the grid (when grid snap is in
   * charge). Otherwise the moving bounds snap to other rooms. Guides and
   * distances are shown either way.
   */
  private snappedDelta(anchor: Vec, startWorld: Vec, bounds: Rect, exclude: SnapExclude, p: ToolPointer, host: ToolHost): { dx: number; dy: number } {
    const target = host.snap({ x: anchor.x + p.world.x - startWorld.x, y: anchor.y + p.world.y - startWorld.y }, p.mod);
    let dx = target.x - anchor.x;
    let dy = target.y - anchor.y;
    const moved = { ...bounds, x: bounds.x + dx, y: bounds.y + dy };
    const d = host.smartSnap(moved, ALL_PROBES, p.mod, exclude);
    dx += d.dx;
    dy += d.dy;
    host.showGuides({ ...bounds, x: bounds.x + dx, y: bounds.y + dy }, ALL_PROBES, exclude);
    return { dx, dy };
  }

  private startFrame(p: ToolPointer, host: ToolHost): boolean {
    const f = host.editor.activeSheet.screenFrame;
    this.state = { kind: 'frame', startWorld: p.world, startFrame: { x: f.x, y: f.y } };
    host.setFrameHot(true);
    return true;
  }
}

/** Moves rooms and icons or notes together, as one command. */
function moveSelection(doc: Project, sheetId: string, rooms: string[], items: string[], dx: number, dy: number): Command | null {
  const a = rooms.length ? moveRooms(doc, sheetId, rooms, dx, dy) : null;
  const b = items.length ? moveItems(a ? a.apply(doc) : doc, sheetId, items, dx, dy) : null;
  if (a && b) return compound('Move', [a, b]);
  return a ?? b;
}

/** Doors in a selection (kept selected after a move). */
function doorsIn(selection: ReadonlySet<string>, host: ToolHost): string[] {
  return [...selection].filter((id) => host.editor.index.isDoor(id));
}

/** A square from a resized rectangle, kept against the side or corner opposite the handle. */
function squareFrom(start: Rect, r: Rect, handle: HandleId): Rect {
  const size = handle === 'n' || handle === 's' ? r.height : handle === 'e' || handle === 'w' ? r.width : Math.max(r.width, r.height);
  const x = handle.includes('w') ? start.x + start.width - size : handle.includes('e') ? start.x : start.x + start.width / 2 - size / 2;
  const y = handle.includes('n') ? start.y + start.height - size : handle.includes('s') ? start.y : start.y + start.height / 2 - size / 2;
  return { x, y, width: size, height: size };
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

function rectFrom(a: Vec, b: Vec): Rect {
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(b.x - a.x), height: Math.abs(b.y - a.y) };
}

function touches(a: Rect, b: Rect): boolean {
  return a.x <= b.x + b.width && a.x + a.width >= b.x && a.y <= b.y + b.height && a.y + a.height >= b.y;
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

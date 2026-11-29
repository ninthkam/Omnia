import { groupRooms, ungroup } from '../commands/groups';
import { detachParts, mergeRooms, moveParts, removeParts } from '../commands/parts';
import { DOOR_TYPES, removeDoors, updateDoors } from '../commands/doors';
import { moveRooms, removeRooms } from '../commands/rooms';
import { compound } from '../commands/command';
import { setGrid } from '../commands/settings';
import { snapStep } from '../geometry/snap';
import type { ActionId } from '../input/keymap';
import type { CanvasView } from '../view/canvasView';
import { doorsOfRooms, wholeGroups } from './copies';
import type { Editor } from './editor';
import { placeCopies } from './paste';

const NUDGE: Record<string, [number, number]> = {
  left: [-1, 0],
  right: [1, 0],
  up: [0, -1],
  down: [0, 1],
};

/**
 * Runs a keymap action. Edits go through commands like everything else.
 * `repeat` is true when the key is being held down.
 */
export function runAction(id: ActionId, editor: Editor, view: CanvasView | null, repeat = false): void {
  const grid = editor.doc.settings.grid;
  const sheetId = editor.activeSheetId;
  const selected = [...editor.selection];
  const ctx = editor.context;
  const busy = view?.tool.active ?? false;
  switch (id) {
    case 'tool.select':
      view?.setTool('select');
      return;
    case 'tool.room':
      view?.setTool('room');
      return;
    case 'tool.door':
      view?.setTool('door');
      return;
    case 'door.type1':
    case 'door.type2':
    case 'door.type3':
    case 'door.type4':
    case 'door.type5':
    case 'door.type6': {
      const type = DOOR_TYPES[Number(id.slice(-1)) - 1]!;
      // In the Door tool: the type of the next door. Otherwise: the type of the selected doors.
      const doors = selected.filter((x) => editor.index.isDoor(x));
      if (view?.toolId === 'door') editor.doorType = type;
      else if (doors.length > 0) editor.dispatch(updateDoors(editor.doc, sheetId, doors, { type }, 'Change door type'));
      return;
    }
    case 'edit.undo':
      view?.cancelGesture();
      editor.undo();
      return;
    case 'edit.redo':
      view?.cancelGesture();
      editor.redo();
      return;
    case 'edit.delete':
      if (busy) return;
      if (ctx.kind === 'parts') editor.dispatch(removeParts(editor.doc, sheetId, ctx.roomId, editor.partSelection));
      else {
        // Rooms take their doors with them; selected doors elsewhere go too.
        const doors = removeDoors(editor.doc, sheetId, selected.filter((x) => editor.index.isDoor(x)));
        const rooms = removeRooms(doors ? doors.apply(editor.doc) : editor.doc, sheetId, selected);
        const parts = [doors, rooms].filter((c) => c !== null);
        if (parts.length) editor.dispatch(parts.length === 1 ? parts[0]! : compound('Delete', parts));
      }
      return;
    case 'edit.selectAll':
      if (ctx.kind === 'parts') editor.setPartSelection(editor.index.room(ctx.roomId)?.parts.map((p) => p.id) ?? []);
      else if (ctx.kind === 'group') editor.setSelection(editor.index.groupMembers(ctx.groupId));
      else editor.setSelection(editor.activeSheet.rooms.filter((r) => editor.index.isPickable(r.id)).map((r) => r.id));
      return;
    case 'edit.duplicate': {
      if (busy || selected.length === 0) return;
      const rooms = editor.selectedRooms;
      placeCopies(
        editor,
        rooms,
        1,
        view?.visibleRect() ?? null,
        'Duplicate',
        wholeGroups(editor.activeSheet, selected),
        doorsOfRooms(editor.activeSheet, rooms.map((r) => r.id)),
      );
      return;
    }
    case 'edit.merge':
      if (!busy) mergeSelection(editor);
      return;
    case 'edit.group':
      if (!busy) groupSelection(editor);
      return;
    case 'edit.ungroup':
      if (!busy) ungroupSelection(editor);
      return;
    case 'grid.toggleVisible':
      editor.dispatch(setGrid(editor.doc, { visible: !grid.visible }));
      return;
    case 'grid.toggleSnap':
      editor.dispatch(setGrid(editor.doc, { mode: grid.mode === 'snap' ? 'guide' : 'snap' }));
      return;
    case 'view.fit':
      view?.fitToContent();
      return;
    case 'view.fitSelection':
      view?.fitToSelection();
      return;
    case 'outliner.search': {
      const input = document.querySelector<HTMLInputElement>('[data-testid="outliner-search"]');
      input?.focus();
      input?.select();
      return;
    }
    case 'cancel':
      // Esc steps back one level: gesture, part editing or group, Room tool, selection.
      if (busy || editor.hasPreview) {
        view?.cancelGesture();
        editor.cancelPreview();
      } else if (editor.exitContext()) {
        // stepped out of part editing or a group
      } else if (view && view.toolId !== 'select') {
        view.setTool('select');
      } else {
        editor.selectRegion(null);
        editor.setSelection([]);
      }
      return;
  }
  if (id.startsWith('nudge')) {
    if (busy) return;
    const [ux, uy] = NUDGE[id.split('.')[1]!]!;
    // Arrow: one snap step (1 unit in guide mode). Shift+Arrow: one whole cell.
    const step = id.startsWith('nudgeCell') ? grid.cellSize : grid.mode === 'snap' ? snapStep(grid) : 1;
    if (ctx.kind === 'parts') {
      if (editor.partSelection.size === 0) return;
      editor.dispatch(moveParts(editor.doc, sheetId, ctx.roomId, editor.partSelection, ux * step, uy * step), {
        touched: [ctx.roomId],
        merge: repeat,
      });
      return;
    }
    if (selected.length === 0) return;
    // Only doors selected: slide them along their walls (kept on the wall by the editor).
    if (selected.every((x) => editor.index.isDoor(x))) {
      const cmd = updateDoors(
        editor.doc,
        sheetId,
        selected,
        (d) => ({ offset: d.offset + ((d.side === 'n' || d.side === 's' ? ux : uy) * step) }),
        'Nudge door',
      );
      editor.dispatch(cmd, { merge: repeat });
      return;
    }
    editor.dispatch(moveRooms(editor.doc, sheetId, selected, ux * step, uy * step, 'Nudge'), {
      touched: selected,
      merge: repeat,
    });
  }
}

/** Mod+E: fuse the selected rooms into one room (the one drawn first keeps its name and settings). */
export function mergeSelection(editor: Editor): void {
  if (editor.context.kind === 'parts') return;
  const merged = mergeRooms(editor.doc, editor.activeSheetId, editor.selection);
  if (!merged) {
    editor.say('Select two or more rooms to merge');
    editor.dispatch(null);
    return;
  }
  editor.dispatch(merged.command, { select: [merged.survivorId] });
}

/** Mod+G: put the selected rooms in a new group. */
export function groupSelection(editor: Editor): void {
  if (editor.context.kind !== 'map') {
    editor.say('Groups do not nest: leave the group first (Esc)');
    editor.dispatch(null);
    return;
  }
  const grouped = groupRooms(editor.doc, editor.activeSheetId, [...editor.selection]);
  if (!grouped) {
    editor.say('Select two or more rooms to group');
    editor.dispatch(null);
    return;
  }
  editor.dispatch(grouped.command);
}

/** Mod+Shift+G: dissolve the groups of the selected rooms. */
export function ungroupSelection(editor: Editor): void {
  const groups = new Set(editor.selectedRooms.map((r) => r.groupId).filter((g): g is string => g !== null));
  if (groups.size === 0) return;
  editor.resetContext();
  editor.dispatch(ungroup(editor.doc, editor.activeSheetId, groups));
}

/** Detach: pull the selected parts out into a new room, then select it on the map. */
export function detachSelectedParts(editor: Editor): void {
  const ctx = editor.context;
  if (ctx.kind !== 'parts') return;
  const result = detachParts(editor.doc, editor.activeSheetId, ctx.roomId, editor.partSelection);
  if (!result) {
    editor.say('Select some, but not all, of the parts to detach');
    editor.dispatch(null);
    return;
  }
  editor.resetContext();
  editor.dispatch(result.command, { select: [result.newRoomId] });
}

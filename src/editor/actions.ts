import { groupRooms, ungroup } from '../commands/groups';
import { detachParts, mergeRooms, moveParts, removeParts } from '../commands/parts';
import { DOOR_TYPES, removeDoors, updateDoors } from '../commands/doors';
import { moveRooms, removeRooms } from '../commands/rooms';
import { moveItems, removeItems } from '../commands/items';
import { compound, type Command } from '../commands/command';
import { setGrid } from '../commands/settings';
import { snapStep } from '../geometry/snap';
import { LEVEL_ACTIONS, LEVEL_ONLY_ACTIONS, type ActionId } from '../input/keymap';
import type { CanvasView } from '../view/canvasView';
import { doorsOfRooms, itemsToCopy, wholeGroups } from './copies';
import type { Editor } from './editor';
import { runLevelAction } from './levelActions';
import { placeCopies } from './paste';
import { saveLevelPreset } from './levelPresets';
import { presetNaming, savePresetFromSelection } from './presets';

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
  if (editor.levelRoomId !== null ? !LEVEL_ACTIONS.has(id) : LEVEL_ONLY_ACTIONS.has(id)) return;
  if (runLevelAction(id, editor, view, repeat)) return;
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
    case 'tool.icon':
      view?.setTool('icon');
      return;
    case 'tool.text':
      view?.setTool('text');
      return;
    case 'tool.block':
      view?.setTool('block');
      return;
    case 'tool.slope':
      view?.setTool('slope');
      return;
    case 'tool.platform':
      view?.setTool('platform');
      return;
    case 'tool.eraser':
      view?.setTool('eraser');
      return;
    case 'tool.item':
      view?.setTool('item');
      return;
    case 'tool.arc':
      view?.setTool('arc');
      return;
    case 'tool.route':
      view?.setTool('route');
      return;
    case 'tool.callout':
      view?.setTool('callout');
      return;
    case 'tool.camera':
      view?.setTool('camera');
      return;
    case 'tool.logic':
      view?.setTool('logic');
      return;
    case 'view.markup':
      view?.toggleMarkup();
      return;
    case 'trails.clear':
      view?.play.clearTrails();
      return;
    case 'view.photos':
      view?.togglePhotos();
      return;
    case 'view.neighbours':
      view?.toggleNeighbours();
      return;
    case 'tool.moving':
      view?.setTool('moving');
      return;
    case 'tool.obstacle':
      view?.setTool('obstacle');
      return;
    case 'tool.figure':
      view?.setTool('figure');
      return;
    case 'view.tethers':
      view?.toggleTethers();
      return;
    case 'view.levels':
      view?.toggleLevels();
      return;
    case 'view.minimap':
      view?.toggleMinimap();
      return;
    case 'file.export':
      return; // handled by main.tsx, which opens the Export dialog
    case 'preset.save':
      if (busy) return;
      if (editor.levelRoomId !== null ? saveLevelPreset(editor) : savePresetFromSelection(editor)) view?.prefs.set({ presetsOpen: true });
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
      if (view?.play.active) return view.play.undo();
      view?.cancelGesture();
      editor.undo();
      return;
    case 'edit.redo':
      if (view?.play.active) return view.play.redo();
      view?.cancelGesture();
      editor.redo();
      return;
    case 'edit.delete':
      if (busy) return;
      if (ctx.kind === 'parts') editor.dispatch(removeParts(editor.doc, sheetId, ctx.roomId, editor.partSelection));
      else editor.dispatch(deleteSelection(editor));
      return;
    case 'edit.selectAll':
      if (ctx.kind === 'parts') editor.setPartSelection(editor.index.room(ctx.roomId)?.parts.map((p) => p.id) ?? []);
      else if (ctx.kind === 'group') editor.setSelection(editor.index.groupMembers(ctx.groupId));
      else {
        const sheet = editor.activeSheet;
        const ids = [...sheet.rooms.map((r) => r.id), ...sheet.icons.map((i) => i.id), ...sheet.notes.map((n) => n.id)];
        editor.setSelection(ids.filter((id) => editor.index.isPickable(id)));
      }
      return;
    case 'edit.duplicate': {
      if (busy || selected.length === 0) return;
      placeCopies(editor, copySource(editor), 1, view?.visibleRect() ?? null, 'Duplicate');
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
    case 'level.open': {
      if (busy) return;
      // A preset was just saved and its name field is about to open: Enter accepts the name, as it does in the field.
      const naming = presetNaming.get();
      if (naming !== null && editor.doc.presets.some((p) => p.id === naming)) presetNaming.set(null);
      else openSelectedLevel(editor);
      return;
    }
    case 'view.character':
      view?.toggleCharacter();
      return;
    case 'level.play':
      if (!busy) view?.play.start();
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
      // Esc steps back one level: gesture, level, part editing or group, Room tool, selection.
      if (busy || editor.hasPreview) {
        view?.cancelGesture();
        editor.cancelPreview();
      } else if (editor.levelRoomId !== null && view && view.toolId !== 'select') {
        view.setTool('select'); // in a level: put the tool down, then the selection, then go back to the map
      } else if (editor.selectedBeat) {
        editor.selectBeat(null);
      } else if (editor.pointSelection.size > 0) {
        editor.setPointSelection([]);
      } else if (editor.elementSelection.size > 0) {
        editor.setElementSelection([]);
      } else if (editor.exitContext()) {
        // stepped out of a level, part editing or a group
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
    const rooms = selected.filter((x) => editor.index.room(x));
    const items = selected.filter((x) => editor.index.isItem(x));
    const a = rooms.length ? moveRooms(editor.doc, sheetId, rooms, ux * step, uy * step, 'Nudge') : null;
    const b = items.length ? moveItems(a ? a.apply(editor.doc) : editor.doc, sheetId, items, ux * step, uy * step, 'Nudge') : null;
    editor.dispatch(a && b ? compound('Nudge', [a, b]) : (a ?? b), { touched: rooms, merge: repeat });
  }
}

/**
 * Delete: the selected rooms (with their doors, and the icons and notes in
 * them), and any selected doors, icons and notes, as one undo step.
 */
export function deleteSelection(editor: Editor, label = 'Delete'): Command | null {
  const sheetId = editor.activeSheetId;
  const selected = [...editor.selection];
  const parts: Command[] = [];
  let doc = editor.doc;
  const add = (c: Command | null) => {
    if (!c) return;
    parts.push(c);
    doc = c.apply(doc);
  };
  add(removeDoors(doc, sheetId, selected.filter((x) => editor.index.isDoor(x)), label));
  add(removeItems(doc, sheetId, selected, label));
  add(removeRooms(doc, sheetId, selected, label));
  return parts.length === 0 ? null : parts.length === 1 ? parts[0]! : compound(label, parts);
}

/** What copying or duplicating the selection copies: rooms with whole groups, their doors, icons and notes. */
export function copySource(editor: Editor) {
  const sheet = editor.activeSheet;
  const rooms = editor.selectedRooms;
  const roomIds = rooms.map((r) => r.id);
  return {
    rooms,
    groups: wholeGroups(sheet, roomIds),
    doors: doorsOfRooms(sheet, roomIds),
    ...itemsToCopy(sheet, roomIds, [...editor.selection].filter((id) => editor.index.isItem(id))),
  };
}

/** Enter: open the level inside the selected room. */
export function openSelectedLevel(editor: Editor): void {
  const [room, ...more] = editor.selectedRooms;
  if (room && more.length === 0 && editor.selection.size === 1) editor.openLevel(room.id);
  else {
    editor.say('Select one room to open its level');
    editor.dispatch(null);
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

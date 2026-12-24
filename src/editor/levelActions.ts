import { addElements, flipSlopes, moveElements, removeElements } from '../commands/levels';
import { EPS } from '../geometry/rectRegion';
import type { ActionId } from '../input/keymap';
import { newId } from '../model/ids';
import { levelOrigin, tileSize } from '../model/levels';
import { roomBounds, unionRects } from '../model/rooms';
import { elementBounds, isSlope, translateElement } from '../model/terrain';
import type { LevelElement, Rect, Room } from '../model/types';
import type { CanvasView } from '../view/canvasView';
import type { Editor } from './editor';

/** Editing actions inside an open level. They act on the selected terrain. */

const NUDGE: Record<string, [number, number]> = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };

/** The room whose level is open (committed document), or null. */
function openRoom(editor: Editor): Room | null {
  return editor.levelRoomId === null ? null : (editor.index.room(editor.levelRoomId) ?? null);
}

/** Runs an action on the open level's terrain. Returns false if it is not one of these actions. */
export function runLevelAction(id: ActionId, editor: Editor, view: CanvasView | null, repeat: boolean): boolean {
  const room = openRoom(editor);
  if (!room) return false;
  const selected = editor.elementSelection;
  const sheetId = editor.activeSheetId;
  const busy = view?.tool.active ?? false;
  switch (id) {
    case 'edit.delete':
      if (!busy) deleteTerrain(editor);
      return true;
    case 'edit.selectAll':
      if (!busy) editor.setElementSelection(editor.levelIndex.pickable);
      return true;
    case 'edit.duplicate':
      if (!busy) placeTerrain(editor, selectedTerrain(editor), 1, 'Duplicate');
      return true;
    case 'terrain.flip':
      flip(editor, view);
      return true;
  }
  if (!id.startsWith('nudge')) return false;
  if (busy || selected.size === 0) return true;
  const [ux, uy] = NUDGE[id.split('.')[1]!]!;
  const { settings } = editor.doc;
  // Arrow: one tile. Shift+Arrow: one cell of the map.
  const step = id.startsWith('nudgeCell') ? settings.grid.cellSize : tileSize(settings);
  editor.dispatch(moveElements(editor.doc, sheetId, room.id, selected, ux * step, uy * step, 'Nudge'), { merge: repeat });
  return true;
}

/** The selected terrain, in drawing order. */
export function selectedTerrain(editor: Editor): LevelElement[] {
  return (openRoom(editor)?.level?.elements ?? []).filter((e) => editor.elementSelection.has(e.id));
}

export function deleteTerrain(editor: Editor, label = 'Delete'): void {
  const room = openRoom(editor);
  if (room) editor.dispatch(removeElements(editor.doc, editor.activeSheetId, room.id, editor.elementSelection, label));
}

/** F: flips the selected slopes; with the Slope tool, the slope being drawn and the ones after it. */
function flip(editor: Editor, view: CanvasView | null): void {
  if (view?.toolId === 'slope') {
    editor.slopeCeiling = !editor.slopeCeiling;
    view.refreshGesture();
    return;
  }
  if (view?.tool.active) return;
  flipSelected(editor);
}

export function flipSelected(editor: Editor): void {
  const room = openRoom(editor);
  if (!room) return;
  if (!selectedTerrain(editor).some(isSlope)) {
    editor.say('Select a slope to flip');
    editor.dispatch(null);
    return;
  }
  editor.dispatch(flipSlopes(editor.doc, editor.activeSheetId, room.id, editor.elementSelection));
}

/**
 * Adds copies of terrain to the open level as one undo step and selects
 * them. They land where the originals are in their own level, moved by `step`
 * tiles (0 = in place, for the first paste after a cut), and are brought
 * inside the room if that spot is outside it.
 */
export function placeTerrain(editor: Editor, source: readonly LevelElement[], step: number, label: string): boolean {
  const room = openRoom(editor);
  const bounds = unionRects(source.map(elementBounds).filter((b): b is Rect => b !== null));
  const box = room && roomBounds(room);
  if (!room || !bounds || !box) return false;
  const tile = tileSize(editor.doc.settings);
  const origin = levelOrigin(room);
  const dx = fitInside(bounds.x + step * tile, bounds.width, box.x - origin.x, box.width, tile) - bounds.x;
  const dy = fitInside(bounds.y + step * tile, bounds.height, box.y - origin.y, box.height, tile) - bounds.y;
  const copies = source.map((e) => ({ ...translateElement(e, dx, dy), id: newId() }));
  if (!editor.dispatch(addElements(editor.doc, editor.activeSheetId, room.id, copies, label))) return false;
  editor.setElementSelection(copies.map((e) => e.id));
  return true;
}

/** Moves a span by whole tiles until it is inside another, or starts with it if it is too long. */
function fitInside(at: number, size: number, from: number, length: number, tile: number): number {
  const over = at + size - (from + length);
  if (over > EPS) at -= Math.ceil(over / tile - EPS) * tile;
  if (at < from - EPS) at += Math.ceil((from - at) / tile - EPS) * tile;
  return at;
}

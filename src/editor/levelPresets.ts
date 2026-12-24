import { compound, type Command } from '../commands/command';
import { addElements } from '../commands/levels';
import { newId } from '../model/ids';
import { isOnMap, levelRequirements, mapLevelRequirements } from '../model/levelContents';
import { levelOrigin, playerHeight, tileSize } from '../model/levels';
import { copyElements } from '../model/logic';
import { isTrace } from '../model/photos';
import { roomBounds, unionRects } from '../model/rooms';
import { elementBounds, translateElement } from '../model/terrain';
import type { LevelElement, LevelPreset, Rect } from '../model/types';
import type { Editor } from './editor';
import { anchorBounds, fitInside, selectedToCopy } from './levelActions';
import { addLevelPresets, matchRequirements, presetNaming } from './presets';

/**
 * Level presets: pieces of a level, such as a jump puzzle or a trap, saved
 * to place again in any level of any world.
 */

/** Where the pieces reach, measured as they are saved. */
export function levelPresetBounds(preset: Pick<LevelPreset, 'elements'>, player: number): Rect | null {
  return unionRects(preset.elements.map((e) => elementBounds(e, player)).filter((b): b is Rect => b !== null));
}

function presetName(editor: Editor): string {
  const taken = new Set(editor.doc.levelPresets.map((p) => p.name));
  for (let i = editor.doc.levelPresets.length + 1; ; i++) if (!taken.has(`Preset ${i}`)) return `Preset ${i}`;
}

/** A map icon as an item that is only in a level: placing a preset never adds to the map. */
function offMap(e: LevelElement): LevelElement {
  if (!isOnMap(e)) return e;
  const { onMap: _m, locked: _l, ...item } = e;
  return item as LevelElement;
}

/**
 * A preset of what is selected in the open level, with the wires between the
 * pieces and the keys and abilities they use, but without trace photos. Moved
 * so its top-left corner is in the first tile, by whole tiles so everything
 * keeps its place on them. Null if nothing that can be saved is selected.
 */
export function levelPresetFromSelection(editor: Editor, name = presetName(editor)): LevelPreset | null {
  const copies = copyElements(selectedToCopy(editor).filter((e) => !isTrace(e)).map(offMap));
  const { settings, requirements } = editor.doc;
  const bounds = levelPresetBounds({ elements: copies }, playerHeight(settings));
  if (!bounds) return null;
  const tile = tileSize(settings);
  const [dx, dy] = [-Math.floor(bounds.x / tile) * tile, -Math.floor(bounds.y / tile) * tile];
  const elements = copies.map((e) => translateElement(e, dx, dy));
  const used = levelRequirements({ x: 0, y: 0, elements });
  return { id: newId(), name, elements, requirements: requirements.filter((r) => used.has(r.id)) };
}

/** Mod+Shift+P in a level: saves the selected pieces as a preset (one undo step) and starts naming it. Returns its id. */
export function saveLevelPreset(editor: Editor): string | null {
  const preset = levelPresetFromSelection(editor);
  if (!preset) {
    editor.say('Select something in the level to save as a preset');
    editor.dispatch(null);
    return null;
  }
  if (!editor.dispatch(addLevelPresets(editor.doc, [preset]))) return null;
  editor.say(`Saved preset “${preset.name}”`);
  presetNaming.set(preset.id);
  return preset.id;
}

export interface LevelPlacement {
  command: Command;
  /** The new pieces, to select afterwards. */
  ids: string[];
}

/**
 * Gets a copy of a preset ready for the open level. The function it returns
 * places the copy with its first tile `at` a point measured from the level's
 * origin, kept inside the room where it fits (`free` is off the tiles), as
 * one undo step. The pieces are the same ones each time, so it can be called
 * for every step of a drag. Keys and abilities are matched as for rooms.
 */
export function levelPlacer(editor: Editor, preset: LevelPreset): ((at: { x: number; y: number }, free?: boolean) => LevelPlacement | null) | null {
  const { doc } = editor;
  const room = editor.levelRoomId === null ? undefined : editor.index.room(editor.levelRoomId);
  const box = room && roomBounds(room);
  const label = `Place ${preset.name}`;
  const { req, command: first } = matchRequirements(doc, preset.requirements, label);
  const copies = copyElements(mapLevelRequirements({ x: 0, y: 0, elements: [...preset.elements] }, req)!.elements);
  const bounds = anchorBounds(copies, playerHeight(doc.settings));
  if (!room || !box || !bounds) return null;
  const origin = levelOrigin(room);
  const tile = tileSize(doc.settings);
  const ready = first ? first.apply(doc) : doc;
  const sheetId = editor.activeSheetId;
  const ids = copies.map((e) => e.id);
  const inside = (at: number, size: number, from: number, length: number, step: number) => (size > length ? at : fitInside(at, size, from, length, step));
  return (at, free = false) => {
    const step = free ? 0 : tile;
    const dx = inside(bounds.x + at.x, bounds.width, box.x - origin.x, box.width, step) - bounds.x;
    const dy = inside(bounds.y + at.y, bounds.height, box.y - origin.y, box.height, step) - bounds.y;
    const add = addElements(ready, sheetId, room.id, copies.map((e) => translateElement(e, dx, dy)), label);
    return add && { command: first ? compound(label, [first, add]) : add, ids };
  };
}

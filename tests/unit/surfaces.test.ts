import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { addRequirement, deleteRequirement } from '../../src/commands/doors';
import { addIcons, createIcon } from '../../src/commands/items';
import { addElements, eraseTerrain, moveElements, outsideIds, removeElements, setFlow, setFlowSpeed, setOnMap, setSurface, updateLevelItems } from '../../src/commands/levels';
import { detachParts, mergeRooms } from '../../src/commands/parts';
import { addRooms, moveRooms } from '../../src/commands/rooms';
import { setPlayerHeight } from '../../src/commands/settings';
import { runAction } from '../../src/editor/actions';
import { parseTerrain, serializeTerrain } from '../../src/editor/clipboard';
import { Editor } from '../../src/editor/editor';
import { DEFAULT_KEYMAP, matchAction } from '../../src/input/keymap';
import { isOnMap } from '../../src/model/levelContents';
import { playerHeight } from '../../src/model/levels';
import { createProject } from '../../src/model/project';
import { createRoom } from '../../src/model/rooms';
import { flowSpeedOf, groundKind } from '../../src/model/surfaces';
import type { BlockElement, FigureElement, ItemElement, LevelElement, PlatformElement, Rect, Room, SurfaceKind } from '../../src/model/types';
import { parseProject, serializeProject } from '../../src/storage/serialize';

const C = 32;
const T = 8;
const cells = (x: number, y: number, w: number, h: number): Rect => ({ x: x * C, y: y * C, width: w * C, height: h * C });
const block = (id: string, x: number, y: number, w: number, h: number, surface?: SurfaceKind): BlockElement => ({ id, type: 'block', rects: [{ x: x * T, y: y * T, width: w * T, height: h * T }], ...(surface && { surface }) });
const platform = (id: string, x: number, y: number, w: number): PlatformElement => ({ id, type: 'platform', x: x * T, y: y * T, width: w * T });
/** An item in the middle of a tile. */
const item = (id: string, col: number, row: number, more: Partial<ItemElement> = {}): ItemElement => ({ id, type: 'item', kind: 'collectible', x: (col + 0.5) * T, y: (row + 0.5) * T, size: T, label: '', givesRequirementId: null, requirementId: null, ...more });
const figure = (id: string, col: number, row: number): FigureElement => ({ id, type: 'figure', x: (col + 0.5) * T, y: row * T });

/** A hall of 24 × 16 tiles (6 × 4 cells at 2,2), with a side room on its right. */
function setup(...elements: LevelElement[]) {
  const editor = new Editor(createProject());
  const sheetId = editor.activeSheetId;
  const hall = createRoom(cells(2, 2, 6, 4), editor.activeLayerId, 'Hall');
  const side = createRoom(cells(8, 2, 4, 4), editor.activeLayerId, 'Side');
  editor.dispatch(addRooms(sheetId, [hall, side]));
  if (elements.length) editor.dispatch(addElements(editor.doc, sheetId, hall.id, elements, 'Draw'));
  const sheet = () => editor.doc.sheets[0]!;
  const room = (id = hall.id): Room => sheet().rooms.find((r) => r.id === id)!;
  const drawn = (id = hall.id) => room(id).level?.elements ?? [];
  const icon = (id: string) => sheet().icons.find((i) => i.id === id);
  /** A map icon in the hall's top left cell. */
  const boss = () => {
    const i = createIcon({ kind: 'boss', x: 2.5 * C, y: 2.5 * C, size: C, layerId: editor.activeLayerId, roomId: hall.id });
    editor.dispatch(addIcons(editor.doc, sheetId, [i]));
    return i.id;
  };
  return { editor, sheetId, hall, side, sheet, room, drawn, icon, boss };
}

function roundTrip(editor: Editor, run: () => void) {
  const before = editor.doc;
  const depth = editor.undoDepth;
  run();
  const after = editor.doc;
  expect(after).not.toEqual(before);
  expect(editor.undoDepth).toBe(depth + 1);
  editor.undo();
  expect(editor.doc).toEqual(before);
  editor.redo();
  expect(editor.doc).toEqual(after);
  expect(parseProject(serializeProject(after))).toEqual(after);
}

describe('types of ground', () => {
  it('a piece changes type in one step, and solid is stored as no type', () => {
    const { editor, sheetId, hall, drawn } = setup(block('a', 0, 14, 4, 2), platform('p', 6, 8, 4));
    const ids = new Set(['a', 'p']);
    roundTrip(editor, () => editor.dispatch(setSurface(editor.doc, sheetId, hall.id, ids, 'crumbling')));
    expect(drawn().map(groundKind)).toEqual(['crumbling', 'crumbling']);
    // A platform cannot be water, so only the block changes.
    editor.dispatch(setSurface(editor.doc, sheetId, hall.id, ids, 'water'));
    expect(drawn().map(groundKind)).toEqual(['water', 'crumbling']);
    editor.dispatch(setSurface(editor.doc, sheetId, hall.id, ids, 'solid'));
    expect(drawn().every((e) => !('surface' in e))).toBe(true);
    expect(setSurface(editor.doc, sheetId, hall.id, ids, 'solid')).toBeNull();
  });

  it('only water has a current, and loses it with its type', () => {
    const { editor, sheetId, hall, drawn } = setup(block('w', 0, 10, 4, 4, 'water'), block('a', 6, 10, 4, 4));
    const ids = new Set(['w', 'a']);
    roundTrip(editor, () => editor.dispatch(setFlow(editor.doc, sheetId, hall.id, ids, 'e')));
    expect(drawn()[0]).toMatchObject({ flow: 'e' });
    expect(drawn()[1]).not.toHaveProperty('flow');
    editor.dispatch(setSurface(editor.doc, sheetId, hall.id, ids, 'kill'));
    expect(drawn()[0]).not.toHaveProperty('flow');
  });

  it('a current says how strong it is only once that is changed, and keeps it when it turns', () => {
    const { editor, sheetId, hall, drawn } = setup(block('w', 0, 10, 12, 4, 'water'), block('still', 14, 10, 4, 4, 'water'));
    const ids = new Set(['w', 'still']);
    expect(setFlowSpeed(editor.doc, sheetId, hall.id, ids, 5)).toBeNull();
    editor.dispatch(setFlow(editor.doc, sheetId, hall.id, new Set(['w']), 'e'));
    expect(drawn().map(flowSpeedOf)).toEqual([3, 0]);
    expect(drawn()[0]).not.toHaveProperty('flowSpeed');
    roundTrip(editor, () => editor.dispatch(setFlowSpeed(editor.doc, sheetId, hall.id, ids, 99)));
    expect(drawn().map(flowSpeedOf)).toEqual([30, 0]);
    editor.dispatch(setFlow(editor.doc, sheetId, hall.id, ids, 'n'));
    expect(drawn().map(flowSpeedOf)).toEqual([30, 3]);
    editor.dispatch(eraseTerrain(editor.doc, sheetId, hall.id, [{ x: 4 * T, y: 9 * T, width: 2 * T, height: 6 * T }]));
    expect(drawn().map(flowSpeedOf).sort((a, b) => a - b)).toEqual([3, 30, 30]);
    // Erasing through the middle made new pieces.
    editor.dispatch(setFlow(editor.doc, sheetId, hall.id, new Set(drawn().map((e) => e.id)), null));
    expect(drawn().every((e) => !('flowSpeed' in e) && !('flow' in e))).toBe(true);
  });

  it('an unknown type from a later version is kept, and counts as solid', () => {
    const odd = { ...block('x', 0, 0, 2, 2), surface: 'ice' } as unknown as LevelElement;
    const { editor, drawn } = setup(odd);
    expect(groundKind(drawn()[0]!)).toBe('solid');
    expect(parseProject(serializeProject(editor.doc)).sheets[0]!.rooms[0]!.level!.elements[0]).toMatchObject({ surface: 'ice' });
  });

  it('erased and detached pieces keep their type', () => {
    const { editor, sheetId, hall, drawn } = setup(block('w', 0, 10, 12, 4, 'water'));
    editor.dispatch(eraseTerrain(editor.doc, sheetId, hall.id, [{ x: 4 * T, y: 9 * T, width: 2 * T, height: 6 * T }]));
    expect(drawn().every((e) => groundKind(e) === 'water')).toBe(true);
    const two = setup();
    const joined = { ...createRoom(cells(20, 2, 4, 4), two.editor.activeLayerId, 'Two') };
    joined.parts = [...joined.parts, { ...joined.parts[0]!, id: 'part-b', x: 24 * C }];
    two.editor.dispatch(addRooms(two.sheetId, [joined]));
    two.editor.dispatch(addElements(two.editor.doc, two.sheetId, joined.id, [block('l', 10, 12, 12, 4, 'kill'), item('i', 20, 4), figure('f', 3, 12)], 'Draw'));
    roundTrip(two.editor, () => two.editor.dispatch(detachParts(two.editor.doc, two.sheetId, joined.id, new Set(['part-b']))!.command));
    const rooms = two.sheet().rooms.slice(2);
    expect(rooms).toHaveLength(2);
    const kinds = rooms.map((r) => r.level!.elements.map((e) => `${e.type}:${groundKind(e)}`).sort());
    expect(kinds).toContainEqual(['block:kill', 'figure:solid']);
    expect(kinds).toContainEqual(['block:kill', 'item:solid']);
  });

  it('where types overlap, the one drawn on top is picked', () => {
    const { editor, hall } = setup(block('k', 0, 0, 4, 4, 'kill'), block('s', 0, 0, 4, 4), block('w', 0, 0, 8, 4, 'water'));
    editor.openLevel(hall.id);
    expect(editor.levelIndex.elementAt({ x: 8, y: 8 }, 0)?.id).toBe('k');
    expect(editor.levelIndex.elementAt({ x: 6 * T, y: 8 }, 0)?.id).toBe('w');
  });
});

describe('items and the player figure', () => {
  it('are kept whole outside the room, and flagged by their middle', () => {
    const { editor, sheetId, hall, room } = setup(item('in', 23, 3), item('out', 24, 3), figure('stands', 5, 16), figure('under', 5, 18));
    expect(outsideIds(room(), undefined, playerHeight(editor.doc.settings))).toEqual(['out', 'under']);
    // A taller figure reaches back in.
    editor.dispatch(setPlayerHeight(editor.doc, 6));
    expect(outsideIds(room(), undefined, playerHeight(editor.doc.settings))).toEqual(['out']);
    editor.dispatch(moveElements(editor.doc, sheetId, hall.id, new Set(['out']), -T, 0));
    expect(outsideIds(room(), undefined, playerHeight(editor.doc.settings))).toEqual([]);
  });

  it('the eraser leaves them alone', () => {
    const { editor, sheetId, hall, drawn } = setup(block('a', 0, 0, 4, 4), item('i', 1, 1), figure('f', 2, 3));
    editor.dispatch(eraseTerrain(editor.doc, sheetId, hall.id, [{ x: 0, y: 0, width: 4 * T, height: 4 * T }]));
    expect(drawn().map((e) => e.id)).toEqual(['i', 'f']);
  });

  it('go with the clipboard, together with ground', () => {
    const { drawn } = setup(block('a', 0, 0, 4, 4, 'bumper'), item('i', 1, 1, { label: 'Coin' }), figure('f', 2, 3));
    const back = parseTerrain(serializeTerrain(drawn()));
    expect(back).toHaveLength(3);
    expect(back!.map((e) => e.type)).toEqual(['block', 'item', 'figure']);
  });

  it('player height is one undoable setting, kept within its limits', () => {
    const { editor } = setup();
    roundTrip(editor, () => editor.dispatch(setPlayerHeight(editor.doc, 3)));
    editor.dispatch(setPlayerHeight(editor.doc, 999));
    expect(editor.doc.settings.scale.playerHeight).toBe(16);
  });

  it('deleting a key takes it off the items that give it and the locks that need it', () => {
    const { editor, drawn, boss, icon } = setup(item('i', 1, 1, { givesRequirementId: 'k' }), item('l', 2, 2, { kind: 'lock', requirementId: 'k' }));
    const id = boss();
    editor.dispatch(addRequirement(editor.doc, { id: 'k', name: 'Key', color: '#ffffff', kind: 'key' }));
    editor.dispatch(updateLevelItems(editor.doc, editor.activeSheetId, editor.doc.sheets[0]!.rooms[0]!.id, new Set([id]), { kind: 'lock', requirementId: 'k' }, 'Lock'));
    expect(icon(id)!.requirementId).toBe('k');
    roundTrip(editor, () => editor.dispatch(deleteRequirement(editor.doc, 'k')));
    expect(drawn()).toMatchObject([{ givesRequirementId: null }, { requirementId: null }]);
    expect(icon(id)!.requirementId).toBeNull();
  });
});

describe('one icon, two places', () => {
  it('moving an icon in the level leaves the map alone, and the other way round', () => {
    const { editor, sheetId, hall, icon, boss } = setup();
    const id = boss();
    editor.openLevel(hall.id);
    const [shown] = editor.levelContents;
    expect(shown).toMatchObject({ id, type: 'item', onMap: true, x: 16, y: 16, size: T });
    roundTrip(editor, () => editor.dispatch(moveElements(editor.doc, sheetId, hall.id, new Set([id]), 40, 24)));
    expect(icon(id)).toMatchObject({ x: 80, y: 80, size: C, inLevel: { x: 120, y: 104, size: T } });
  });

  it('both places move with the room', () => {
    const { editor, sheetId, hall, icon, boss } = setup();
    const id = boss();
    editor.dispatch(moveElements(editor.doc, sheetId, hall.id, new Set([id]), 40, 24));
    roundTrip(editor, () => editor.dispatch(moveRooms(editor.doc, sheetId, [hall.id], 64, 320)));
    expect(icon(id)).toMatchObject({ x: 144, y: 400, inLevel: { x: 184, y: 424 } });
  });

  it('naming, deleting and undoing work on the icon itself', () => {
    const { editor, sheetId, hall, icon, boss, drawn } = setup(block('a', 0, 14, 4, 2));
    const id = boss();
    roundTrip(editor, () => editor.dispatch(updateLevelItems(editor.doc, sheetId, hall.id, new Set([id]), { label: 'Hornet' }, 'Name')));
    expect(icon(id)!.label).toBe('Hornet');
    expect(icon(id)!.inLevel).toBeUndefined();
    roundTrip(editor, () => editor.dispatch(removeElements(editor.doc, sheetId, hall.id, new Set([id, 'a']), 'Delete')));
    expect(icon(id)).toBeUndefined();
    expect(drawn()).toEqual([]);
  });

  it('Show on the map makes an item an icon at its spot, and back', () => {
    const { editor, sheetId, hall, icon, drawn } = setup(item('i', 10, 6, { label: 'Charm' }));
    roundTrip(editor, () => editor.dispatch(setOnMap(editor.doc, sheetId, hall.id, new Set(['i']), true)));
    expect(drawn()).toEqual([]);
    expect(icon('i')).toMatchObject({ kind: 'collectible', label: 'Charm', roomId: hall.id, x: 64 + 84, y: 64 + 52, size: C, inLevel: { size: T } });
    expect(setOnMap(editor.doc, sheetId, hall.id, new Set(['i']), true)).toBeNull();
    roundTrip(editor, () => editor.dispatch(setOnMap(editor.doc, sheetId, hall.id, new Set(['i']), false)));
    expect(icon('i')).toBeUndefined();
    expect(drawn()).toMatchObject([{ id: 'i', x: 84, y: 52, label: 'Charm' }]);
    expect(drawn().some(isOnMap)).toBe(false);
  });

  it('an edit to the ground does not touch the icons, and erasing never removes them', () => {
    const { editor, sheetId, hall, sheet, boss } = setup(block('a', 0, 0, 8, 8));
    boss();
    const { icons } = sheet();
    editor.dispatch(eraseTerrain(editor.doc, sheetId, hall.id, [{ x: 0, y: 0, width: 32, height: 32 }]));
    expect(sheet().icons).toBe(icons);
  });

  it('icons on a hidden layer are left out, and ones on a locked layer cannot be picked', () => {
    const { editor, hall, boss } = setup();
    const id = boss();
    editor.openLevel(hall.id);
    expect(editor.levelIndex.elementAt({ x: 16, y: 16 }, 0)?.id).toBe(id);
    const layer = (patch: object) => {
      const doc = editor.doc;
      const again = new Editor({ ...doc, sheets: [{ ...doc.sheets[0]!, layers: doc.sheets[0]!.layers.map((l) => ({ ...l, ...patch })) }] });
      again.openLevel(hall.id);
      return again;
    };
    expect(layer({ visible: false }).levelContents).toEqual([]);
    const locked = layer({ locked: true });
    expect(locked.levelContents).toHaveLength(1);
    expect(locked.levelIndex.elementAt({ x: 16, y: 16 }, 0)).toBeNull();
  });

  it('merging rooms keeps the icon where it was in both', () => {
    const { editor, sheetId, hall, side, icon, boss } = setup();
    const id = boss();
    editor.dispatch(moveElements(editor.doc, sheetId, hall.id, new Set([id]), 40, 24));
    const was = icon(id)!.inLevel;
    editor.dispatch(mergeRooms(editor.doc, sheetId, [side.id, hall.id])!.command);
    expect(icon(id)!.inLevel).toEqual(was);
  });

  it('a copied room copies its icons with their places', () => {
    const { editor, sheetId, hall, boss, sheet } = setup();
    const id = boss();
    editor.dispatch(moveElements(editor.doc, sheetId, hall.id, new Set([id]), 40, 24));
    editor.setSelection([hall.id]);
    runAction('edit.duplicate', editor, null);
    const copy = sheet().icons.find((i) => i.id !== id)!;
    const dx = copy.x - 80;
    expect(copy.roomId).not.toBe(hall.id);
    expect(copy.inLevel).toEqual({ x: 120 + dx, y: 104 + (copy.y - 80), size: T });
  });

  it('undo in a level reaches icon edits seen there, and stops at map ones', () => {
    const { editor, sheetId, hall, icon, boss } = setup();
    const id = boss();
    editor.openLevel(hall.id);
    editor.dispatch(moveElements(editor.doc, sheetId, hall.id, new Set([id]), 8, 0));
    runAction('edit.undo', editor, null);
    expect(icon(id)!.inLevel).toBeUndefined();
    runAction('edit.undo', editor, null);
    expect(editor.levelRoomId === null || icon(id) === undefined).toBe(true);
  });
});

describe('keys', () => {
  const press = (key: string) => ({ key, code: /\d/.test(key) ? `Digit${key}` : `Key${key.toUpperCase()}`, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false }) as never;
  it('I and 1 to 6 mean different things on the map and in a level', () => {
    const map = (k: string) => matchAction(press(k), DEFAULT_KEYMAP, true, false);
    const level = (k: string) => matchAction(press(k), DEFAULT_KEYMAP, true, true);
    expect([map('i'), level('i')]).toEqual(['tool.icon', 'tool.item']);
    expect(level('2')).toBe('ground.type2');
    expect(map('2')).not.toBe('ground.type2');
    expect(level('c')).toBe('tool.figure');
  });
});

describe('schema 9', () => {
  const file = (name: string) => readFileSync(new URL(`../fixtures/${name}.omnia.json`, import.meta.url), 'utf8');
  it('a v8 file gains a player height, a camera size and nothing else', () => {
    const raw = JSON.parse(file('v8-freehand'));
    const doc = parseProject(file('v8-freehand'));
    expect(doc.settings.scale).toEqual({ ...raw.settings.scale, playerHeight: 2, cameraWidth: 32, cameraHeight: 18 });
    expect(doc.sheets).toEqual(raw.sheets);
  });
  it('the v9 fixture reads back exactly, unknown fields and types too', () => {
    const raw = JSON.parse(file('v9-surfaces'));
    const doc = parseProject(file('v9-surfaces'));
    expect(doc.sheets).toEqual(raw.sheets);
    expect(doc.settings.scale.playerHeight).toBe(2.5);
    expect(parseProject(serializeProject(doc))).toEqual(doc);
  });
});

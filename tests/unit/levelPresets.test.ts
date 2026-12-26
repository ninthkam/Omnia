import { upgraded } from './upgraded';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { addDoors } from '../../src/commands/doors';
import { addIcons, createIcon } from '../../src/commands/items';
import { addElements } from '../../src/commands/levels';
import { addRooms } from '../../src/commands/rooms';
import { runAction } from '../../src/editor/actions';
import { Editor } from '../../src/editor/editor';
import { levelPlacer, levelPresetFromSelection, saveLevelPreset } from '../../src/editor/levelPresets';
import { addPhoto } from '../../src/editor/photos';
import { addLevelPresets, addLibrary, countText, deletePreset, presetNaming, presetsToImport, renamePreset } from '../../src/editor/presets';
import { DEFAULT_KEYMAP, matchAction } from '../../src/input/keymap';
import { createProject } from '../../src/model/project';
import { createRoom } from '../../src/model/rooms';
import type { Door, LevelElement, LevelPreset, Room } from '../../src/model/types';
import { parseLibrary, serializeLibrary } from '../../src/storage/presetLibrary';
import { parseProject, serializeProject } from '../../src/storage/serialize';

const C = 32;
const T = 8;
const el = (e: object) => e as LevelElement;
const block = (id: string, x: number, y: number, w = 1, h = 1) => el({ id, type: 'block', rects: [{ x: x * T, y: y * T, width: w * T, height: h * T }] });
const lever = (id: string, x: number, y: number) => el({ id, type: 'trigger', kind: 'lever', x: x * T, y: y * T, width: T, height: T });
const wire = (id: string, from: string, to: string) => el({ id, type: 'wire', from, to, text: '' });
const item = (id: string, x: number, y: number, gives: string | null = null) => el({ id, type: 'item', kind: 'key', x: x * T, y: y * T, size: T, label: '', givesRequirementId: gives, requirementId: null });

/** A hall of 24 × 16 tiles at (2, 2) with a door and a boss on the map, its level open. */
function setup(...elements: LevelElement[]) {
  const editor = new Editor(createProject());
  const sheetId = editor.activeSheetId;
  const hall = createRoom({ x: 2 * C, y: 2 * C, width: 6 * C, height: 4 * C }, editor.activeLayerId, 'Hall');
  editor.dispatch(addRooms(sheetId, [hall]));
  const door: Door = { id: 'door', layerId: editor.activeLayerId, roomId: hall.id, partId: hall.parts[0]!.id, side: 'e', offset: C, width: C, type: 'open', requirementId: null, direction: 'out', toRoomId: null };
  editor.dispatch(addDoors(editor.doc, sheetId, [door]));
  editor.dispatch(addIcons(editor.doc, sheetId, [createIcon({ id: 'boss', layerId: editor.activeLayerId, kind: 'boss', x: 4 * C, y: 4 * C, size: C, roomId: hall.id })]));
  if (elements.length) editor.dispatch(addElements(editor.doc, sheetId, hall.id, elements, 'Draw'));
  editor.openLevel(hall.id);
  const room = (): Room => editor.doc.sheets[0]!.rooms.find((r) => r.id === hall.id)!;
  const drawn = (): any[] => [...(room().level?.elements ?? [])];
  return { editor, sheetId, hall, room, drawn };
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
}

const preset = (elements: LevelElement[], more: Partial<LevelPreset> = {}): LevelPreset => ({ id: 'p', name: 'Trap', elements, requirements: [], ...more });

describe('saving', () => {
  it('Mod+Shift+P saves the selected pieces from the first tile on, in one undo step, ready to name', () => {
    const { editor } = setup(block('a', 5, 6, 3, 1), el({ id: 'm', type: 'platform', x: 6 * T + 3, y: 4 * T + 2, width: 2 * T }), block('other', 1, 1));
    editor.setElementSelection(['a', 'm']);
    const key = { key: 'P', code: 'KeyP', metaKey: true, ctrlKey: false, altKey: false, shiftKey: true } as KeyboardEvent;
    expect(matchAction(key, DEFAULT_KEYMAP, true, true)).toBe('preset.save');
    roundTrip(editor, () => runAction('preset.save', editor, null));
    const [p] = editor.doc.levelPresets;
    expect(p!.name).toBe('Preset 1');
    expect(presetNaming.get()).toBe(p!.id);
    // What was off the tiles still is, by as much.
    expect(p!.elements).toMatchObject([{ rects: [{ x: 0, y: 2 * T, width: 3 * T, height: T }] }, { x: T + 3, y: 2 }]);
    expect(p!.elements.map((e) => e.id)).not.toContain('a');
    expect(editor.doc.presets).toEqual([]);
    expect(parseProject(serializeProject(editor.doc))).toEqual(editor.doc);
  });

  it('wires come along only with both their ends, and never to a door', () => {
    const { editor } = setup(lever('l', 1, 1), item('k', 4, 1), item('far', 9, 9), wire('w1', 'l', 'k'), wire('w2', 'l', 'far'), wire('w3', 'l', 'door'));
    editor.setElementSelection(['l', 'k', 'w2']);
    const p = levelPresetFromSelection(editor)!;
    const wires = p.elements.filter((e) => e.type === 'wire') as any[];
    expect(wires).toHaveLength(1);
    expect([wires[0].from, wires[0].to]).toEqual([p.elements[0]!.id, p.elements[1]!.id]);
  });

  it('a map icon is saved as an item, and photos are left out', () => {
    const { editor } = setup();
    editor.setElementSelection(['boss']);
    const p = levelPresetFromSelection(editor)!;
    expect(p.elements).toMatchObject([{ type: 'item', kind: 'boss' }]);
    expect(p.elements[0]).not.toHaveProperty('onMap');
    addPhoto(editor, { id: 'pic', name: 'Sketch', width: 40, height: 30, data: 'data:image/png;base64,x' });
    const { doc } = editor;
    expect(saveLevelPreset(editor)).toBeNull();
    expect(editor.doc).toBe(doc);
  });
});

describe('placing', () => {
  it('lands on the tiles as one undo step, with new ids and its wires joined', () => {
    const { editor, drawn } = setup();
    const p = preset([lever('l', 0, 0), item('k', 3, 0), wire('w', 'l', 'k')]);
    const placed = levelPlacer(editor, p)!({ x: 5 * T, y: 6 * T })!;
    roundTrip(editor, () => editor.dispatch(placed.command));
    const [l, k, w] = drawn();
    expect([l.x, l.y, k.x]).toEqual([5 * T, 6 * T, 8 * T]);
    expect([w.from, w.to]).toEqual([l.id, k.id]);
    expect(placed.ids).toEqual([l.id, k.id, w.id]);
    expect(l.id).not.toBe('l');
    // The map gains nothing.
    expect(editor.doc.sheets[0]!.icons).toHaveLength(1);
  });

  it('stays inside the room, unless it is larger than the room', () => {
    const { editor } = setup();
    const at = (p: LevelPreset, x: number, y: number, free = false) => {
      const placed = levelPlacer(editor, p)!({ x, y }, free)!;
      const rooms = placed.command.apply(editor.doc).sheets[0]!.rooms;
      const r = (rooms[0]!.level!.elements[0] as any).rects[0];
      return [r.x / T, r.y / T];
    };
    const small = preset([block('b', 0, 0, 4, 2)]);
    expect(at(small, 22 * T, -3 * T)).toEqual([20, 0]);
    expect(at(small, 19.5 * T, 15.25 * T, true)).toEqual([19.5, 14]);
    // Wider than the 24 tiles of the room: it goes where it is put sideways, but not up and down.
    expect(at(preset([block('b', 0, 0, 30, 2)]), -4 * T, 40 * T)).toEqual([-4, 14]);
  });

  it('keys and abilities are matched by name, or added in the same step', () => {
    const { editor, drawn } = setup();
    const p = preset([item('k', 0, 0, 'r1')], { requirements: [{ id: 'r1', name: 'Red Key', kind: 'key', color: '#f00' } as any] });
    roundTrip(editor, () => editor.dispatch(levelPlacer(editor, p)!({ x: 0, y: 0 })!.command));
    const [added] = editor.doc.requirements;
    expect(added).toMatchObject({ name: 'Red Key', kind: 'key' });
    expect(drawn()[0].givesRequirementId).toBe(added!.id);
    editor.dispatch(levelPlacer(editor, p)!({ x: 5 * T, y: 0 })!.command);
    expect(editor.doc.requirements).toHaveLength(1);
    expect(drawn()[1].givesRequirementId).toBe(added!.id);
  });

  it('needs an open level', () => {
    const { editor } = setup();
    editor.exitContext();
    expect(levelPlacer(editor, preset([block('b', 0, 0)]))).toBeNull();
  });
});

describe('the library', () => {
  const file = (name: string) => readFileSync(new URL(`../fixtures/${name}.omnia.json`, import.meta.url), 'utf8');

  it('rename and delete work on either kind', () => {
    const { editor } = setup();
    editor.dispatch(addLevelPresets(editor.doc, [preset([block('b', 0, 0)])]));
    roundTrip(editor, () => editor.dispatch(renamePreset(editor.doc, 'p', 'Pit')));
    expect(editor.doc.levelPresets[0]!.name).toBe('Pit');
    roundTrip(editor, () => editor.dispatch(deletePreset(editor.doc, 'p')));
    expect(editor.doc.levelPresets).toEqual([]);
  });

  it('one file holds both kinds, and importing adds both as one undo step with names that do not clash', () => {
    const doc = parseProject(file('v15-level-presets'));
    const text = serializeLibrary(doc);
    const back = parseLibrary(text);
    expect(back).toEqual({ presets: doc.presets, levelPresets: doc.levelPresets });
    const editor = new Editor(doc);
    const incoming = { presets: presetsToImport(doc.presets, back.presets), levelPresets: presetsToImport(doc.levelPresets, back.levelPresets) };
    roundTrip(editor, () => editor.dispatch(addLibrary(editor.doc, incoming)));
    expect(editor.doc.levelPresets.map((p) => p.name)).toEqual(['Lift puzzle', 'Step', 'Lift puzzle (2)', 'Step (2)']);
    expect(new Set(editor.doc.levelPresets.map((p) => p.id)).size).toBe(4);
    expect(addLibrary(editor.doc, { presets: [], levelPresets: [] })).toBeNull();
    const [one] = doc.levelPresets;
    expect(countText({ presets: doc.presets.slice(0, 1), levelPresets: [] })).toBe('1 preset');
    expect(countText({ presets: doc.presets.slice(0, 1), levelPresets: [one!, one!] })).toBe('1 room preset and 2 level presets');
    expect(countText({ presets: [], levelPresets: [one!] })).toBe('1 level preset');
  });

  it('a library from before still opens, and so does a version 15 world, unknown fields and all', () => {
    const old = JSON.stringify({ format: 'omnia-presets', schemaVersion: 14, presets: [{ id: 'x', name: 'Bare' }] });
    expect(parseLibrary(old)).toMatchObject({ presets: [{ name: 'Bare' }], levelPresets: [] });
    expect(JSON.parse(serializeProject(parseProject(file('v15-level-presets'))))).toEqual(upgraded(file('v15-level-presets')));
    const odd = { ...JSON.parse(file('v15-level-presets')), levelPresets: [null, { name: 'No pieces' }] };
    expect(parseProject(JSON.stringify(odd)).levelPresets).toMatchObject([{ name: 'No pieces', elements: [], requirements: [] }]);
  });
});

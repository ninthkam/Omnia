import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { addElements, eraseTerrain, moveElements, outsideIds, replaceElement, updateZones } from '../../src/commands/levels';
import { detachParts, mergeRooms } from '../../src/commands/parts';
import { addRooms } from '../../src/commands/rooms';
import { setCameraSize, setTilesPerCell } from '../../src/commands/settings';
import { runAction } from '../../src/editor/actions';
import { Editor } from '../../src/editor/editor';
import { placeTerrain } from '../../src/editor/levelActions';
import { DEFAULT_KEYMAP, LEVEL_ONLY_ACTIONS, matchAction } from '../../src/input/keymap';
import { cameraSize } from '../../src/model/levels';
import { handleBox, resized } from '../../src/model/points';
import { createProject } from '../../src/model/project';
import { createRoom } from '../../src/model/rooms';
import { elementBounds, isKnown } from '../../src/model/terrain';
import type { LevelElement, Rect, Room, ZoneElement, ZoneKind } from '../../src/model/types';
import { isTooSmall, screenIn, zoneKind, zoneTag, zoneTitle } from '../../src/model/zones';
import { parseProject, serializeProject } from '../../src/storage/serialize';
import { upgraded } from './upgraded';

const C = 32;
const T = 8;
const cells = (x: number, y: number, w: number, h: number): Rect => ({ x: x * C, y: y * C, width: w * C, height: h * C });
const zone = (id: string, kind: ZoneKind, x: number, y: number, w: number, h: number, name = '') => ({ id, type: 'zone', kind, name, x: x * T, y: y * T, width: w * T, height: h * T }) as ZoneElement;

/** A hall of 24 × 16 tiles (6 × 4 cells at 2,2), with a side room of 16 × 16 on its right. */
function setup(...elements: LevelElement[]) {
  const editor = new Editor(createProject());
  const sheetId = editor.activeSheetId;
  const hall = createRoom(cells(2, 2, 6, 4), editor.activeLayerId, 'Hall');
  const side = createRoom(cells(8, 2, 4, 4), editor.activeLayerId, 'Side');
  editor.dispatch(addRooms(sheetId, [hall, side]));
  if (elements.length) editor.dispatch(addElements(editor.doc, sheetId, hall.id, elements, 'Draw'));
  const room = (id = hall.id): Room => editor.doc.sheets[0]!.rooms.find((r) => r.id === id)!;
  const drawn = (id = hall.id): any[] => [...(room(id)?.level?.elements ?? [])];
  return { editor, sheetId, hall, side, room, drawn };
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

describe('camera size', () => {
  it('is 32 by 18 tiles to begin with, and one undoable setting for the world', () => {
    const { editor } = setup();
    expect(cameraSize(editor.doc.settings)).toEqual({ width: 32 * T, height: 18 * T });
    roundTrip(editor, () => editor.dispatch(setCameraSize(editor.doc, { cameraWidth: 40 })));
    expect(editor.doc.settings.scale).toMatchObject({ cameraWidth: 40, cameraHeight: 18 });
    editor.dispatch(setCameraSize(editor.doc, { cameraHeight: 1 }));
    expect(editor.doc.settings.scale.cameraHeight).toBe(4);
    // The same number of tiles, which are now smaller.
    editor.dispatch(setTilesPerCell(editor.doc, 8));
    expect(cameraSize(editor.doc.settings).width).toBe(40 * 4);
  });

  it('a view sits in the middle of a zone, and only a follow zone can be too small', () => {
    const screen = { width: 32 * T, height: 18 * T };
    expect(screenIn(zone('a', 'fixed', 0, 0, 40, 20), screen)).toEqual({ x: 4 * T, y: T, ...screen });
    expect(isTooSmall(zone('a', 'follow', 0, 0, 32, 18), screen)).toBe(false);
    expect(isTooSmall(zone('a', 'follow', 0, 0, 40, 17), screen)).toBe(true);
    expect(isTooSmall(zone('a', 'fixed', 0, 0, 4, 4), screen)).toBe(false);
  });
});

describe('camera zones in rooms', () => {
  it('are known, move and resize as boxes, and take a kind and a name', () => {
    const { editor, sheetId, hall, drawn } = setup(zone('z', 'follow', 2, 2, 10, 8));
    expect(isKnown(drawn()[0])).toBe(true);
    expect(handleBox(drawn()[0])).toEqual({ x: 2 * T, y: 2 * T, width: 10 * T, height: 8 * T });
    roundTrip(editor, () => editor.dispatch(moveElements(editor.doc, sheetId, hall.id, new Set(['z']), T, 0)));
    roundTrip(editor, () => editor.dispatch(replaceElement(editor.doc, sheetId, hall.id, resized(drawn()[0], { x: 0, y: 0, width: 5 * T, height: 6 * T }), 'Resize')));
    expect(elementBounds(drawn()[0])).toEqual({ x: 0, y: 0, width: 5 * T, height: 6 * T });
    roundTrip(editor, () => editor.dispatch(updateZones(editor.doc, sheetId, hall.id, new Set(['z']), { kind: 'fixed' }, 'Change')));
    roundTrip(editor, () => editor.dispatch(updateZones(editor.doc, sheetId, hall.id, new Set(['z']), { name: 'Boss' }, 'Name')));
    expect(zoneTitle(drawn()[0])).toBe('Fixed · Boss');
    expect(updateZones(editor.doc, sheetId, hall.id, new Set(['z']), { name: 'Boss' }, 'Name')).toBeNull();
  });

  it('are outside only when all of them is, and the eraser leaves them alone', () => {
    const { editor, sheetId, hall, room } = setup(zone('large', 'follow', -4, -4, 60, 60), zone('gone', 'fixed', 30, 0, 8, 8), zone('beside', 'fixed', 24, 0, 8, 8), zone('part', 'fixed', 23, 0, 8, 8));
    expect(outsideIds(room())).toEqual(['gone', 'beside']);
    expect(editor.dispatch(eraseTerrain(editor.doc, sheetId, hall.id, [{ x: -99, y: -99, width: 900, height: 900 }]))).toBe(false);
  });

  it('merging and detaching keep each one whole, in the room its middle is in', () => {
    const { editor, sheetId, hall, side, drawn, room } = setup(zone('left', 'follow', 0, 0, 30, 16), zone('right', 'fixed', 20, 0, 20, 16));
    const merged = mergeRooms(editor.doc, sheetId, new Set([hall.id, side.id]))!;
    roundTrip(editor, () => editor.dispatch(merged.command));
    const split = detachParts(editor.doc, sheetId, merged.survivorId, new Set([room(merged.survivorId).parts[1]!.id]))!;
    roundTrip(editor, () => editor.dispatch(split.command));
    expect([drawn(merged.survivorId).map((e) => e.id), drawn(split.newRoomId).map((e) => [e.id, e.width])]).toEqual([['left'], [['right', 20 * T]]]);
  });

  it('a copy of one larger than the room lands beside it, and does not drag what is copied with it', () => {
    const { editor, hall, drawn } = setup(zone('z', 'follow', -2, -2, 40, 30), { id: 'p', type: 'platform', x: 4 * T, y: 4 * T, width: 3 * T } as LevelElement);
    editor.openLevel(hall.id);
    roundTrip(editor, () => placeTerrain(editor, drawn(), 1, 'Duplicate'));
    expect(drawn()[2]).toMatchObject({ type: 'zone', x: -T, y: -T, width: 40 * T });
    expect(drawn()[3]).toMatchObject({ x: 5 * T, y: 5 * T });
    expect(drawn()[2].id).not.toBe('z');
  });
});

describe('picking', () => {
  it('is by the edge or the tag, never the inside, and not at all while hidden', () => {
    const ground = { id: 'g', type: 'block', rects: [{ x: 0, y: 12 * T, width: 24 * T, height: 4 * T }] } as LevelElement;
    const { editor, hall } = setup(ground, zone('room', 'follow', 0, 0, 24, 16, 'All'), zone('small', 'fixed', 10, 4, 6, 6));
    editor.openLevel(hall.id);
    const pick = (x: number, y: number, px = 0.5) => editor.levelIndex.elementAt({ x: x * T, y: y * T }, 3, px)?.id;
    expect([pick(0, 8), pick(5, 8), pick(12, 8), pick(10, 8), pick(1, 0.8), pick(5, 14)]).toEqual(['room', undefined, undefined, 'small', 'room', 'g']);
    // Without the size of a pixel there are no tags.
    expect(pick(1, 0.8, 0)).toBeUndefined();
    expect(editor.levelIndex.zoneAt({ x: 1 * T, y: 0.8 * T }, 3, 0.5)?.id).toBe('room');
    expect(editor.levelIndex.elementsTouching({ x: 11 * T, y: 5 * T, width: T, height: T })).toEqual([]);
    expect(editor.levelIndex.elementsTouching({ x: 9 * T, y: 5 * T, width: 3 * T, height: T }).map((e) => e.id)).toEqual(['small']);
    editor.levelIndex.markup = false;
    expect([pick(0, 8), pick(10, 8), pick(5, 14)]).toEqual([undefined, undefined, 'g']);
    expect(editor.levelIndex.pickable).toEqual(['g']);
  });

  it('a tag stays inside its zone, cuts long names, and is left out when there is no room', () => {
    const z = zone('z', 'follow', 0, 0, 10, 10, 'A very long name for a camera zone');
    const tag = zoneTag(z, 0.5)!;
    expect(tag.box.width).toBeLessThanOrEqual(z.width);
    expect(tag.text.endsWith('…')).toBe(true);
    expect(zoneTag({ ...z, name: '' }, 0.5)!.text).toBe('Follow');
    expect(zoneTag(z, 4)).toBeNull();
  });
});

describe('keys and files', () => {
  const file = (name: string) => readFileSync(new URL(`../fixtures/${name}.omnia.json`, import.meta.url), 'utf8');

  it('Z is the Camera tool, and 1 and 2 change selected zones', () => {
    const key = { key: 'z', code: 'KeyZ', metaKey: false, ctrlKey: false, altKey: false, shiftKey: false } as KeyboardEvent;
    expect(matchAction(key, DEFAULT_KEYMAP, true, true)).toBe('tool.camera');
    expect(LEVEL_ONLY_ACTIONS.has('tool.camera')).toBe(true);
    const { editor, hall, drawn } = setup(zone('z', 'follow', 2, 2, 10, 8));
    editor.openLevel(hall.id);
    editor.setElementSelection(['z']);
    roundTrip(editor, () => runAction('ground.type2', editor, null));
    expect(drawn()[0].kind).toBe('fixed');
    runAction('ground.type3', editor, null);
    expect(drawn()[0].kind).toBe('fixed');
  });

  it('a version 12 world gains only a camera size and a place for pictures, and a version 13 one the latter', () => {
    expect(JSON.parse(JSON.stringify(parseProject(file('v12-logic'))))).toEqual(upgraded(file('v12-logic')));
    expect(JSON.parse(JSON.stringify(parseProject(file('v13-zones'))))).toEqual(upgraded(file('v13-zones')));
  });

  it('unknown fields survive edits, and a later kind of zone is treated as fixed', () => {
    const editor = new Editor(parseProject(file('v13-zones')));
    const room = editor.doc.sheets[0]!.rooms[0]!;
    const ids = new Set(['cz-fixed', 'cz-later']);
    editor.dispatch(moveElements(editor.doc, editor.activeSheetId, room.id, ids, 8, 0));
    editor.dispatch(updateZones(editor.doc, editor.activeSheetId, room.id, new Set(['cz-fixed']), { name: 'New' }, 'Name'));
    const get = (id: string): any => editor.doc.sheets[0]!.rooms[0]!.level!.elements.find((e) => e.id === id);
    expect(get('cz-fixed')).toMatchObject({ easing: 'slow', name: 'New', x: 200 });
    expect([get('cz-later').kind, zoneKind(get('cz-later'))]).toEqual(['rails', 'fixed']);
  });

  it('one that is not well formed is kept but left alone', () => {
    const { editor, hall, drawn } = setup({ id: 'x', type: 'zone', kind: 'follow', x: 1 } as unknown as LevelElement);
    expect(isKnown(drawn()[0])).toBe(false);
    editor.openLevel(hall.id);
    expect(editor.levelIndex.pickable).toEqual([]);
    expect(parseProject(serializeProject(editor.doc))).toEqual(editor.doc);
  });
});

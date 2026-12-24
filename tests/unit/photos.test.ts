import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { addElements, eraseTerrain, moveElements, outsideIds, removeElements } from '../../src/commands/levels';
import { detachParts, mergeRooms } from '../../src/commands/parts';
import { turnPhoto, updateTrace } from '../../src/commands/photos';
import { addRooms } from '../../src/commands/rooms';
import { parseClip, parsePictures, parseTerrain, serializeClip, serializeTerrain } from '../../src/editor/clipboard';
import { Editor } from '../../src/editor/editor';
import { placeTerrain } from '../../src/editor/levelActions';
import { placeCopies } from '../../src/editor/paste';
import { addPhoto } from '../../src/editor/photos';
import { presetFromSelection } from '../../src/editor/presets';
import { resizeInProportion } from '../../src/geometry/handles';
import { runAction } from '../../src/editor/actions';
import { DEFAULT_KEYMAP, LEVEL_ONLY_ACTIONS, matchAction } from '../../src/input/keymap';
import { photoBox, turnTrace, withoutUnusedPictures } from '../../src/model/photos';
import { createProject } from '../../src/model/project';
import { createRoom } from '../../src/model/rooms';
import type { LevelElement, Picture, Room, TraceElement } from '../../src/model/types';
import { Autosaver } from '../../src/storage/autosave';
import { parseProject, serializeProject } from '../../src/storage/serialize';
import { MemoryStore } from '../../src/storage/store';
import { upgraded } from './upgraded';

const C = 32;
const T = 8;
const picture = (id: string, width = 400, height = 300): Picture => ({ id, name: id, width, height, data: `data:image/png;base64,${id}` });
const block = { id: 'b', type: 'block', rects: [{ x: 0, y: 0, width: T, height: T }] } as LevelElement;

/** A hall of 24 × 16 tiles at (2, 2), with a side room of 16 × 16 on its right, the hall's level open. */
function setup() {
  const editor = new Editor(createProject());
  const hall = createRoom({ x: 2 * C, y: 2 * C, width: 6 * C, height: 4 * C }, editor.activeLayerId, 'Hall');
  const side = createRoom({ x: 8 * C, y: 2 * C, width: 4 * C, height: 4 * C }, editor.activeLayerId, 'Side');
  editor.dispatch(addRooms(editor.activeSheetId, [hall, side]));
  editor.openLevel(hall.id);
  const room = (id = hall.id): Room => editor.doc.sheets[0]!.rooms.find((r) => r.id === id)!;
  const photos = (id = hall.id) => (room(id)?.level?.elements ?? []).filter((e) => e.type === 'trace') as TraceElement[];
  return { editor, sheetId: editor.activeSheetId, hall, side, room, photos };
}

/** Back to the map: Esc lets go of what is selected, then leaves. */
function leave(editor: Editor) {
  for (let i = 0; i < 3 && editor.levelRoomId !== null; i++) runAction('cancel', editor, null);
  expect(editor.levelRoomId).toBeNull();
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

describe('adding and lining up', () => {
  it('a photo fits the room, is selected, and comes and goes with its picture as one undo step', () => {
    const { editor, photos } = setup();
    roundTrip(editor, () => addPhoto(editor, picture('one')));
    const [e] = photos();
    // 400 × 300 in a room of 192 × 128.
    expect(e).toMatchObject({ y: 0, height: 128, turns: 0, opacity: 0.5, front: false });
    expect(e!.width).toBeCloseTo(170.67, 1);
    expect(e!.x).toBeCloseTo((192 - e!.width) / 2);
    expect(editor.doc.pictures.map((p) => p.id)).toEqual(['one']);
    editor.undo();
    expect(editor.doc.pictures).toEqual([]);
    expect(parseProject(serializeProject(editor.doc))).toEqual(editor.doc);
  });

  it('lands round where it is dropped, and the same picture is stored once', () => {
    const { editor, photos } = setup();
    addPhoto(editor, picture('one'), { x: 4 * C, y: 3 * C });
    addPhoto(editor, { ...picture('two'), data: picture('one').data });
    expect(editor.doc.pictures).toHaveLength(1);
    const [a, b] = photos();
    expect([a!.x + a!.width / 2, a!.y + a!.height / 2].map(Math.round)).toEqual([2 * C, C]);
    expect(b!.pictureId).toBe('one');
  });

  it('turns about its middle, and four turns bring it back', () => {
    const { editor, sheetId, hall, photos } = setup();
    addPhoto(editor, picture('one'));
    const e = photos()[0]!;
    const once = turnTrace(e);
    expect([once.width, once.height, once.turns]).toEqual([e.height, e.width, 1]);
    expect(once.x + once.width / 2).toBeCloseTo(e.x + e.width / 2);
    const back = turnTrace(turnTrace(turnTrace(once)));
    expect(back.turns).toBe(0);
    expect(back.x).toBeCloseTo(e.x);
    roundTrip(editor, () => editor.dispatch(turnPhoto(editor.doc, sheetId, hall.id, e.id)));
    roundTrip(editor, () => editor.dispatch(updateTrace(editor.doc, sheetId, hall.id, e.id, { opacity: 0.2 }, 'Opacity')));
    roundTrip(editor, () => editor.dispatch(updateTrace(editor.doc, sheetId, hall.id, e.id, { front: true }, 'Front')));
    expect(updateTrace(editor.doc, sheetId, hall.id, e.id, { front: true }, 'Front')).toBeNull();
  });

  it('keeps its shape while a corner is dragged', () => {
    const r = { x: 10, y: 10, width: 40, height: 20 };
    expect(resizeInProportion(r, 'se', { x: 90, y: 12 }, 8)).toEqual({ x: 10, y: 10, width: 80, height: 40 });
    expect(resizeInProportion(r, 'nw', { x: 30, y: 25 }, 8)).toEqual({ x: 30, y: 20, width: 20, height: 10 });
    expect(resizeInProportion(r, 'ne', { x: -50, y: 90 }, 8)).toEqual({ x: 10, y: 22, width: 16, height: 8 });
    expect(photoBox({ width: 100, height: 400 }, { x: 0, y: 0, width: 192, height: 128 })).toEqual({ x: 80, y: 0, width: 32, height: 128 });
  });

  it('arrows move it a quarter of a tile, but a tile when something else is selected too', () => {
    const { editor, sheetId, hall, photos } = setup();
    addPhoto(editor, picture('one'));
    editor.dispatch(addElements(editor.doc, sheetId, hall.id, [block], 'Draw'));
    const { id, x } = photos()[0]!;
    runAction('nudge.right', editor, null);
    expect(photos()[0]!.x).toBeCloseTo(x + T / 4);
    editor.setElementSelection([id, 'b']);
    runAction('nudge.right', editor, null);
    expect(photos()[0]!.x).toBeCloseTo(x + T / 4 + T);
  });
});

describe('staying out of the way', () => {
  it('photos are never picked, boxed, erased or flagged as outside', () => {
    const { editor, sheetId, hall, room, photos } = setup();
    addPhoto(editor, picture('one'));
    editor.dispatch(moveElements(editor.doc, sheetId, hall.id, new Set([photos()[0]!.id]), 900, 0));
    expect(outsideIds(room())).toEqual([]);
    editor.dispatch(moveElements(editor.doc, sheetId, hall.id, new Set([photos()[0]!.id]), -900, 0));
    expect(editor.levelIndex.elementAt({ x: 90, y: 60 }, 3, 1)).toBeNull();
    expect(editor.levelIndex.elementsTouching({ x: 0, y: 0, width: 190, height: 120 })).toEqual([]);
    expect(editor.levelIndex.pickable).toEqual([]);
    expect(editor.dispatch(eraseTerrain(editor.doc, sheetId, hall.id, [{ x: 0, y: 0, width: 200, height: 200 }]))).toBe(false);
  });

  it('U shows or hides them, in levels only', () => {
    const key = { key: 'u', code: 'KeyU', metaKey: false, ctrlKey: false, altKey: false, shiftKey: false } as KeyboardEvent;
    expect(matchAction(key, DEFAULT_KEYMAP, true, true)).toBe('view.photos');
    expect(LEVEL_ONLY_ACTIONS.has('view.photos')).toBe(true);
  });
});

describe('copies, rooms and presets', () => {
  it('a copied room shares the picture, and merging and detaching keep each photo whole', () => {
    const { editor, sheetId, hall, side, room, photos } = setup();
    addPhoto(editor, picture('one'));
    leave(editor);
    editor.setSelection([hall.id]);
    runAction('edit.duplicate', editor, null);
    expect(editor.doc.pictures).toHaveLength(1);
    expect(editor.doc.sheets[0]!.rooms.filter((r) => r.level).length).toBe(2);
    const merged = mergeRooms(editor.doc, sheetId, new Set([hall.id, side.id]))!;
    roundTrip(editor, () => editor.dispatch(merged.command));
    const split = detachParts(editor.doc, sheetId, merged.survivorId, new Set([room(merged.survivorId).parts[1]!.id]))!;
    roundTrip(editor, () => editor.dispatch(split.command));
    expect([photos(merged.survivorId).length, photos(split.newRoomId).length]).toEqual([1, 0]);
  });

  it('pasting in another world brings the picture along, for rooms and inside levels', () => {
    const a = setup();
    addPhoto(a.editor, picture('one'));
    addPhoto(a.editor, picture('two'));
    const text = serializeTerrain([a.photos()[0]!], a.editor.doc.pictures);
    expect(parsePictures(text).map((p) => p.id)).toEqual(['one']);
    const b = setup();
    roundTrip(b.editor, () => placeTerrain(b.editor, parseTerrain(text)!, 1, 'Paste', parsePictures(text)));
    expect(b.editor.doc.pictures.map((p) => p.id)).toEqual(['one']);
    const rooms = serializeClip([a.room()], [], [], { icons: [], notes: [] }, a.editor.doc.pictures);
    const c = setup();
    leave(c.editor);
    roundTrip(c.editor, () => placeCopies(c.editor, parseClip(rooms)!, 1, null, 'Paste'));
    expect(c.editor.doc.pictures.map((p) => p.id)).toEqual(['one', 'two']);
    // Text without photos carries nothing extra.
    expect(serializeTerrain([block], a.editor.doc.pictures)).not.toContain('pictures');
  });

  it('presets leave photos out', () => {
    const { editor, sheetId, hall } = setup();
    addPhoto(editor, picture('one'));
    leave(editor);
    editor.setSelection([hall.id]);
    expect(presetFromSelection(editor)!.rooms[0]!.level).toBeNull();
    editor.dispatch(addElements(editor.doc, sheetId, hall.id, [block], 'Draw'));
    expect(presetFromSelection(editor)!.rooms[0]!.level!.elements).toEqual([block]);
  });
});

describe('files', () => {
  const file = (name: string) => readFileSync(new URL(`../fixtures/${name}.omnia.json`, import.meta.url), 'utf8');

  it('a picture no level shows is left out of files and autosaves, and undo still brings its photo back', async () => {
    const { editor, sheetId, hall, photos } = setup();
    addPhoto(editor, picture('one'));
    addPhoto(editor, picture('two'));
    expect(withoutUnusedPictures(editor.doc)).toBe(editor.doc);
    const store = new MemoryStore();
    const saver = new Autosaver(editor, store, () => ({ dirty: true, fileName: null, handle: null }));
    editor.dispatch(removeElements(editor.doc, sheetId, hall.id, new Set([photos()[0]!.id])));
    expect(parseProject(serializeProject(editor.doc)).pictures.map((p) => p.id)).toEqual(['two']);
    await saver.flush();
    expect(JSON.parse(store.current!.json).pictures.map((p: Picture) => p.id)).toEqual(['two']);
    editor.undo();
    expect(photos()).toHaveLength(2);
    expect(parseProject(serializeProject(editor.doc))).toEqual(editor.doc);
  });

  it('a version 13 world gains only places for pictures and level presets, and a version 14 one the latter', () => {
    expect(JSON.parse(JSON.stringify(parseProject(file('v13-zones'))))).toEqual(upgraded(file('v13-zones')));
    expect(JSON.parse(serializeProject(parseProject(file('v14-photos'))))).toEqual(upgraded(file('v14-photos')));
  });

  it('unknown fields survive edits, and a picture that is not well formed is dropped', () => {
    const editor = new Editor(parseProject(file('v14-photos')));
    const room = editor.doc.sheets[0]!.rooms[0]!;
    editor.dispatch(turnPhoto(editor.doc, editor.activeSheetId, room.id, 'ph-1'));
    const e = editor.doc.sheets[0]!.rooms[0]!.level!.elements.find((x) => x.id === 'ph-1');
    expect(e).toMatchObject({ turns: 1, blend: 'multiply' });
    const raw = JSON.parse(file('v14-photos'));
    expect(parseProject(JSON.stringify({ ...raw, pictures: [null, { id: 'x' }, raw.pictures[0]] })).pictures).toHaveLength(1);
  });
});

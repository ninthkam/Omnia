import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { addDoors, createDoor } from '../../src/commands/doors';
import { detachParts, mergeRooms, moveParts, setPartRect } from '../../src/commands/parts';
import { addRooms, moveRooms, removeRooms, replaceRooms, setRoomProps } from '../../src/commands/rooms';
import { setGrid, setOverlapPolicy, setTheme, setTilesPerCell } from '../../src/commands/settings';
import { duplicateSheet } from '../../src/commands/sheets';
import { copySource, openSelectedLevel, runAction } from '../../src/editor/actions';
import { parseClip, serializeClip } from '../../src/editor/clipboard';
import { Editor } from '../../src/editor/editor';
import { placeCopies } from '../../src/editor/paste';
import { placePreset, presetFromSelection, presetNaming } from '../../src/editor/presets';
import { openingsOf, wallsWithGaps } from '../../src/geometry/openings';
import { roomOutline } from '../../src/geometry/roomOutline';
import { DEFAULT_KEYMAP, LEVEL_ACTIONS, type ActionId } from '../../src/input/keymap';
import { levelOrigin, tileSize } from '../../src/model/levels';
import { createProject } from '../../src/model/project';
import { createRoom, roomBounds } from '../../src/model/rooms';
import type { Level, Rect, Room } from '../../src/model/types';
import { openingText } from '../../src/render/level';
import { MIGRATIONS } from '../../src/storage/migrate';
import { parseLibrary, serializeLibrary } from '../../src/storage/presetLibrary';
import { parseProject, serializeProject } from '../../src/storage/serialize';

const C = 32;
const rect = (x: number, y: number, w: number, h: number): Rect => ({ x: x * C, y: y * C, width: w * C, height: h * C });
const fixture = (name: string) => readFileSync(join(__dirname, '..', 'fixtures', name), 'utf8');
const level = (x: number, y: number): Level => ({ x: x * C, y: y * C, elements: [{ id: 'e1', type: 'futureShape', x: 10, y: 20 } as Level['elements'][number]] });

/** A hall (6 × 4 at 2,2) holding a level, with an empty room on its right. */
function setup() {
  const editor = new Editor(createProject());
  const sheetId = editor.activeSheetId;
  const hall: Room = { ...createRoom(rect(2, 2, 6, 4), editor.activeLayerId, 'Hall'), level: level(2, 2) };
  const side = createRoom(rect(8, 2, 4, 4), editor.activeLayerId, 'Side');
  editor.dispatch(addRooms(sheetId, [hall, side]));
  const room = (id = hall.id) => editor.doc.sheets[0]!.rooms.find((r) => r.id === id)!;
  return { editor, sheetId, hall, side, room };
}

describe('schema 6', () => {
  it('the 5 to 6 migration adds levels (sheets and presets) and tiles per cell, keeping unknown fields', () => {
    const out = MIGRATIONS[5]!({
      schemaVersion: 5,
      settings: { scale: { gamePixelsPerCell: 16, futureScale: 1 }, futureSetting: 2 },
      sheets: [{ rooms: [{ id: 'r', futureRoom: 3 }] }],
      presets: [{ id: 'p', rooms: [{ id: 'q' }] }],
    }) as any;
    expect(out.settings).toEqual({ scale: { gamePixelsPerCell: 16, tilesPerCell: 4, futureScale: 1 }, futureSetting: 2 });
    expect(out.sheets[0].rooms[0]).toMatchObject({ id: 'r', futureRoom: 3, level: null });
    expect(out.presets[0].rooms[0].level).toBeNull();
  });

  it('a v5 file opens with no levels and 4 tiles per cell, and saves and reopens unchanged', () => {
    const doc = parseProject(fixture('v5-presets.omnia.json'));
    expect(doc.settings.scale).toEqual({ gamePixelsPerCell: 16, tilesPerCell: 4, playerHeight: 2, cameraWidth: 32, cameraHeight: 18 });
    expect(doc.sheets[0]!.rooms.every((r) => r.level === null)).toBe(true);
    expect(parseProject(serializeProject(doc))).toEqual(doc);
  });

  it('the v6 sample keeps its level, with elements of unknown types, through edits, saving and reopening', () => {
    const before = parseProject(fixture('v6-levels.omnia.json'));
    const original = before.sheets[0]!.rooms[0]!.level!;
    expect(original).toMatchObject({ futureLevelField: 'kept', elements: [{ type: 'futureShape', futurePoints: [0, 1, 2] }, { type: 'futureShape' }] });
    const editor = new Editor(before);
    editor.dispatch(moveRooms(editor.doc, editor.activeSheetId, ['room-1'], C, 0));
    const again = parseProject(serializeProject(editor.doc));
    expect(again).toEqual(editor.doc);
    expect(again.sheets[0]!.rooms[0]!.level).toEqual({ ...original, x: C });
    expect(parseLibrary(serializeLibrary(before))).toEqual({ presets: before.presets, levelPresets: [] });
  });
});

describe('level contents follow the room', () => {
  it('move with it, by moving the room or its parts, and undo puts them back', () => {
    const { editor, sheetId, hall, room } = setup();
    editor.dispatch(moveRooms(editor.doc, sheetId, [hall.id], 3 * C, C));
    expect(room().level).toMatchObject({ x: 5 * C, y: 3 * C });
    expect(room().level!.elements).toEqual(hall.level!.elements);
    editor.undo();
    expect(room()).toEqual(hall);
    editor.dispatch(moveParts(editor.doc, sheetId, hall.id, [hall.parts[0]!.id], -C, 0));
    expect(room().level).toMatchObject({ x: C, y: 2 * C });
    editor.undo();
    expect(room()).toEqual(hall);
    editor.redo();
    expect(room().level!.x).toBe(C);
  });

  it('stay where they are when the room is resized, even if that leaves them outside', () => {
    const { editor, sheetId, hall, room } = setup();
    editor.dispatch(setPartRect(editor.doc, sheetId, hall.id, hall.parts[0]!.id, rect(4, 3, 1, 1)));
    expect(room().level).toEqual(hall.level);
  });

  it('are untouched by other changes to the room', () => {
    const { editor, sheetId, hall, room } = setup();
    editor.dispatch(setRoomProps(editor.doc, sheetId, [hall.id], { name: 'Great Hall' }, 'Rename'));
    expect(room().level).toBe(hall.level);
  });

  it('stay with the room they were drawn in on a detach, and survive a merge', () => {
    const { editor, sheetId, hall, side, room } = setup();
    const merged = mergeRooms(editor.doc, sheetId, [hall.id, side.id])!;
    editor.dispatch(merged.command);
    expect(room(merged.survivorId).level).toEqual(hall.level);
    const out = detachParts(editor.doc, sheetId, merged.survivorId, [side.parts[0]!.id])!;
    editor.dispatch(out.command);
    expect(room(merged.survivorId).level).toEqual(hall.level);
    expect(room(out.newRoomId).level).toBeNull();
  });
});

describe('copying and deleting rooms with levels', () => {
  const changeCopy = (editor: Editor, sheetIndex: number, id: string) => {
    const sheet = editor.doc.sheets[sheetIndex]!;
    const r = sheet.rooms.find((x) => x.id === id)!;
    editor.dispatch(replaceRooms(editor.doc, sheet.id, [{ ...r, level: { ...r.level!, elements: [] } }], 'Test'));
  };

  it('copy and paste, and duplicate, make independent levels in the same place in the room', () => {
    const { editor, hall, room } = setup();
    editor.setSelection([hall.id]);
    const src = copySource(editor);
    const clip = parseClip(serializeClip(src.rooms, src.groups, src.doors, src))!;
    placeCopies(editor, clip, 10, null, 'Paste');
    const id = [...editor.selection][0]!;
    const copy = room(id);
    expect(copy.level).toMatchObject({ x: 12 * C, y: 12 * C, elements: [{ type: 'futureShape', x: 10, y: 20 }] });
    expect(copy.level!.elements[0]!.id).not.toBe('e1');
    changeCopy(editor, 0, id);
    expect(room().level).toEqual(hall.level);
  });

  it('text copied from an older Omnia pastes with no level', () => {
    const { hall } = setup();
    const { level: _, ...old } = hall;
    const clip = parseClip(JSON.stringify({ format: 'omnia-clipboard', schemaVersion: 5, rooms: [old] }))!;
    expect(clip.rooms[0]!.level).toBeNull();
  });

  it('presets carry the level', () => {
    const { editor, sheetId, hall } = setup();
    editor.setSelection([hall.id]);
    const preset = presetFromSelection(editor)!;
    expect(preset.rooms[0]!.level).toMatchObject({ x: 0, y: 0 });
    const placed = placePreset(editor.doc, sheetId, preset, 20 * C, 0, editor.activeLayerId)!;
    editor.dispatch(placed.command);
    const copy = editor.doc.sheets[0]!.rooms.find((r) => r.id === placed.roomIds[0])!;
    expect(copy.level).toMatchObject({ x: 20 * C, y: 0 });
    expect(copy.level!.elements[0]!.id).not.toBe('e1');
  });

  it('duplicating a sheet copies its levels', () => {
    const { editor, sheetId, hall, room } = setup();
    editor.dispatch(duplicateSheet(editor.doc, sheetId)!.command);
    const copy = editor.doc.sheets[1]!.rooms.find((r) => r.name === 'Hall')!;
    expect(copy.level).toMatchObject({ x: 2 * C, y: 2 * C });
    expect(copy.level!.elements[0]!.id).not.toBe('e1');
    changeCopy(editor, 1, copy.id);
    expect(room().level).toEqual(hall.level);
  });

  it('deleting a room deletes its level, and undo brings both back', () => {
    const { editor, sheetId, hall, room } = setup();
    editor.dispatch(removeRooms(editor.doc, sheetId, [hall.id]));
    expect(room()).toBeUndefined();
    editor.undo();
    expect(room()).toEqual(hall);
  });
});

describe('tiles per cell', () => {
  it('is a whole number from 1 to 16, undoable, and moves nothing', () => {
    const { editor } = setup();
    const sheets = editor.doc.sheets;
    expect(tileSize(editor.doc.settings)).toBe(8);
    editor.dispatch(setTilesPerCell(editor.doc, 2));
    expect(tileSize(editor.doc.settings)).toBe(16);
    expect(editor.doc.sheets).toBe(sheets);
    editor.dispatch(setTilesPerCell(editor.doc, 99.4));
    expect(editor.doc.settings.scale.tilesPerCell).toBe(16);
    editor.dispatch(setTilesPerCell(editor.doc, 0));
    expect(editor.doc.settings.scale.tilesPerCell).toBe(1);
    editor.undo();
    editor.undo();
    editor.undo();
    expect(editor.doc.settings.scale.tilesPerCell).toBe(4);
  });

  it('the grid starts at the level, or at the room when nothing is drawn', () => {
    const { hall, side } = setup();
    expect(levelOrigin(hall)).toEqual({ x: 2 * C, y: 2 * C });
    expect(levelOrigin(side)).toEqual({ x: 8 * C, y: 2 * C });
    expect(levelOrigin({ ...hall, level: level(1, 1) })).toEqual({ x: C, y: C });
  });
});

describe('opening and leaving a level', () => {
  it('is never an edit, and goes back to where it was opened with the room selected', () => {
    const { editor, hall } = setup();
    const depth = editor.undoDepth;
    const doc = editor.doc;
    editor.enterParts(hall.id);
    editor.openLevel(hall.id);
    expect(editor.levelRoomId).toBe(hall.id);
    expect(editor.exitContext()).toBe(true);
    expect(editor.context).toMatchObject({ kind: 'parts', roomId: hall.id });
    expect([...editor.selection]).toEqual([hall.id]);
    expect(editor.undoDepth).toBe(depth);
    expect(editor.doc).toBe(doc);
  });

  it('needs exactly one room selected', () => {
    const { editor, hall, side } = setup();
    editor.setSelection([hall.id, side.id]);
    openSelectedLevel(editor);
    expect(editor.levelRoomId).toBeNull();
    expect(editor.notice).toMatch(/one room/);
    editor.setSelection([hall.id]);
    openSelectedLevel(editor);
    expect(editor.levelRoomId).toBe(hall.id);
  });

  it('Enter straight after saving a preset accepts its name instead of opening the level', () => {
    const { editor, hall } = setup();
    editor.setSelection([hall.id]);
    runAction('preset.save', editor, null);
    expect(presetNaming.get()).toBe(editor.doc.presets[0]!.id);
    runAction('level.open', editor, null);
    expect(presetNaming.get()).toBeNull();
    expect(editor.levelRoomId).toBeNull();
    runAction('level.open', editor, null);
    expect(editor.levelRoomId).toBe(hall.id);
  });

  it('undoing a map edit goes back to the map; undoing what a level shows does not', () => {
    const { editor, sheetId, hall, room } = setup();
    editor.dispatch(moveRooms(editor.doc, sheetId, [hall.id], 0, C));
    editor.openLevel(hall.id);
    editor.dispatch(setTilesPerCell(editor.doc, 8));
    editor.dispatch(setGrid(editor.doc, { visible: false }));
    editor.dispatch(setTheme(editor.doc, 'outline'));
    editor.dispatch(replaceRooms(editor.doc, sheetId, [{ ...room(), level: null }], 'Clear level'));
    for (let i = 0; i < 4; i++) editor.undo();
    expect(editor.levelRoomId).toBe(hall.id);
    expect(room().level).not.toBeNull();
    editor.undo(); // the move
    expect(editor.levelRoomId).toBeNull();
    expect(editor.notice).toMatch(/undid “Move”/);
    expect([...editor.selection]).toEqual([hall.id]);
    editor.openLevel(hall.id);
    editor.redo();
    expect(editor.levelRoomId).toBeNull();
    editor.dispatch(setOverlapPolicy(editor.doc, 'block'));
    editor.openLevel(hall.id);
    editor.undo(); // a setting levels do not show
    expect(editor.levelRoomId).toBeNull();
  });

  it('closes when its room goes, by undo or on another sheet', () => {
    const { editor, hall } = setup();
    editor.openLevel(hall.id);
    editor.undo(); // drawing the rooms
    expect(editor.context.kind).toBe('map');
    expect(editor.selection.size).toBe(0);
  });

  it('actions that act on the map do nothing in a level', () => {
    const { editor, hall } = setup();
    editor.openLevel(hall.id);
    const doc = editor.doc;
    const blocked = DEFAULT_KEYMAP.map((b) => b.action).filter((a: ActionId) => !LEVEL_ACTIONS.has(a));
    expect(blocked).toEqual(expect.arrayContaining(['edit.merge', 'edit.group', 'door.type1', 'tool.room', 'file.export', 'view.minimap']));
    for (const a of blocked) runAction(a, editor, null);
    expect(editor.doc).toBe(doc);
    expect(editor.levelRoomId).toBe(hall.id);
    runAction('cancel', editor, null);
    expect(editor.levelRoomId).toBeNull();
  });
});

describe('walls and openings', () => {
  it('a door leaves a gap in both rooms’ walls, seen from each side', () => {
    const { editor, sheetId, hall, side } = setup();
    const door = createDoor({ layerId: editor.activeLayerId, roomId: hall.id, partId: hall.parts[0]!.id, side: 'e', offset: C, width: C, type: 'oneWay' });
    editor.dispatch(addDoors(editor.doc, sheetId, [door]));
    const index = editor.index;
    const fromHall = openingsOf(hall.id, index.doorsOfRoom(hall.id));
    const fromSide = openingsOf(side.id, index.doorsOfRoom(side.id));
    expect(fromHall).toMatchObject([{ side: 'e', direction: 'out', toRoomId: side.id }]);
    expect(fromSide).toMatchObject([{ side: 'w', direction: 'in', toRoomId: hall.id }]);
    expect(openingText(fromHall[0]!, 'Side', null)).toEqual(['to Side', 'One-way, out']);
    expect(openingText(fromSide[0]!, 'Hall', null)).toEqual(['from Hall', 'One-way, in']);
    for (const [room, openings, s] of [[hall, fromHall, 'e'], [side, fromSide, 'w']] as const) {
      const walls = wallsWithGaps(roomOutline(room), openings);
      expect(walls).toHaveLength(5);
      expect(walls.filter((w) => w.side === s).map((w) => [w.a.y / C, w.b.y / C, w.cornerA, w.cornerB])).toEqual([
        [2, 3, true, false],
        [4, 6, false, true],
      ]);
    }
  });

  it('a gap can reach the end of a wall, and doors off the wall open nothing', () => {
    const { hall } = setup();
    const b = roomBounds(hall)!;
    const seg = { a: { x: b.x, y: b.y }, b: { x: b.x + b.width, y: b.y }, axis: 'x' as const, line: b.y, from: b.x, to: b.x + b.width, side: 'n' as const };
    expect(wallsWithGaps(roomOutline(hall), [{ seg, side: 'n', onWall: true }]).map((w) => w.side).sort()).toEqual(['e', 's', 'w']);
    expect(wallsWithGaps(roomOutline(hall), [{ seg, side: 'n', onWall: false }])).toHaveLength(4);
  });
});

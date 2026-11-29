import { describe, expect, it } from 'vitest';
import { addDoors, addRequirement, createDoor, createRequirement, deleteRequirement, removeDoors, updateDoors } from '../../src/commands/doors';
import { updateLayer } from '../../src/commands/layers';
import { addPart, detachParts, mergeRooms, setPartRect } from '../../src/commands/parts';
import { addRooms, moveRooms, removeRooms, setRoomProps } from '../../src/commands/rooms';
import { settingsLens } from '../../src/commands/settings';
import { patchCommand } from '../../src/commands/patch';
import { addCopies, doorsOfRooms, makeCopies } from '../../src/editor/copies';
import { Editor } from '../../src/editor/editor';
import { placeOnWall, wallAt } from '../../src/geometry/doors';
import { createProject } from '../../src/model/project';
import { createRoom } from '../../src/model/rooms';
import type { Door, Rect, Room, Side } from '../../src/model/types';

const C = 32;
const rect = (x: number, y: number, w: number, h: number): Rect => ({ x: x * C, y: y * C, width: w * C, height: h * C });

function setup() {
  const editor = new Editor(createProject());
  const sheetId = editor.activeSheetId;
  const doorsLayer = editor.activeSheet.layers.find((l) => l.name === 'Doors')!.id;
  const room = (r: Rect, name: string): Room => {
    const x = createRoom(r, editor.activeLayerId, name);
    editor.dispatch(addRooms(sheetId, [x]));
    return x;
  };
  const door = (owner: Room, side: Side, offsetCells: number, widthCells = 1, extra: Partial<Door> = {}): Door => {
    const d = createDoor({ layerId: doorsLayer, roomId: owner.id, partId: owner.parts[0]!.id, side, offset: offsetCells * C, width: widthCells * C, ...extra });
    editor.dispatch(addDoors(editor.doc, sheetId, [d]));
    return d;
  };
  const get = (id: string) => editor.activeSheet.doors.find((d) => d.id === id);
  const seg = (id: string) => editor.index.door(id)!.seg;
  return { editor, sheetId, room, door, get, seg };
}

describe('doors follow their room', () => {
  it('moving a room carries its doors', () => {
    const { editor, sheetId, room, door, seg } = setup();
    const a = room(rect(0, 0, 6, 4), 'A');
    const d = door(a, 'n', 2);
    editor.dispatch(moveRooms(editor.doc, sheetId, [a.id], 3 * C, 2 * C));
    expect(seg(d.id)).toMatchObject({ axis: 'x', line: 2 * C, from: 5 * C, to: 6 * C });
  });

  it("resizing keeps a door where it is on the map ('stay'), and on the wall when the wall's end reaches it", () => {
    const { editor, sheetId, room, door, get, seg } = setup();
    const a = room(rect(2, 0, 6, 4), 'A');
    const d = door(a, 'n', 3); // x 5..6
    // Left edge out by 2: still at x 5..6.
    editor.dispatch(setPartRect(editor.doc, sheetId, a.id, a.parts[0]!.id, rect(0, 0, 8, 4)));
    expect(seg(d.id)).toMatchObject({ from: 5 * C, to: 6 * C });
    expect(get(d.id)!.offset).toBe(5 * C);
    // Right edge in to x 4: the wall's end pushes the door to 3..4.
    editor.dispatch(setPartRect(editor.doc, sheetId, a.id, a.parts[0]!.id, rect(0, 0, 4, 4)));
    expect(seg(d.id)).toMatchObject({ from: 3 * C, to: 4 * C });
    // Undo puts it back exactly.
    editor.undo();
    expect(seg(d.id)).toMatchObject({ from: 5 * C, to: 6 * C });
  });

  it("'scale' keeps a door at the same fraction of its wall; a wall shorter than the door shrinks it", () => {
    const { editor, sheetId, room, door, get } = setup();
    editor.dispatch(patchCommand('scale', settingsLens, editor.doc, { doorResize: 'scale' }));
    const a = room(rect(0, 0, 8, 4), 'A');
    const d = door(a, 'e', 1); // centre at 1.5 of 4
    editor.dispatch(setPartRect(editor.doc, sheetId, a.id, a.parts[0]!.id, rect(0, 0, 8, 8)));
    expect((get(d.id)!.offset + get(d.id)!.width / 2) / C).toBeCloseTo(3);
    editor.dispatch(setPartRect(editor.doc, sheetId, a.id, a.parts[0]!.id, rect(0, 0, 8, 0.5)));
    expect(get(d.id)).toMatchObject({ offset: 0, width: 0.5 * C });
  });

  it('merging and detaching move a door with its part; deleting a room deletes its doors (undoable)', () => {
    const { editor, sheetId, room, door, get } = setup();
    const a = room(rect(0, 0, 4, 4), 'A');
    const b = room(rect(4, 0, 4, 4), 'B');
    const d = door(b, 's', 1);
    const merged = mergeRooms(editor.doc, sheetId, [a.id, b.id])!;
    editor.dispatch(merged.command);
    expect(get(d.id)!.roomId).toBe(a.id);
    const det = detachParts(editor.doc, sheetId, a.id, [b.parts[0]!.id])!;
    editor.dispatch(det.command);
    expect(get(d.id)!.roomId).toBe(det.newRoomId);
    editor.dispatch(removeRooms(editor.doc, sheetId, [det.newRoomId]));
    expect(get(d.id)).toBeUndefined();
    editor.undo();
    expect(get(d.id)!.roomId).toBe(det.newRoomId);
  });

  it('connections: found when rooms share the wall, lost when they part, never across layers', () => {
    const { editor, sheetId, room, door, get } = setup();
    const a = room(rect(0, 0, 4, 4), 'A');
    const b = room(rect(4, 0, 4, 4), 'B');
    const d = door(a, 'e', 1);
    expect(get(d.id)!.toRoomId).toBe(b.id);
    editor.dispatch(moveRooms(editor.doc, sheetId, [b.id], C, 0));
    expect(get(d.id)!.toRoomId).toBeNull();
    editor.undo();
    expect(get(d.id)!.toRoomId).toBe(b.id);
    // A room arriving beside an exit connects it.
    const e = door(a, 's', 1);
    expect(get(e.id)!.toRoomId).toBeNull();
    const c = room(rect(0, 4, 4, 2), 'C');
    expect(get(e.id)!.toRoomId).toBe(c.id);
    // Rooms on different layers do not connect.
    const sketch = editor.activeSheet.layers.find((l) => l.name === 'Reference')!.id;
    editor.dispatch(setRoomProps(editor.doc, sheetId, [c.id], { layerId: sketch }, 'Layer'));
    expect(get(e.id)!.toRoomId).toBeNull();
  });

  it('a door whose wall becomes covered by another part is kept but flagged', () => {
    const { editor, sheetId, room, door } = setup();
    const a = room(rect(0, 0, 4, 4), 'A');
    const d = door(a, 'e', 1);
    expect(editor.index.door(d.id)!.onWall).toBe(true);
    editor.dispatch(addPart(editor.doc, sheetId, a.id, rect(4, 0, 2, 4)));
    expect(editor.index.door(d.id)!.onWall).toBe(false);
    expect(editor.index.offWallDoors().map((e) => e.door.id)).toEqual([d.id]);
  });

  it('copies of rooms bring their doors onto the copied walls', () => {
    const { editor, sheetId, room, door } = setup();
    const a = room(rect(0, 0, 4, 4), 'A');
    door(a, 'n', 1);
    const sheet = editor.activeSheet;
    const copies = makeCopies(sheet, [sheet.rooms[0]!], [], 10 * C, 0, editor.activeLayerId, doorsOfRooms(sheet, [a.id]));
    editor.dispatch(addCopies(editor.doc, sheetId, copies, 'Paste'));
    const copyDoor = editor.activeSheet.doors[1]!;
    expect(copyDoor.roomId).toBe(copies.rooms[0]!.id);
    expect(copyDoor.partId).toBe(copies.rooms[0]!.parts[0]!.id);
    expect(editor.index.door(copyDoor.id)!.seg).toMatchObject({ line: 0, from: 11 * C, to: 12 * C });
  });

  it('a hidden or locked Doors layer hides or locks its doors; a door on a hidden room is hidden', () => {
    const { editor, sheetId, room, door } = setup();
    const a = room(rect(0, 0, 4, 4), 'A');
    const d = door(a, 'n', 1);
    const doorsLayer = d.layerId;
    expect(editor.index.isPickable(d.id)).toBe(true);
    editor.dispatch(updateLayer(editor.doc, sheetId, doorsLayer, { locked: true }));
    expect(editor.index.isVisible(d.id) && !editor.index.isPickable(d.id)).toBe(true);
    editor.undo();
    editor.dispatch(updateLayer(editor.doc, sheetId, a.layerId, { visible: false }));
    expect(editor.index.isVisible(d.id)).toBe(false);
  });
});

describe('door commands and requirements', () => {
  it('deleting a requirement leaves its doors needing nothing; undo restores both', () => {
    const { editor, room, door, get } = setup();
    const a = room(rect(0, 0, 4, 4), 'A');
    const req = createRequirement('Red Key', '#ff0000', 'key');
    editor.dispatch(addRequirement(editor.doc, req));
    const d = door(a, 'n', 1, 1, { type: 'locked', requirementId: req.id });
    editor.dispatch(deleteRequirement(editor.doc, req.id));
    expect(get(d.id)!.requirementId).toBeNull();
    expect(editor.doc.requirements).toEqual([]);
    editor.undo();
    expect(get(d.id)!.requirementId).toBe(req.id);
  });

  it('nudging a door slides it along its wall and stops at the end', () => {
    const { editor, sheetId, room, door, get } = setup();
    const a = room(rect(0, 0, 4, 4), 'A');
    const d = door(a, 'n', 2);
    editor.dispatch(updateDoors(editor.doc, sheetId, [d.id], (x) => ({ offset: x.offset + 5 * C }), 'Nudge'));
    expect(get(d.id)!.offset).toBe(3 * C);
    editor.dispatch(removeDoors(editor.doc, sheetId, [d.id]));
    expect(editor.activeSheet.doors).toEqual([]);
  });

  it('wall picking finds the nearest outer wall and keeps a door within it', () => {
    const { editor, room } = setup();
    const a = room(rect(0, 0, 4, 4), 'A');
    const hit = wallAt({ x: 1.2 * C, y: 3 }, [editor.index.room(a.id)!], 8)!;
    expect(hit).toMatchObject({ side: 'n', from: 0, to: 4 * C });
    expect(placeOnWall(hit, 3.9 * C, C, 8)).toEqual({ offset: 3 * C, width: C });
    expect(wallAt({ x: 2 * C, y: 2 * C }, [editor.index.room(a.id)!], 8)).toBeNull();
  });
});

import { describe, expect, it } from 'vitest';
import { addRooms, moveRooms, removeRooms, replaceRooms } from '../../src/commands/rooms';
import { setOverlapPolicy } from '../../src/commands/settings';
import { runAction } from '../../src/editor/actions';
import { parseClip, serializeClip } from '../../src/editor/clipboard';
import { Editor } from '../../src/editor/editor';
import { placeCopies } from '../../src/editor/paste';
import { handleAnchor, hitHandle, resizeRect } from '../../src/geometry/handles';
import { createProject } from '../../src/model/project';
import { cloneRooms, createRoom, nextRoomName, roomBounds, roomOverlapAreas, rectsOverlap } from '../../src/model/rooms';
import type { Room } from '../../src/model/types';

const C = 32; // default cell size

function setup(rects: [number, number, number, number][] = []) {
  const editor = new Editor(createProject());
  const rooms = rects.map(([x, y, w, h], i) =>
    createRoom({ x: x * C, y: y * C, width: w * C, height: h * C }, editor.activeLayerId, `Room ${i + 1}`),
  );
  if (rooms.length) editor.dispatch(addRooms(editor.activeSheetId, rooms));
  return { editor, sheetId: editor.activeSheetId, ids: rooms.map((r) => r.id) };
}

const rect = (e: Editor, id: string) => {
  const b = roomBounds(e.index.room(id)!)!;
  return [b.x / C, b.y / C, b.width / C, b.height / C];
};

describe('room helpers', () => {
  it('shared walls are not overlaps; shared area is', () => {
    expect(rectsOverlap({ x: 0, y: 0, width: 10, height: 10 }, { x: 10, y: 0, width: 10, height: 10 })).toBe(false);
    expect(rectsOverlap({ x: 0, y: 0, width: 10, height: 10 }, { x: 9, y: 9, width: 10, height: 10 })).toBe(true);
  });

  it('names count up from the highest existing number', () => {
    const { editor } = setup([
      [0, 0, 2, 2],
      [3, 0, 2, 2],
    ]);
    expect(nextRoomName(editor.activeSheet)).toBe('Room 3');
  });

  it('clones get new room and part ids and keep everything else', () => {
    const { editor, ids } = setup([[0, 0, 2, 2]]);
    const original = editor.index.room(ids[0]!)!;
    const [copy] = cloneRooms([{ ...original, futureField: 1 } as Room], C, 0);
    expect(copy!.id).not.toBe(original.id);
    expect(copy!.parts[0]!.id).not.toBe(original.parts[0]!.id);
    expect((copy as unknown as { futureField: number }).futureField).toBe(1);
    expect(roomBounds(copy!)!.x).toBe(C);
  });
});

describe('room commands', () => {
  it('add, then undo removes, redo restores', () => {
    const { editor, ids } = setup([[0, 0, 4, 3]]);
    expect(editor.activeSheet.rooms).toHaveLength(1);
    editor.undo();
    expect(editor.activeSheet.rooms).toHaveLength(0);
    editor.redo();
    expect(editor.activeSheet.rooms.map((r) => r.id)).toEqual(ids);
  });

  it('delete then undo puts rooms back in their original drawing order', () => {
    const { editor, sheetId, ids } = setup([
      [0, 0, 1, 1],
      [2, 0, 1, 1],
      [4, 0, 1, 1],
      [6, 0, 1, 1],
    ]);
    editor.dispatch(removeRooms(editor.doc, sheetId, [ids[0]!, ids[2]!]));
    expect(editor.activeSheet.rooms.map((r) => r.id)).toEqual([ids[1], ids[3]]);
    editor.undo();
    expect(editor.activeSheet.rooms.map((r) => r.id)).toEqual(ids);
  });

  it('move translates every part and is one undo step', () => {
    const { editor, sheetId, ids } = setup([[1, 1, 2, 2]]);
    editor.dispatch(moveRooms(editor.doc, sheetId, ids, 3 * C, -C));
    expect(rect(editor, ids[0]!)).toEqual([4, 0, 2, 2]);
    editor.undo();
    expect(rect(editor, ids[0]!)).toEqual([1, 1, 2, 2]);
    expect(moveRooms(editor.doc, sheetId, ids, 0, 0)).toBeNull();
  });

  it('replace only records rooms that really changed', () => {
    const { editor, sheetId, ids } = setup([[0, 0, 2, 2]]);
    const room = editor.index.room(ids[0]!)!;
    expect(replaceRooms(editor.doc, sheetId, [room], 'x')).toBeNull();
  });
});

describe('resize handles', () => {
  const r = { x: 0, y: 0, width: 100, height: 60 };

  it('dragging a corner moves two edges, an edge handle one', () => {
    expect(resizeRect(r, 'se', { x: 140, y: 90 }, 8)).toEqual({ x: 0, y: 0, width: 140, height: 90 });
    expect(resizeRect(r, 'w', { x: 20, y: 999 }, 8)).toEqual({ x: 20, y: 0, width: 80, height: 60 });
    expect(resizeRect(r, 'n', { x: 999, y: -40 }, 8)).toEqual({ x: 0, y: -40, width: 100, height: 100 });
  });

  it('never shrinks below the minimum or flips past the opposite edge', () => {
    expect(resizeRect(r, 'e', { x: -50, y: 0 }, 8)).toEqual({ x: 0, y: 0, width: 8, height: 60 });
    expect(resizeRect(r, 'nw', { x: 500, y: 500 }, 8)).toEqual({ x: 92, y: 52, width: 8, height: 8 });
  });

  it('hit-testing finds handles and anchors match', () => {
    expect(hitHandle(r, { x: 101, y: 61 })).toBe('se');
    expect(hitHandle(r, { x: 50, y: 0 })).toBe('n');
    expect(hitHandle(r, { x: 50, y: 30 })).toBeNull();
    expect(handleAnchor(r, 'e')).toEqual({ x: 100, y: 30 });
  });
});

describe('clipboard', () => {
  it('round-trips rooms and ignores other text', () => {
    const { editor } = setup([[0, 0, 2, 2]]);
    const rooms = editor.activeSheet.rooms;
    expect(parseClip(serializeClip(rooms))).toEqual({ rooms, groups: [], doors: [], icons: [], notes: [] });
    expect(parseClip('hello')).toBeNull();
    expect(parseClip('{"format":"something"}')).toBeNull();
    expect(parseClip(JSON.stringify({ format: 'omnia-clipboard', schemaVersion: 999, rooms }))).toBeNull();
  });

  it('pasting gives new ids, offsets one cell, selects the copies, one undo step', () => {
    const { editor, ids } = setup([[0, 0, 2, 2]]);
    const clip = parseClip(serializeClip(editor.activeSheet.rooms))!;
    placeCopies(editor, { rooms: clip.rooms }, 1, { x: -1000, y: -1000, width: 4000, height: 4000 }, 'Paste');
    const rooms = editor.activeSheet.rooms;
    expect(rooms).toHaveLength(2);
    const copy = rooms[1]!;
    expect(copy.id).not.toBe(ids[0]);
    expect(rect(editor, copy.id)).toEqual([1, 1, 2, 2]);
    expect([...editor.selection]).toEqual([copy.id]);
    editor.undo();
    expect(editor.activeSheet.rooms).toHaveLength(1);
    expect(editor.selection.size).toBe(0);
  });

  it('pastes into the middle of the view when the original spot is off screen', () => {
    const { editor } = setup([[0, 0, 2, 2]]);
    const view = { x: 100 * C, y: 50 * C, width: 20 * C, height: 10 * C };
    placeCopies(editor, { rooms: editor.activeSheet.rooms }, 1, view, 'Paste');
    const copy = editor.activeSheet.rooms[1]!;
    expect(rect(editor, copy.id)).toEqual([109, 54, 2, 2]);
  });

  it('references to layers, regions and groups missing on this sheet are fixed up', () => {
    const { editor } = setup();
    const foreign = { ...createRoom({ x: 0, y: 0, width: C, height: C }, 'no-such-layer', 'X'), regionId: 'r', groupId: 'g' };
    placeCopies(editor, { rooms: [foreign] }, 0, null, 'Paste');
    const pasted = editor.activeSheet.rooms[0]!;
    expect(pasted.layerId).toBe(editor.activeLayerId);
    expect(pasted.regionId).toBeNull();
    expect(pasted.groupId).toBeNull();
  });
});

describe('keyboard actions on rooms', () => {
  it('arrow nudges by one snap step; Shift+arrow by one cell; held key is one undo step', () => {
    const { editor, ids } = setup([[2, 2, 2, 2]]);
    editor.setSelection(ids);
    runAction('nudge.right', editor, null);
    expect(rect(editor, ids[0]!)).toEqual([3, 2, 2, 2]);
    runAction('nudgeCell.down', editor, null);
    expect(rect(editor, ids[0]!)).toEqual([3, 3, 2, 2]);
    const depth = editor.undoDepth;
    runAction('nudge.left', editor, null, false);
    runAction('nudge.left', editor, null, true);
    runAction('nudge.left', editor, null, true);
    expect(rect(editor, ids[0]!)).toEqual([0, 3, 2, 2]);
    expect(editor.undoDepth).toBe(depth + 1);
    editor.undo();
    expect(rect(editor, ids[0]!)).toEqual([3, 3, 2, 2]);
  });

  it('nudging in guide mode moves one map unit', () => {
    const { editor, ids } = setup([[2, 2, 2, 2]]);
    editor.setSelection(ids);
    runAction('grid.toggleSnap', editor, null);
    runAction('nudge.right', editor, null);
    expect(roomBounds(editor.index.room(ids[0]!)!)!.x).toBe(2 * C + 1);
  });

  it('select all, duplicate, delete', () => {
    const { editor, ids } = setup([
      [0, 0, 2, 2],
      [3, 0, 2, 2],
    ]);
    runAction('edit.selectAll', editor, null);
    expect(editor.selection.size).toBe(2);
    runAction('edit.duplicate', editor, null);
    expect(editor.activeSheet.rooms).toHaveLength(4);
    expect([...editor.selection].some((id) => ids.includes(id))).toBe(false);
    runAction('edit.delete', editor, null);
    expect(editor.activeSheet.rooms.map((r) => r.id)).toEqual(ids);
    runAction('cancel', editor, null);
    expect(editor.selection.size).toBe(0);
  });
});

describe('overlaps', () => {
  it('are found between rooms but not within one room', () => {
    const { editor, sheetId, ids } = setup([
      [0, 0, 4, 4],
      [4, 0, 4, 4],
    ]);
    expect(editor.index.overlapPairCount).toBe(0);
    editor.dispatch(moveRooms(editor.doc, sheetId, [ids[1]!], -C, 0));
    expect(editor.index.overlapPairCount).toBe(1);
    expect(roomOverlapAreas(editor.index.room(ids[0]!)!, editor.index.room(ids[1]!)!)).toEqual([
      { x: 3 * C, y: 0, width: C, height: 4 * C },
    ]);
    // Two overlapping parts of the same room are fine.
    const twoParts = createRoom({ x: 20 * C, y: 0, width: 2 * C, height: 2 * C }, editor.activeLayerId, 'L');
    twoParts.parts.push({ id: 'p2', type: 'rect', x: 21 * C, y: C, width: 2 * C, height: 2 * C });
    editor.dispatch(addRooms(sheetId, [twoParts]));
    expect(editor.index.overlapPairCount).toBe(1);
  });

  it('Block refuses edits that create a new overlap, and says so', () => {
    const { editor, sheetId, ids } = setup([
      [0, 0, 4, 4],
      [6, 0, 4, 4],
    ]);
    editor.dispatch(setOverlapPolicy(editor.doc, 'block'));
    const depth = editor.undoDepth;
    const ok = editor.dispatch(moveRooms(editor.doc, sheetId, [ids[1]!], -3 * C, 0), { touched: [ids[1]!] });
    expect(ok).toBe(false);
    expect(editor.undoDepth).toBe(depth);
    expect(rect(editor, ids[1]!)).toEqual([6, 0, 4, 4]);
    expect(editor.notice).toMatch(/Blocked/);
    // Touching (a shared wall) is allowed.
    expect(editor.dispatch(moveRooms(editor.doc, sheetId, [ids[1]!], -2 * C, 0), { touched: [ids[1]!] })).toBe(true);
  });

  it('Block never traps a room that already overlaps: it can move within or out of the overlap', () => {
    const { editor, sheetId, ids } = setup([
      [0, 0, 4, 4],
      [3, 0, 4, 4],
    ]);
    editor.dispatch(setOverlapPolicy(editor.doc, 'block'));
    expect(editor.dispatch(moveRooms(editor.doc, sheetId, [ids[1]!], 0, C), { touched: [ids[1]!] })).toBe(true);
    expect(editor.dispatch(moveRooms(editor.doc, sheetId, [ids[1]!], 2 * C, 0), { touched: [ids[1]!] })).toBe(true);
    expect(editor.index.overlapPairCount).toBe(0);
  });

  it('previews report a blocked state without recording anything', () => {
    const { editor, sheetId, ids } = setup([
      [0, 0, 4, 4],
      [6, 0, 4, 4],
    ]);
    editor.dispatch(setOverlapPolicy(editor.doc, 'block'));
    editor.setPreview(moveRooms(editor.doc, sheetId, [ids[1]!], -3 * C, 0));
    expect(editor.previewBlocked([ids[1]!])).toBe(true);
    expect(editor.commitPreview({ touched: [ids[1]!] })).toBe(false);
    expect(rect(editor, ids[1]!)).toEqual([6, 0, 4, 4]);
  });
});

describe('selection', () => {
  it('is pruned when undo removes selected rooms, and is not an undo step', () => {
    const { editor, ids } = setup([[0, 0, 2, 2]]);
    const depth = editor.undoDepth;
    editor.setSelection(ids);
    expect(editor.undoDepth).toBe(depth);
    editor.undo();
    expect(editor.selection.size).toBe(0);
  });
});

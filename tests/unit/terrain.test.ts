import { describe, expect, it } from 'vitest';
import { addElements, eraseTerrain, flipSlopes, moveElements, outsideIds, removeElements, replaceElement } from '../../src/commands/levels';
import { detachParts, mergeRooms, removeParts, setPartRect } from '../../src/commands/parts';
import { addRooms, moveRooms } from '../../src/commands/rooms';
import { setTilesPerCell } from '../../src/commands/settings';
import { runAction } from '../../src/editor/actions';
import { parseClip, parseTerrain, serializeClip, serializeTerrain } from '../../src/editor/clipboard';
import { Editor } from '../../src/editor/editor';
import { placeTerrain, selectedTerrain } from '../../src/editor/levelActions';
import { eraseElements, sharedArea } from '../../src/geometry/levelTerrain';
import { areaOf, combineRects, connectedRects, shareArea } from '../../src/geometry/rectRegion';
import { createProject } from '../../src/model/project';
import { createRoom } from '../../src/model/rooms';
import { elementBounds, flipSlope, slopeBetween, slopePoints } from '../../src/model/terrain';
import type { BlockElement, LevelElement, PlatformElement, Rect, Room, SlopeElement } from '../../src/model/types';
import { parseProject, serializeProject } from '../../src/storage/serialize';
import { TileStroke } from '../../src/tools/level/tiles';
import { unseenWhatsNew, V2_WHATS_NEW, WHATS_NEW } from '../../src/tutorial/whatsNew';

const C = 32;
const T = 8;
const cells = (x: number, y: number, w: number, h: number): Rect => ({ x: x * C, y: y * C, width: w * C, height: h * C });
const tiles = (x: number, y: number, w: number, h: number): Rect => ({ x: x * T, y: y * T, width: w * T, height: h * T });
const block = (id: string, ...rects: [number, number, number, number][]): BlockElement => ({ id, type: 'block', rects: rects.map((r) => tiles(...r)) });
const slope = (id: string, x: number, y: number, w: number, h: number, solid: SlopeElement['solid']): SlopeElement => ({ id, type: 'slope', ...tiles(x, y, w, h), solid });
const platform = (id: string, x: number, y: number, w: number): PlatformElement => ({ id, type: 'platform', x: x * T, y: y * T, width: w * T });

/** A hall of 24 × 16 tiles (6 × 4 cells at 2,2) with a side room on its right. */
function setup(...elements: LevelElement[]) {
  const editor = new Editor(createProject());
  const sheetId = editor.activeSheetId;
  const hall = createRoom(cells(2, 2, 6, 4), editor.activeLayerId, 'Hall');
  const side = createRoom(cells(8, 2, 4, 4), editor.activeLayerId, 'Side');
  editor.dispatch(addRooms(sheetId, [hall, side]));
  if (elements.length) editor.dispatch(addElements(editor.doc, sheetId, hall.id, elements, 'Draw'));
  const room = (id = hall.id): Room => editor.doc.sheets[0]!.rooms.find((r) => r.id === id)!;
  const drawn = (id = hall.id) => room(id).level?.elements ?? [];
  return { editor, sheetId, hall, side, room, drawn };
}

/** Every command must undo and redo exactly. */
function roundTrip(editor: Editor, run: () => void) {
  const before = editor.doc;
  run();
  const after = editor.doc;
  expect(after).not.toEqual(before);
  editor.undo();
  expect(editor.doc).toEqual(before);
  editor.redo();
  expect(editor.doc).toEqual(after);
}

describe('areas made of boxes', () => {
  it('never overlap, and use one box for a box', () => {
    expect(combineRects([tiles(0, 0, 4, 2), tiles(2, 0, 4, 2), tiles(0, 2, 6, 1)])).toEqual([tiles(0, 0, 6, 3)]);
    expect(combineRects([tiles(0, 0, 4, 4)], { cut: [tiles(1, 1, 2, 2)] })).toHaveLength(4);
    expect(combineRects([tiles(0, 0, 9, 9)], { within: [tiles(2, 2, 3, 3)] })).toEqual([tiles(2, 2, 3, 3)]);
    expect(combineRects([tiles(0, 0, 2, 2)], { cut: [tiles(-1, -1, 9, 9)] })).toEqual([]);
  });

  it('match a tile-by-tile count for random adds, cuts and trims', () => {
    let seed = 7;
    const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    const some = (n: number) => Array.from({ length: n }, () => tiles(rnd(10), rnd(10), 1 + rnd(6), 1 + rnd(6)));
    for (let i = 0; i < 200; i++) {
      const [add, cut, within] = [some(4), some(2), some(3)];
      const out = combineRects(add, { cut, within });
      const has = (list: Rect[], x: number, y: number) => list.some((r) => shareArea(r, tiles(x, y, 1, 1)));
      let count = 0;
      for (let x = 0; x < 16; x++) for (let y = 0; y < 16; y++) if (has(add, x, y) && !has(cut, x, y) && has(within, x, y)) count++;
      expect(areaOf(out) / (T * T)).toBeCloseTo(count, 6);
      out.forEach((a, j) => out.slice(j + 1).forEach((b) => expect(shareArea(a, b)).toBe(false)));
    }
  });

  it('leave no slivers when tiles are thirds of a cell', () => {
    const t = C / 3;
    const a = { x: 0, y: 0, width: 4 * t, height: t };
    const b = { x: t + 2 * t + t, y: 0, width: 32 - 4 * t + 32, height: t };
    expect(combineRects([a, b])).toHaveLength(1);
  });

  it('are joined along edges, not at corners', () => {
    expect(connectedRects([tiles(0, 0, 1, 1), tiles(1, 0, 1, 1), tiles(2, 1, 1, 1)]).map((g) => g.length)).toEqual([2, 1]);
  });
});

describe('slopes', () => {
  it('are solid under the line, whichever way they are drawn, or above it for a ceiling', () => {
    const [low, high] = [{ x: 0, y: 40 }, { x: 80, y: 0 }];
    expect(slopeBetween(low, high, false)).toMatchObject({ x: 0, y: 0, width: 80, height: 40, solid: 'se' });
    expect(slopeBetween(high, low, false).solid).toBe('se');
    expect(slopeBetween({ x: 80, y: 40 }, { x: 0, y: 0 }, false).solid).toBe('sw');
    expect(slopeBetween(low, high, true).solid).toBe('nw');
    expect(slopeBetween({ x: 80, y: 40 }, { x: 0, y: 0 }, true).solid).toBe('ne');
  });

  it('flip about the same line, and back; corners always run clockwise', () => {
    for (const solid of ['sw', 'se', 'nw', 'ne'] as const) {
      const s = slope('s', 0, 0, 4, 2, solid);
      expect(flipSlope(flipSlope(s))).toEqual(s);
      const half = sharedArea(slopePoints(s), tiles(0, 0, 4, 2));
      expect(half + sharedArea(slopePoints(flipSlope(s)), tiles(0, 0, 4, 2))).toBeCloseTo(4 * 2 * T * T);
      const [a, b, c] = slopePoints(s);
      expect((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)).toBeGreaterThan(0);
    }
  });
});

describe('terrain commands', () => {
  it('the first piece makes the level, measured from the room’s corner; removing the last takes it away', () => {
    const { editor, sheetId, hall, room } = setup();
    roundTrip(editor, () => editor.dispatch(addElements(editor.doc, sheetId, hall.id, [block('a', [0, 0, 2, 1])], 'Draw')));
    expect(room().level).toMatchObject({ x: 2 * C, y: 2 * C });
    roundTrip(editor, () => editor.dispatch(removeElements(editor.doc, sheetId, hall.id, new Set(['a']))));
    expect(room().level).toBeNull();
  });

  it('move, resize and flip are undoable and leave everything else alone', () => {
    const { editor, sheetId, hall, drawn } = setup(block('a', [0, 0, 2, 1]), slope('s', 4, 4, 4, 2, 'se'), platform('p', 0, 8, 3));
    const [a] = drawn();
    roundTrip(editor, () => editor.dispatch(moveElements(editor.doc, sheetId, hall.id, new Set(['s', 'p']), T, -T)));
    expect(drawn()[0]).toBe(a);
    expect(drawn().slice(1)).toEqual([slope('s', 5, 3, 4, 2, 'se'), platform('p', 1, 7, 3)]);
    roundTrip(editor, () => editor.dispatch(flipSlopes(editor.doc, sheetId, hall.id, new Set(['a', 's']))));
    expect(drawn()[1]).toEqual(slope('s', 5, 3, 4, 2, 'nw'));
    roundTrip(editor, () => editor.dispatch(replaceElement(editor.doc, sheetId, hall.id, block('a', [0, 0, 5, 5]), 'Resize')));
    const depth = editor.undoDepth;
    editor.dispatch(moveElements(editor.doc, sheetId, hall.id, new Set(['nothing']), T, T));
    editor.dispatch(flipSlopes(editor.doc, sheetId, hall.id, new Set(['a'])));
    expect(editor.undoDepth).toBe(depth);
  });

  it('keep elements a later build added', () => {
    const later = { id: 'x', type: 'spinner', speed: 3 } as LevelElement;
    const broken = { id: 'y', type: 'block', rects: 'soon' } as unknown as LevelElement;
    const { editor, sheetId, hall, drawn } = setup(later, broken, block('a', [0, 0, 2, 2]));
    editor.dispatch(eraseTerrain(editor.doc, sheetId, hall.id, [tiles(0, 0, 24, 16)]));
    expect(drawn()).toEqual([later, broken]);
    expect(parseProject(serializeProject(editor.doc))).toEqual(editor.doc);
  });

  it('save and reopen unchanged', () => {
    const { editor } = setup(block('a', [0, 0, 2, 1], [0, 1, 1, 1]), slope('s', 4, 4, 4, 2, 'ne'), platform('p', 0, 8, 3));
    expect(parseProject(serializeProject(editor.doc))).toEqual(editor.doc);
  });

  it('changing the tile scale moves nothing', () => {
    const { editor, drawn } = setup(block('a', [0, 0, 2, 1]));
    const before = drawn();
    editor.dispatch(setTilesPerCell(editor.doc, 3));
    expect(drawn()).toBe(before);
  });
});

describe('the eraser', () => {
  const erased = (elements: LevelElement[], ...cuts: Rect[]) => {
    const s = setup(...elements);
    s.editor.dispatch(eraseTerrain(s.editor.doc, s.sheetId, s.hall.id, cuts));
    return s.drawn();
  };

  it('cuts blocks, which fall into separate pieces when cut through', () => {
    const out = erased([block('a', [0, 0, 10, 2])], tiles(4, 0, 2, 2)) as BlockElement[];
    expect(out.map((e) => e.rects)).toEqual([[tiles(0, 0, 4, 2)], [tiles(6, 0, 4, 2)]]);
    expect(out[0]!.id).toBe('a');
    expect(out[1]!.id).not.toBe('a');
    expect(erased([block('a', [0, 0, 10, 2])], tiles(4, 0, 2, 1))).toHaveLength(1);
  });

  it('shortens and splits platforms, only in the row under their surface', () => {
    expect(erased([platform('p', 0, 4, 10)], tiles(0, 4, 2, 1))).toEqual([platform('p', 2, 4, 8)]);
    expect((erased([platform('p', 0, 4, 10)], tiles(4, 4, 1, 1)) as PlatformElement[]).map((e) => [e.x / T, e.width / T])).toEqual([[0, 4], [5, 5]]);
    expect(erased([platform('p', 0, 4, 10)], tiles(0, 3, 10, 1))).toEqual([platform('p', 0, 4, 10)]);
  });

  it('takes a slope whole when it touches its ground, not the empty half of its box', () => {
    const s = slope('s', 0, 0, 4, 4, 'se');
    expect(erased([s], tiles(0, 0, 1, 1))).toEqual([s]);
    expect(erased([s], tiles(3, 3, 1, 1))).toEqual([]);
  });

  it('gives the same result for many cuts at once as for one at a time', () => {
    let seed = 11;
    const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    for (let i = 0; i < 60; i++) {
      const elements: LevelElement[] = [block('a', [rnd(6), rnd(6), 8, 3], [rnd(6), 9, 3, 4]), slope('s', rnd(16), rnd(10), 4, 3, 'se'), platform('p', rnd(10), rnd(16), 9)];
      const cuts = Array.from({ length: 12 }, () => tiles(rnd(24), rnd(16), 1 + rnd(3), 1 + rnd(5)));
      const shape = (list: readonly LevelElement[]) => list.map(({ id: _, ...rest }) => JSON.stringify(rest)).sort();
      const oneByOne = cuts.reduce<readonly LevelElement[]>((list, c) => eraseElements(list, [c]), elements);
      expect(shape(eraseElements(elements, cuts))).toEqual(shape(oneByOne));
    }
  });

  it('erasing nothing is not an edit', () => {
    const { editor, sheetId, hall } = setup(block('a', [0, 0, 2, 2]));
    expect(eraseTerrain(editor.doc, sheetId, hall.id, [tiles(5, 5, 2, 2)])).toBeNull();
  });
});

describe('terrain outside the room', () => {
  it('is kept and flagged when the room shrinks, and is fine again when it grows back', () => {
    const { editor, sheetId, hall, room, drawn } = setup(block('in', [0, 14, 8, 2]), block('part', [8, 14, 16, 2]), slope('out', 18, 4, 4, 4, 'se'), platform('edge', 0, 8, 12));
    expect(outsideIds(room())).toEqual([]);
    const before = drawn();
    editor.dispatch(setPartRect(editor.doc, sheetId, hall.id, hall.parts[0]!.id, cells(2, 2, 3, 4)));
    expect(outsideIds(room())).toEqual(['part', 'out']);
    expect(drawn()).toBe(before);
    editor.undo();
    expect(outsideIds(room())).toEqual([]);
  });

  it('counts the real shape: a slope whose empty half is over a notch is inside', () => {
    const { editor, sheetId, hall, room } = setup();
    // An L: a tall left part and a low right part, with the slope rising into the corner.
    editor.dispatch(setPartRect(editor.doc, sheetId, hall.id, hall.parts[0]!.id, cells(2, 2, 2, 4)));
    const wide = { ...room(), parts: [...room().parts, { id: 'low', type: 'rect' as const, ...cells(4, 4, 4, 2) }] };
    const at = (e: LevelElement) => outsideIds({ ...wide, level: { x: 2 * C, y: 2 * C, elements: [e] } });
    expect(at(block('b', [0, 8, 24, 8]))).toEqual([]);
    expect(at(block('b', [0, 6, 24, 8]))).toEqual(['b']);
    expect(at(slope('s', 4, 4, 8, 8, 'sw'))).toEqual([]); // its line passes through the inner corner
    expect(at(slope('s', 4, 4, 8, 8, 'ne'))).toEqual(['s']);
    expect(at(platform('p', 0, 8, 24))).toEqual([]); // along the top of the low part
    expect(at(platform('p', 0, 7, 24))).toEqual(['p']);
  });
});

describe('merging and splitting rooms', () => {
  const world = (room: Room) =>
    (room.level?.elements ?? []).map((e) => {
      const b = elementBounds(e)!;
      return [e.type, (b.x + room.level!.x) / T, (b.y + room.level!.y) / T, b.width / T, b.height / T];
    });

  it('merging combines the levels, with everything where it was', () => {
    const { editor, sheetId, hall, side, room } = setup(block('a', [0, 14, 24, 2]));
    editor.dispatch(addElements(editor.doc, sheetId, side.id, [block('b', [0, 14, 16, 2]), platform('p', 2, 4, 3)], 'Draw'));
    const before = [...world(room()), ...world(room(side.id))];
    roundTrip(editor, () => editor.dispatch(mergeRooms(editor.doc, sheetId, [hall.id, side.id])!.command));
    expect(world(room())).toEqual(before);
    expect(outsideIds(room())).toEqual([]);
  });

  it('a level only in the second room survives a merge in place', () => {
    const { editor, sheetId, hall, side, room } = setup();
    editor.dispatch(addElements(editor.doc, sheetId, side.id, [block('b', [0, 14, 16, 2])], 'Draw'));
    const before = world(room(side.id));
    editor.dispatch(mergeRooms(editor.doc, sheetId, [hall.id, side.id])!.command);
    expect(world(room())).toEqual(before);
  });

  it('detaching a part takes its terrain: blocks are cut at the join, the rest goes by its middle', () => {
    const { editor, sheetId, hall, side, room } = setup();
    editor.dispatch(mergeRooms(editor.doc, sheetId, [hall.id, side.id])!.command);
    editor.dispatch(addElements(editor.doc, sheetId, hall.id, [block('floor', [0, 14, 40, 2]), platform('left', 18, 8, 8), platform('right', 22, 4, 8), slope('s', 26, 10, 4, 4, 'se')], 'Draw'));
    const out = detachParts(editor.doc, sheetId, hall.id, [side.parts[0]!.id])!;
    roundTrip(editor, () => editor.dispatch(out.command));
    expect(world(room())).toEqual([['block', 8, 22, 24, 2], ['platform', 26, 16, 8, 0]]);
    expect(world(room(out.newRoomId))).toEqual([['block', 32, 22, 16, 2], ['platform', 30, 12, 8, 0], ['slope', 34, 18, 4, 4]]);
    const ids = [...room().level!.elements, ...room(out.newRoomId).level!.elements].map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    // Merging them again puts the floor back together.
    editor.dispatch(mergeRooms(editor.doc, sheetId, [hall.id, out.newRoomId])!.command);
    expect(areaOf(combineRects(room().level!.elements.flatMap((e) => (e.type === 'block' ? (e as BlockElement).rects : []))))).toBe(40 * 2 * T * T);
  });

  it('a room left with nothing in it has no level; deleting a part keeps its terrain, flagged', () => {
    const { editor, sheetId, hall, side, room } = setup();
    editor.dispatch(mergeRooms(editor.doc, sheetId, [hall.id, side.id])!.command);
    editor.dispatch(addElements(editor.doc, sheetId, hall.id, [block('b', [26, 0, 2, 2])], 'Draw'));
    const out = detachParts(editor.doc, sheetId, hall.id, [side.parts[0]!.id])!;
    editor.dispatch(out.command);
    expect(room().level).toBeNull();
    editor.undo();
    editor.dispatch(removeParts(editor.doc, sheetId, hall.id, [side.parts[0]!.id]));
    expect(outsideIds(room())).toEqual(['b']);
  });
});

describe('editing in an open level', () => {
  const open = (...elements: LevelElement[]) => {
    const s = setup(...elements);
    s.editor.openLevel(s.hall.id);
    return s;
  };

  it('select all, nudge by a tile or a map cell, duplicate, delete, and undo without leaving the level', () => {
    const { editor, drawn, hall } = open({ id: 'x', type: 'later' }, block('a', [0, 0, 2, 1]), slope('s', 4, 4, 4, 2, 'se'));
    const start = editor.doc;
    runAction('edit.selectAll', editor, null);
    expect([...editor.elementSelection]).toEqual(['a', 's']);
    runAction('nudge.right', editor, null);
    runAction('nudge.right', editor, null, true); // held: the same undo step
    runAction('nudgeCell.down', editor, null);
    expect(drawn()[1]).toEqual(block('a', [2, 4, 2, 1]));
    editor.undo();
    expect(drawn()[1]).toEqual(block('a', [2, 0, 2, 1]));
    editor.undo();
    expect(editor.doc).toEqual(start);
    runAction('edit.duplicate', editor, null);
    expect(drawn()).toHaveLength(5);
    expect(drawn()[3]).toMatchObject({ rects: [tiles(1, 1, 2, 1)] });
    expect([...editor.elementSelection]).toEqual(drawn().slice(3).map((e) => e.id));
    runAction('edit.delete', editor, null);
    expect(editor.doc).toEqual(start);
    expect(editor.elementSelection.size).toBe(0);
    expect(editor.levelRoomId).toBe(hall.id);
    expect([...editor.selection]).toEqual([hall.id]); // the room itself is untouched
  });

  it('Esc clears the selection first, then goes back to the map; the selection does not outlive the level', () => {
    const { editor } = open(block('a', [0, 0, 2, 1]));
    editor.setElementSelection(['a']);
    runAction('cancel', editor, null);
    expect(editor.elementSelection.size).toBe(0);
    expect(editor.levelRoomId).not.toBeNull();
    editor.setElementSelection(['a']);
    editor.exitContext();
    expect(editor.elementSelection.size).toBe(0);
    runAction('edit.delete', editor, null); // on the map: deletes the room, not terrain
    expect(editor.doc.sheets[0]!.rooms).toHaveLength(1);
  });

  it('F flips selected slopes, and says so when there are none', () => {
    const { editor, drawn } = open(block('a', [0, 0, 2, 1]), slope('s', 4, 4, 4, 2, 'se'));
    editor.setElementSelection(['a']);
    runAction('terrain.flip', editor, null);
    expect(editor.notice).toMatch(/slope/);
    editor.setElementSelection(['a', 's']);
    runAction('terrain.flip', editor, null);
    expect(drawn()[1]).toMatchObject({ solid: 'nw' });
  });

  it('terrain pastes at the same place in another level, and is brought inside a smaller room', () => {
    const { editor, side, drawn } = open(block('a', [20, 13, 4, 2]));
    editor.setElementSelection(['a']);
    const text = serializeTerrain(selectedTerrain(editor));
    expect(parseClip(text)).toBeNull();
    expect(parseTerrain(serializeClip([side]))).toBeNull();
    expect(parseTerrain('hello')).toBeNull();
    const clip = parseTerrain(text)!;
    placeTerrain(editor, clip, 0, 'Paste');
    expect(drawn()[1]).toMatchObject({ rects: [tiles(20, 13, 4, 2)] });
    expect(drawn()[1]!.id).not.toBe('a');
    editor.exitContext();
    editor.openLevel(side.id);
    placeTerrain(editor, clip, 0, 'Paste');
    expect(drawn(side.id)).toMatchObject([{ rects: [tiles(12, 13, 4, 2)] }]);
  });

  it('level tools and F do nothing on the map', () => {
    const { editor } = setup(slope('s', 0, 0, 2, 2, 'se'));
    const doc = editor.doc;
    for (const a of ['tool.block', 'tool.slope', 'tool.platform', 'tool.eraser', 'terrain.flip'] as const) runAction(a, editor, null);
    expect(editor.doc).toBe(doc);
  });

  it('picks by real shape, and platforms from close by', () => {
    const { editor } = open(block('a', [0, 0, 4, 1], [0, 1, 1, 3]), slope('s', 8, 0, 4, 4, 'se'), platform('p', 0, 8, 4));
    const at = (x: number, y: number, reach = 2) => editor.levelIndex.elementAt({ x: x * T, y: y * T }, reach)?.id ?? null;
    expect([at(3, 0.5), at(3, 3), at(0.5, 3)]).toEqual(['a', null, 'a']);
    expect([at(8.5, 0.5), at(11.5, 3)]).toEqual([null, 's']);
    expect([at(2, 8.1), at(2, 9)]).toEqual(['p', null]);
    expect(editor.levelIndex.elementsTouching(tiles(2, 2, 2, 2)).map((e) => e.id)).toEqual([]);
    expect(editor.levelIndex.elementsTouching(tiles(0, 0, 9, 2)).map((e) => e.id)).toEqual(['a']); // over the slope's empty half
    expect(editor.levelIndex.elementsTouching(tiles(0, 0, 9, 9)).map((e) => e.id)).toEqual(['a', 's', 'p']);
  });

  it('moving the room on the map takes the terrain along', () => {
    const { editor, sheetId, hall, room } = setup(block('a', [0, 0, 2, 1]));
    editor.dispatch(moveRooms(editor.doc, sheetId, [hall.id], C, C));
    expect(room().level).toMatchObject({ x: 3 * C, y: 3 * C, elements: [block('a', [0, 0, 2, 1])] });
  });
});

it('a painted stroke has no gaps, however fast the pointer moves', () => {
  const s = new TileStroke({ col: 0, row: 0 });
  s.to({ col: 6, row: 3 });
  s.to({ col: 6, row: 0 });
  const rects = s.rects(T);
  for (let col = 0; col <= 6; col++) expect(rects.some((r) => r.x <= col * T && r.x + r.width > col * T)).toBe(true);
  for (let row = 0; row <= 3; row++) expect(rects.some((r) => r.y === row * T && r.x <= 6 * T && r.x + r.width > 6 * T)).toBe(true);
});

it('What’s new opens for level steps not seen yet, however long ago the last visit was', () => {
  const ids = (seen: string | null) => unseenWhatsNew(seen).map((e) => e.id);
  const all = V2_WHATS_NEW.map((e) => e.id);
  expect(ids(null)).toEqual(all);
  expect(ids(WHATS_NEW[0]!.id)).toEqual(all);
  expect(ids('v2-step-1')).toEqual(all.slice(1));
  expect(ids(all.at(-1)!)).toEqual([]);
});

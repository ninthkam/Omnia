import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { addElements, eraseTerrain, flipShapes, moveElements, outsideIds, updateMoving } from '../../src/commands/levels';
import { detachParts, mergeRooms } from '../../src/commands/parts';
import { addRooms, moveRooms } from '../../src/commands/rooms';
import { runAction } from '../../src/editor/actions';
import { parseTerrain, serializeTerrain } from '../../src/editor/clipboard';
import { Editor } from '../../src/editor/editor';
import { planExport, renderSvg, type ExportOptions } from '../../src/export/exportMap';
import { edgeDots, hitPoint } from '../../src/geometry/pointHandles';
import { DEFAULT_KEYMAP, matchAction } from '../../src/input/keymap';
import { aimPoint, bodyBox, isLoop, isMoving, legsOf, movingBounds, resizeMoving, withSpeed } from '../../src/model/moving';
import { handleBox, isSound, withMovedPoints, withNewPoint, withoutPoints } from '../../src/model/points';
import { createProject } from '../../src/model/project';
import { createRoom } from '../../src/model/rooms';
import { elementBounds, elementCentre, isKnown } from '../../src/model/terrain';
import type { LaunchPadElement, LevelElement, MoverElement, Rect, RollerElement, Room, TrapDoorElement } from '../../src/model/types';
import { parseProject, serializeProject } from '../../src/storage/serialize';
import { upgraded } from './upgraded';

const C = 32;
const T = 8;
const cells = (x: number, y: number, w: number, h: number): Rect => ({ x: x * C, y: y * C, width: w * C, height: h * C });
const path = (...stops: [number, number][]) => stops.map(([x, y]) => ({ x: x * T, y: y * T }));
const mover = (id: string, stops: [number, number][], more: Partial<MoverElement> = {}): MoverElement => ({ id, type: 'mover', width: 3 * T, height: 0, path: path(...stops), ...more });
const roller = (id: string, stops: [number, number][]): RollerElement => ({ id, type: 'roller', size: 2 * T, path: path(...stops) });
const trap = (id: string, x: number, y: number, w = 2, hinge: 'left' | 'right' = 'left'): TrapDoorElement => ({ id, type: 'trapDoor', x: x * T, y: y * T, width: w * T, hinge });
const pad = (id: string, x: number, y: number, aim: [number, number] = [0, -4]): LaunchPadElement => ({ id, type: 'launchPad', x: x * T, y: y * T, width: 2 * T, aim: { x: aim[0] * T, y: aim[1] * T } });

/** A hall of 24 × 16 tiles (6 × 4 cells at 2,2), with a side room on its right. */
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

describe('moving things', () => {
  it('a box takes in everywhere a thing goes, and its middle is where it starts', () => {
    const m = mover('m', [[4, 10], [4, 4], [12, 4]]);
    expect(elementBounds(m)).toEqual({ x: 2.5 * T, y: 4 * T, width: 11 * T, height: 6 * T });
    expect(elementCentre(m)).toEqual({ x: 4 * T, y: 10 * T });
    expect(movingBounds(trap('t', 4, 10, 3))).toEqual({ x: 4 * T, y: 10 * T, width: 3 * T, height: 3 * T });
    const b = movingBounds(pad('p', 4, 10, [3, -8]));
    expect([b.y, b.x + b.width, b.y + b.height]).toEqual([2 * T, 8 * T, 10 * T]);
  });

  it('one that is not well formed is unknown, and left alone', () => {
    const odd = [{ id: 'a', type: 'mover', width: 8, height: 0, path: [] }, { id: 'b', type: 'roller', size: 8 }, { id: 'c', type: 'launchPad', x: 0, y: 0, width: 8 }, { id: 'd', type: 'trapDoor', x: 0, y: null, width: 8 }] as unknown as LevelElement[];
    for (const e of odd) expect([isMoving(e), isKnown(e), elementBounds(e)]).toEqual([false, false, null]);
    const { editor, drawn } = setup(...odd);
    expect(drawn()).toEqual(odd);
    editor.openLevel(editor.doc.sheets[0]!.rooms[0]!.id);
    runAction('edit.selectAll', editor, null);
    expect(editor.elementSelection.size).toBe(0);
  });

  it('moves as a whole, in one step', () => {
    const { editor, sheetId, hall, drawn } = setup(mover('m', [[4, 10], [4, 4]]), pad('p', 10, 14, [2, -5]));
    roundTrip(editor, () => editor.dispatch(moveElements(editor.doc, sheetId, hall.id, new Set(['m', 'p']), T, -T)));
    expect(drawn()).toEqual([mover('m', [[5, 9], [5, 3]]), pad('p', 11, 13, [2, -5])]);
  });

  it('a loop needs three stops; otherwise it goes back and forth', () => {
    const two = mover('m', [[4, 4], [8, 4]], { loop: true });
    const three = mover('m', [[4, 4], [8, 4], [8, 8]], { loop: true });
    expect([isLoop(two), legsOf(two).length, isLoop(three), legsOf(three).length]).toEqual([false, 1, true, 3]);
    expect(isLoop({ ...roller('r', [[1, 1], [2, 2], [3, 3]]), loop: true } as RollerElement)).toBe(false);
  });

  it('flips: a hinge changes end, an arrow changes side, a path runs from its end', () => {
    const { editor, sheetId, hall, drawn } = setup(trap('t', 2, 8), pad('p', 6, 8, [3, -5]), roller('r', [[4, 4], [8, 6]]));
    const ids = new Set(['t', 'p', 'r']);
    roundTrip(editor, () => editor.dispatch(flipShapes(editor.doc, sheetId, hall.id, ids)));
    expect(drawn()).toEqual([trap('t', 2, 8, 2, 'right'), pad('p', 6, 8, [-3, -5]), roller('r', [[8, 6], [4, 4]])]);
    // An arrow straight up and a thing that goes nowhere have no other way round.
    const plain = setup(pad('p', 6, 8), mover('m', [[4, 4]]));
    expect(flipShapes(plain.editor.doc, plain.sheetId, plain.hall.id, new Set(['p', 'm']))).toBeNull();
  });

  it('is resized from its box where it starts, and its stops keep their distances', () => {
    const m = mover('m', [[4, 10], [4, 4]]);
    const b = bodyBox(m);
    const wider = resizeMoving(m, { ...b, width: 5 * T });
    expect(wider).toEqual({ ...m, width: 5 * T, path: path([5, 10], [5, 4]) });
    // A thin platform that becomes a block keeps its top.
    expect(bodyBox(resizeMoving(m, { ...b, height: 2 * T })).y).toBe(b.y);
    expect(handleBox(m)).toEqual(b);
    expect(handleBox(roller('r', [[4, 4]]))).toBeNull();
    const { editor, sheetId, hall, drawn } = setup(m, trap('t', 2, 8));
    roundTrip(editor, () => editor.dispatch(updateMoving(editor.doc, sheetId, hall.id, new Set(['m', 't']), (e) => resizeMoving(e, { ...bodyBox(e), width: 4 * T }), 'Resize')));
    expect(drawn().map((e) => bodyBox(e as MoverElement).width)).toEqual([4 * T, 4 * T]);
    expect(updateMoving(editor.doc, sheetId, hall.id, new Set(['m']), (e) => e, 'Resize')).toBeNull();
  });

  it('the speed of what travels changes in one step', () => {
    const { editor, sheetId, hall, drawn } = setup(mover('m', [[4, 4], [8, 4]]), roller('r', [[4, 4]]), trap('t', 2, 8));
    const go = (speed: number) => updateMoving(editor.doc, sheetId, hall.id, new Set(['m', 'r', 't']), (e) => withSpeed(e, speed), 'Change speed');
    roundTrip(editor, () => editor.dispatch(go(9)));
    expect(drawn().map((e) => (e as MoverElement).speed)).toEqual([9, 9, undefined]);
    expect(go(9)).toBeNull();
  });
});

describe('paths and arrows are edited by their points', () => {
  it('stops are moved, added and removed, down to the one it starts at', () => {
    const m = mover('m', [[4, 4], [8, 4], [8, 8]]);
    expect(withMovedPoints(m, new Set([1, 2]), T, 0)).toEqual(mover('m', [[4, 4], [9, 4], [9, 8]]));
    expect(withNewPoint(m, 0, { x: 6 * T, y: 2 * T })).toEqual(mover('m', [[4, 4], [6, 2], [8, 4], [8, 8]]));
    expect(withoutPoints(m, new Set([0, 2]))).toEqual(mover('m', [[8, 4]]));
    expect(withoutPoints(m, new Set([0, 1, 2]))).toBeNull();
  });

  it('an arrow moves by its end, keeps a length and cannot lose it', () => {
    const p = pad('p', 4, 10);
    const moved = withMovedPoints(p, new Set([0]), 2 * T, T) as LaunchPadElement;
    expect(aimPoint(moved)).toEqual({ x: 7 * T, y: 7 * T });
    expect(isSound(withMovedPoints(p, new Set([0]), 0, 4 * T), p)).toBe(false);
    expect(withoutPoints(p, new Set([0]))).toBeNull();
  });

  it('dots add a stop on each leg, and past the end unless it is a loop', () => {
    const m = mover('m', [[4, 4], [12, 4], [12, 12]]);
    expect(edgeDots(m, 2).map((d) => d.index)).toEqual([0, 1, 2]);
    expect(edgeDots(m, 2)[2]!.y).toBeGreaterThan(12 * T);
    expect(edgeDots({ ...m, loop: true }, 2).map((d) => d.index)).toEqual([0, 1, 2]);
    expect(edgeDots({ ...m, loop: true }, 2)[2]).toMatchObject({ x: 8 * T, y: 8 * T });
    // One that goes nowhere yet has a dot to start a path, and no point in the way of moving it.
    const still = mover('m', [[4, 4]]);
    expect(edgeDots(still, 2)).toHaveLength(1);
    expect(hitPoint(still, { x: 4 * T, y: 4 * T }, 2)).toBeNull();
    expect(edgeDots(pad('p', 4, 4), 2)).toEqual([]);
  });

  it('Delete removes the selected stops, then the whole thing', () => {
    const { editor, hall, drawn } = setup(mover('m', [[4, 4], [8, 4], [8, 8]]));
    editor.openLevel(hall.id);
    editor.setElementSelection(['m']);
    editor.setPointSelection([1]);
    roundTrip(editor, () => runAction('edit.delete', editor, null));
    expect(drawn()).toEqual([mover('m', [[4, 4], [8, 8]])]);
    editor.setPointSelection([]);
    runAction('edit.delete', editor, null);
    expect(drawn()).toEqual([]);
  });

  it('arrow keys nudge the selected stop only', () => {
    const { editor, hall, drawn } = setup(roller('r', [[4, 4], [8, 4]]));
    editor.openLevel(hall.id);
    editor.setElementSelection(['r']);
    editor.setPointSelection([1]);
    runAction('nudge.down', editor, null);
    const [a, b] = (drawn()[0] as RollerElement).path;
    expect(a).toEqual({ x: 4 * T, y: 4 * T });
    expect(b!.y).toBeGreaterThan(4 * T);
  });
});

describe('moving things and their room', () => {
  it('are outside when the middle of any stop is', () => {
    const { room } = setup(mover('in', [[1, 4], [22, 4]]), mover('out', [[4, 4], [26, 4]]), trap('t', 23, 8, 2), pad('p', 4, 2, [0, -9]));
    // The trap door is centred on the wall; a launch may leave the room.
    expect(outsideIds(room())).toEqual(['out']);
  });

  it('go whole to the room that holds where they start', () => {
    const things = [mover('m', [[4, 4], [20, 4]]), roller('r', [[20, 8], [4, 8]]), trap('t', 18, 12), pad('p', 2, 12, [18, -4])];
    const { editor, sheetId, hall, side } = setup(...things);
    const merged = mergeRooms(editor.doc, sheetId, [hall.id, side.id]);
    editor.dispatch(merged!.command);
    expect(editor.doc.sheets[0]!.rooms.flatMap((r) => r.level?.elements ?? []).map((e) => e.id).sort()).toEqual(['m', 'p', 'r', 't']);
    // Split the hall itself: two parts, the right one taken out.
    const two = new Editor(createProject());
    const wide = { ...createRoom(cells(2, 2, 3, 4), two.activeLayerId, 'Wide'), level: { x: 2 * C, y: 2 * C, elements: things } };
    const right = createRoom(cells(5, 2, 3, 4), two.activeLayerId, 'Right').parts[0]!;
    two.dispatch(addRooms(two.activeSheetId, [{ ...wide, parts: [...wide.parts, right] } as Room]));
    const { command } = detachParts(two.doc, two.activeSheetId, wide.id, [right.id])!;
    roundTrip(two, () => two.dispatch(command));
    const sorted = two.doc.sheets[0]!.rooms.map((r) => (r.level?.elements ?? []).map((e) => e.id));
    expect(sorted).toEqual([['m', 'p'], ['r', 't']]);
  });

  it('move with their room, survive the eraser and can be pasted elsewhere', () => {
    const { editor, sheetId, hall, side, drawn } = setup(mover('m', [[4, 4], [8, 4]]), pad('p', 4, 12));
    const was = drawn();
    editor.dispatch(moveRooms(editor.doc, sheetId, new Set([hall.id]), 0, 10 * C));
    expect(drawn()).toEqual(was);
    expect(eraseTerrain(editor.doc, sheetId, hall.id, [{ x: 0, y: 0, width: 24 * T, height: 16 * T }])).toBeNull();
    const copied = parseTerrain(serializeTerrain(was));
    expect(copied).toBeTruthy();
    expect(drawn(side.id)).toEqual([]);
  });

  it('are picked by themselves first, then by their path', () => {
    const { editor, hall } = setup(mover('m', [[4, 4], [12, 4]]), { id: 'g', type: 'block', rects: [{ x: 6 * T, y: 2 * T, width: 4 * T, height: 4 * T }] } as LevelElement);
    editor.openLevel(hall.id);
    const at = (x: number, y: number) => editor.levelIndex.elementAt({ x: x * T, y: y * T }, 3)?.id;
    expect([at(4, 4), at(8, 4), at(8, 5.5), at(4, 8)]).toEqual(['m', 'm', 'g', undefined]);
    // A box picks it where it starts, not by its path.
    expect(editor.levelIndex.elementsTouching({ x: 10 * T, y: 3 * T, width: 4 * T, height: 2 * T })).toEqual([]);
    expect(editor.levelIndex.elementsTouching({ x: 4 * T, y: 3 * T, width: T, height: 2 * T }).map((e) => e.id)).toEqual(['m']);
  });
});

describe('keys and files', () => {
  it('map exports have them as outlines where they start, and only with levels on', () => {
    const { editor } = setup(mover('m', [[4, 4], [12, 4]]), mover('b', [[4, 8], [12, 8]], { height: 2 * T }));
    const opts: ExportOptions = { format: 'svg', area: 'map', themeId: 'classic-draft', grid: false, scale: 1, transparent: false };
    const svg = (levels: boolean) => {
      const r = planExport(editor.doc, editor.activeSheet, opts, { selectionSheet: null, view: null });
      if (!r.ok) throw new Error(r.error);
      return renderSvg(editor.doc, r.plan, opts, { tethers: 'all', levels });
    };
    expect(svg(true)).toContain('id="levels"');
    expect(svg(false)).not.toContain('id="levels"');
  });

  it('M is moving things in a level and the minimap on the map', () => {
    const m = { key: 'm', code: 'KeyM', metaKey: false, ctrlKey: false, altKey: false, shiftKey: false } as KeyboardEvent;
    expect(matchAction(m, DEFAULT_KEYMAP, true, true)).toBe('tool.moving');
    expect(matchAction(m, DEFAULT_KEYMAP, true, false)).toBe('view.minimap');
  });

  it('a version 9 world opens unchanged but for its number and a camera size', () => {
    const file = (name: string) => readFileSync(new URL(`../fixtures/${name}.omnia.json`, import.meta.url), 'utf8');
    expect(JSON.parse(JSON.stringify(parseProject(file('v9-surfaces'))))).toEqual(upgraded(file('v9-surfaces')));
    expect(JSON.parse(JSON.stringify(parseProject(file('v10-moving'))))).toEqual(upgraded(file('v10-moving')));
  });

  it('unknown fields on a thing and its stops survive an edit', () => {
    const doc = parseProject(readFileSync(new URL('../fixtures/v10-moving.omnia.json', import.meta.url), 'utf8'));
    const editor = new Editor(doc);
    const room = doc.sheets[0]!.rooms.find((r) => r.level?.elements.some((e) => e.id === 'mv-lift'))!;
    editor.dispatch(moveElements(doc, editor.activeSheetId, room.id, new Set(['mv-lift']), 8, 8));
    const lift = editor.doc.sheets[0]!.rooms.find((r) => r.id === room.id)!.level!.elements.find((e) => e.id === 'mv-lift')!;
    expect(lift).toMatchObject({ speed: 3, path: [{ x: 28, y: 48 }, { x: 28, y: 24, pause: 2 }, { x: 52, y: 24 }] });
  });
});

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { addElements, eraseTerrain, flipShapes, moveElements, outsideIds, replaceElement, updateMarkup } from '../../src/commands/levels';
import { detachParts, mergeRooms } from '../../src/commands/parts';
import { addRooms } from '../../src/commands/rooms';
import { runAction } from '../../src/editor/actions';
import { Editor } from '../../src/editor/editor';
import { deleteBeat, placeTerrain } from '../../src/editor/levelActions';
import { flattenLine, lineFromStroke, nearestAlong, pointAlong } from '../../src/geometry/lines';
import { edgeDots, hitPoint } from '../../src/geometry/pointHandles';
import { onlyLevelsDiffer } from '../../src/geometry/syncLevels';
import { DEFAULT_KEYMAP, matchAction } from '../../src/input/keymap';
import { arcBetween, arcText, beatPlace, beatsOf, calloutBox, markupLine, routeKind } from '../../src/model/markup';
import { canRound, isSound, withMovedPoints, withNewPoint, withoutPoints, withRounded } from '../../src/model/points';
import { createProject } from '../../src/model/project';
import { createRoom } from '../../src/model/rooms';
import { elementBounds, elementCentre, isKnown } from '../../src/model/terrain';
import type { ArcElement, CalloutElement, LevelElement, Rect, Room, RouteElement, RouteKind, ShapePoint, Vec } from '../../src/model/types';
import { parseProject, serializeProject } from '../../src/storage/serialize';

const C = 32;
const T = 8;
const cells = (x: number, y: number, w: number, h: number): Rect => ({ x: x * C, y: y * C, width: w * C, height: h * C });
const at = (x: number, y: number): Vec => ({ x: x * T, y: y * T });
const arc = (id: string, from: Vec, to: Vec): ArcElement => ({ id, type: 'arc', ...arcBetween(from, to, T) });
const route = (id: string, points: [number, number, 1?][], beats: number[] = [], kind: RouteKind = 'intended'): RouteElement => ({
  id,
  type: 'route',
  kind,
  name: '',
  points: points.map(([x, y, s]): ShapePoint => ({ x: x * T, y: y * T, ...(s && { smooth: true as const }) })),
  beats: beats.map((b, i) => ({ id: `${id}-${i}`, at: b, text: `beat ${i}` })),
});
const callout = (id: string, spot: Vec, to: Vec, text = 'Look here', more: Partial<CalloutElement> = {}): CalloutElement => ({ id, type: 'callout', ...spot, to, text, size: 4.8, ...more });
const numbers = (e: RouteElement) => beatsOf(e).map((b) => b.id);
const near = (a: Vec, b: Vec, by = 0.75) => expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(by);

/** A hall of 24 × 16 tiles (6 × 4 cells at 2,2), with a side room on its right. */
function setup(...elements: LevelElement[]) {
  const editor = new Editor(createProject());
  const sheetId = editor.activeSheetId;
  const hall = createRoom(cells(2, 2, 6, 4), editor.activeLayerId, 'Hall');
  const side = createRoom(cells(8, 2, 4, 4), editor.activeLayerId, 'Side');
  editor.dispatch(addRooms(sheetId, [hall, side]));
  if (elements.length) editor.dispatch(addElements(editor.doc, sheetId, hall.id, elements, 'Draw'));
  const room = (id = hall.id): Room => editor.doc.sheets[0]!.rooms.find((r) => r.id === id)!;
  const drawn = (id = hall.id): any[] => [...(room(id).level?.elements ?? [])];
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

describe('jump arcs', () => {
  it('rise above the higher end, lean toward it, and go through all three points', () => {
    const flat = arc('a', at(2, 10), at(8, 10));
    expect(flat.top).toEqual(at(5, 8));
    const up = arc('a', at(2, 10), at(8, 6));
    expect(up.top.y).toBe(4 * T);
    expect(up.top.x).toBeGreaterThan(5 * T);
    const line = markupLine(up);
    expect(line[0]).toEqual(up.from);
    expect(line.at(-1)).toEqual(up.to);
    expect(Math.min(...line.map((p) => p.y))).toBeCloseTo(up.top.y, 6);
  });

  it('say how far and how high in tiles', () => {
    expect(arcText(arc('a', at(2, 10), at(8, 10)), T)).toBe('6 across, 2 up');
    expect(arcText({ ...arc('a', at(8, 4), at(2, 10)), top: at(8, 4) }, T)).toBe('6 across, 6 down');
  });

  it('keep their height and lean when an end moves, and the top moves alone', () => {
    const a = arc('a', at(2, 10), at(8, 10));
    const end = withMovedPoints(a, new Set([2]), 4 * T, 0) as ArcElement;
    expect([end.from, end.top, end.to]).toEqual([at(2, 10), at(7, 8), at(12, 10)]);
    const top = withMovedPoints(a, new Set([1]), T, -2 * T) as ArcElement;
    expect([top.from, top.top, top.to]).toEqual([at(2, 10), at(6, 6), at(8, 10)]);
    const all = withMovedPoints(a, new Set([0, 1, 2]), T, T) as ArcElement;
    expect([all.from, all.top, all.to]).toEqual([at(3, 11), at(6, 9), at(9, 11)]);
    expect(withoutPoints(a, new Set([1]))).toBeNull();
    expect(edgeDots(a, 4)).toEqual([]);
    expect(isSound({ ...a, to: a.from, top: a.from }, a)).toBe(false);
  });
});

describe('lines', () => {
  it('go through their points, and a place along one is found again', () => {
    const { points } = route('r', [[0, 0], [6, 3, 1], [12, 0, 1], [18, 6]]);
    points.forEach((p, i) => near(pointAlong(points, i), p, 1e-9));
    for (const place of [0.3, 1.5, 2.8]) {
      const hit = nearestAlong(points, pointAlong(points, place));
      expect(hit.distance).toBeLessThan(0.1);
      expect(hit.at).toBeCloseTo(place, 1);
    }
    expect(nearestAlong(points, at(-5, 0)).at).toBe(0);
    expect(nearestAlong(points, at(40, 6)).at).toBe(3);
  });

  it('a stroke becomes a few points that stay close to it, sharp at a corner', () => {
    const wave = Array.from({ length: 200 }, (_, i) => ({ x: i, y: 20 * Math.sin(i / 25) }));
    const points = lineFromStroke(wave, 1);
    expect(points.length).toBeLessThan(12);
    expect([points[0], points.at(-1)]).toEqual([wave[0], wave.at(-1)]);
    for (const p of wave) expect(nearestAlong(points, p).distance).toBeLessThan(5);
    const corner = [...Array.from({ length: 60 }, (_, i) => ({ x: i, y: 0 })), ...Array.from({ length: 60 }, (_, i) => ({ x: 60, y: i }))];
    const bent = lineFromStroke(corner, 1);
    expect(bent).toHaveLength(3);
    near(bent[1]!, { x: 60, y: 0 }, 4);
    expect(bent[1]!.smooth).toBeUndefined();
    expect(lineFromStroke([{ x: 0, y: 0 }, { x: 50, y: 0 }], 1)).toHaveLength(2);
  });
});

describe('routes and beats', () => {
  it('beats number themselves along the route, however they were added', () => {
    const r = route('r', [[0, 0], [10, 0], [20, 0]], [1.5, 0.2, 0.9]);
    expect(numbers(r)).toEqual(['r-1', 'r-2', 'r-0']);
    near(beatPlace(r, r.beats[0]!), at(15, 0));
  });

  it('reversing keeps beats where they are and counts from the other end', () => {
    const { editor, sheetId, hall, drawn } = setup(route('r', [[2, 4], [10, 4, 1], [20, 8]], [0.5, 1.5]));
    const was = drawn()[0];
    roundTrip(editor, () => editor.dispatch(flipShapes(editor.doc, sheetId, hall.id, new Set(['r']))));
    const now = drawn()[0];
    expect(now.points[0]).toEqual({ x: 20 * T, y: 8 * T });
    expect(numbers(now)).toEqual(['r-1', 'r-0']);
    was.beats.forEach((b: any, i: number) => near(beatPlace(now, now.beats[i]), beatPlace(was, b)));
  });

  it('adding, moving and deleting points keeps the beats in order and close to where they were', () => {
    const r = route('r', [[0, 0], [10, 0], [20, 0], [30, 0]], [0.5, 1.5, 2.5]);
    const more = withNewPoint(r, 1, at(15, 0)) as RouteElement;
    expect(more.points).toHaveLength(5);
    expect(more.points[2]!.smooth).toBe(true);
    r.beats.forEach((b, i) => near(beatPlace(more, more.beats[i]!), beatPlace(r, b)));
    const fewer = withoutPoints(r, new Set([1])) as RouteElement;
    r.beats.forEach((b, i) => near(beatPlace(fewer, fewer.beats[i]!), beatPlace(r, b)));
    // Without its ends, beats past them move to the new ends.
    const middle = withoutPoints(r, new Set([0, 3])) as RouteElement;
    expect(middle.points).toHaveLength(2);
    expect(middle.beats.map((b) => b.at)).toEqual([0, 0.5, 1]);
    expect(withoutPoints(r, new Set([0, 1, 2]))).toBeNull();
    const moved = withMovedPoints(r, new Set([1]), 0, 5 * T) as RouteElement;
    expect(numbers(moved)).toEqual(['r-0', 'r-1', 'r-2']);
    expect(moved.beats).toEqual(r.beats);
  });

  it('points can be rounded or sharp, but the ends stay sharp', () => {
    const r = route('r', [[0, 0], [10, 5], [20, 0]]);
    expect(canRound(r)).toBe(true);
    const round = withRounded(r, new Set(), true) as RouteElement;
    expect(round.points.map((p) => !!p.smooth)).toEqual([false, true, false]);
    expect((withRounded(round, new Set([1]), false) as RouteElement).points).toEqual(r.points);
    expect(flattenLine(round.points).length).toBeGreaterThan(3);
    expect(hitPoint(r, at(5, 2.5), 4)).toMatchObject({ kind: 'edge', index: 0 });
  });

  it('a beat is selected, deleted and forgotten with its route', () => {
    const { editor, hall, drawn } = setup(route('r', [[2, 4], [20, 4]], [0.2, 0.5, 0.8]));
    editor.openLevel(hall.id);
    editor.setElementSelection(['r']);
    editor.selectBeat('r-1');
    expect(editor.selectedBeat?.beat.at).toBe(0.5);
    roundTrip(editor, () => deleteBeat(editor));
    expect(numbers(drawn()[0])).toEqual(['r-0', 'r-2']);
    expect(editor.selectedBeat).toBeNull();
    editor.selectBeat('r-0');
    editor.setPointSelection([1]);
    expect(editor.selectedBeat).toBeNull();
    editor.selectBeat('r-0');
    expect(editor.pointSelection.size).toBe(0);
    runAction('edit.delete', editor, null);
    expect(numbers(drawn()[0])).toEqual(['r-2']);
    // With no beat selected, Delete takes the whole route.
    runAction('edit.delete', editor, null);
    expect(drawn()).toEqual([]);
  });

  it('1 to 3 change the kind of selected routes', () => {
    const { editor, hall, drawn } = setup(route('r', [[2, 4], [20, 4]]));
    editor.openLevel(hall.id);
    editor.setElementSelection(['r']);
    roundTrip(editor, () => runAction('ground.type3', editor, null));
    expect(drawn()[0].kind).toBe('return');
    const depth = editor.undoDepth;
    runAction('ground.type5', editor, null);
    expect(editor.undoDepth).toBe(depth);
    expect(routeKind({ ...drawn()[0], kind: 'speedrun' })).toBe('intended');
  });
});

describe('callouts', () => {
  it('their text wraps, and the box faces the spot', () => {
    const right = calloutBox(callout('c', at(4, 4), at(10, 3)));
    expect(right.x).toBe(10 * T);
    const above = calloutBox(callout('c', at(4, 10), at(5, 4)));
    expect(above.y + above.height).toBe(4 * T);
    const long = calloutBox(callout('c', at(4, 4), at(10, 3), 'The player should see the exit here before they can reach it'));
    expect(long.lines.length).toBeGreaterThan(1);
    expect(long.width).toBeLessThan(4.8 * 17);
    const idea = calloutBox(callout('c', at(4, 4), at(10, 3), 'Look here', { idea: true }));
    expect(idea.height).toBeGreaterThan(right.height);
  });

  it('either end moves by itself', () => {
    const c = callout('c', at(4, 4), at(10, 3));
    expect(withMovedPoints(c, new Set([0]), T, 0)).toMatchObject({ x: 5 * T, y: 4 * T, to: at(10, 3) });
    expect(withMovedPoints(c, new Set([1]), T, 0)).toMatchObject({ x: 4 * T, y: 4 * T, to: at(11, 3) });
  });
});

describe('what follows an edit', () => {
  it('only a change to levels alone skips doors and icons', () => {
    const { editor, room, hall } = setup(route('r', [[2, 4], [20, 4]]));
    const { rooms } = editor.doc.sheets[0]!;
    const drawnIn = rooms.map((r) => (r.id === hall.id ? { ...r, level: null } : r));
    expect(onlyLevelsDiffer(rooms, drawnIn)).toBe(true);
    expect(onlyLevelsDiffer(rooms, rooms.map((r) => (r.id === hall.id ? { ...r, parts: [...r.parts] } : r)))).toBe(false);
    expect(onlyLevelsDiffer(rooms, [...rooms].reverse())).toBe(false);
    expect(onlyLevelsDiffer(rooms, rooms.slice(1))).toBe(false);
    expect(onlyLevelsDiffer(rooms, rooms.map((r) => (r.id === hall.id ? ({ ...room(), layerId: 'other' } as Room) : r)))).toBe(false);
  });
});

describe('what is outside, as a level is edited', () => {
  it('is the same as worked out from nothing, whatever is added, moved, deleted or put in another order', () => {
    const { hall } = setup(route('r', [[2, 4], [20, 4]]));
    const box = hall.parts[0] as Rect & (typeof hall.parts)[number];
    let seed = 11;
    const random = (n: number) => (seed = (seed * 16807) % 2147483647) % n;
    let made = 0;
    const piece = (): LevelElement => ({ id: `n${made++}`, type: 'block', rects: [{ x: random(box.width * 2), y: random(box.height), width: T, height: T }] }) as LevelElement;
    let contents = Array.from({ length: 12 }, piece);
    let flagged = 0;
    for (let step = 0; step < 400; step++) {
      const i = random(contents.length + 1);
      const next = [...contents];
      const kind = random(5);
      if (kind === 0) next.splice(i, 0, ...Array.from({ length: 1 + random(3) }, piece));
      else if (kind === 1 && next.length > 4) next.splice(i, 1 + random(3));
      else if (kind === 2) next.reverse();
      else if (i < next.length) next[i] = { ...piece(), id: next[i]!.id };
      contents = next;
      const level = { x: box.x, y: box.y, elements: contents };
      const kept = outsideIds({ ...hall, level });
      expect(kept).toEqual(outsideIds({ ...hall, parts: [...hall.parts], level }));
      flagged += kept.length;
    }
    expect(flagged).toBeGreaterThan(100);
  });
});

describe('markup in rooms', () => {
  const all = () => [arc('a', at(2, 10), at(8, 10)), route('r', [[2, 4], [20, 4]], [0.5]), callout('c', at(4, 4), at(10, 2))];

  it('is known, moves whole, and is one undo step', () => {
    const { editor, sheetId, hall, drawn } = setup(...all());
    expect(drawn().every(isKnown)).toBe(true);
    const boxes = drawn().map((e) => elementBounds(e)!);
    roundTrip(editor, () => editor.dispatch(moveElements(editor.doc, sheetId, hall.id, new Set(['a', 'r', 'c']), T, 2 * T)));
    drawn().forEach((e, i) => expect(elementBounds(e)).toMatchObject({ x: boxes[i]!.x + T, y: boxes[i]!.y + 2 * T }));
  });

  it('is outside only when none of it is inside, and the eraser leaves it alone', () => {
    const { editor, sheetId, hall, room, drawn } = setup(route('through', [[20, 4], [40, 4]]), route('gone', [[30, 4], [40, 4]]), arc('out', at(22, 10), at(30, 10)), callout('far', at(30, 2), at(34, 2)), callout('in', at(20, 2), at(30, 2)));
    expect(outsideIds(room(), drawn(), 16)).toEqual(['gone', 'far']);
    expect(editor.dispatch(eraseTerrain(editor.doc, sheetId, hall.id, [{ x: 0, y: 0, width: 400, height: 400 }]))).toBe(false);
  });

  it('merging and detaching keep each one whole, in the room where it starts', () => {
    const { editor, sheetId, hall, side, drawn } = setup(...all());
    const beat = drawn()[1].beats[0].id;
    const merged = mergeRooms(editor.doc, sheetId, new Set([hall.id, side.id]))!;
    roundTrip(editor, () => editor.dispatch(merged.command));
    expect(drawn(merged.survivorId).map((e) => e.id)).toEqual(['a', 'r', 'c']);
    editor.dispatch(moveElements(editor.doc, sheetId, merged.survivorId, new Set(['a']), 26 * T, 0));
    const parts = editor.doc.sheets[0]!.rooms[0]!.parts;
    const result = detachParts(editor.doc, sheetId, merged.survivorId, new Set([parts[1]!.id]))!;
    roundTrip(editor, () => editor.dispatch(result.command));
    const [stay, went] = [drawn(merged.survivorId), drawn(result.newRoomId)];
    expect(stay.map((e) => e.type)).toEqual(['route', 'callout']);
    expect(went.map((e) => e.type)).toEqual(['arc']);
    expect(stay[0].beats[0].id).toBe(beat);
  });

  it('copies get ids of their own, beats too, and start inside the room', () => {
    const { editor, hall, drawn } = setup(route('r', [[20, 4], [40, 4]], [0.5]));
    editor.openLevel(hall.id);
    roundTrip(editor, () => placeTerrain(editor, drawn(), 1, 'Duplicate'));
    const [was, copy] = drawn();
    expect(copy.points[0]).toEqual({ x: 21 * T, y: 5 * T });
    expect(copy.id).not.toBe(was.id);
    expect(copy.beats[0].id).not.toBe(was.beats[0].id);
    expect(elementCentre(copy)).toEqual({ x: 21 * T, y: 5 * T });
  });

  it('is picked by its line or its text, and not at all while hidden', () => {
    const { editor, hall } = setup(...all(), { id: 'g', type: 'block', rects: [{ x: 0, y: 0, width: 24 * T, height: 16 * T }] } as LevelElement);
    editor.openLevel(hall.id);
    const pick = (x: number, y: number) => editor.levelIndex.elementAt(at(x, y), 3)?.id;
    expect([pick(2, 10), pick(15, 4), pick(10.5, 2), pick(7, 3), pick(20, 12)]).toEqual(['a', 'r', 'c', 'c', 'g']);
    expect(editor.levelIndex.elementsTouching({ x: 14 * T, y: 3 * T, width: T, height: 2 * T }).map((e) => e.id)).toEqual(['r', 'g']);
    expect(editor.levelIndex.beatAt(at(11, 4), 4)?.beat.id).toBe('r-0');
    editor.levelIndex.markup = false;
    expect([pick(2, 10), pick(15, 4), pick(10.5, 2)]).toEqual(['g', 'g', 'g']);
    expect(editor.levelIndex.pickable).toEqual(['g']);
    expect(editor.levelIndex.beatAt(at(11, 4), 4)).toBeNull();
  });
});

describe('keys and files', () => {
  const file = (name: string) => readFileSync(new URL(`../fixtures/${name}.omnia.json`, import.meta.url), 'utf8');

  it('R and T are Route and Callout in a level, Room and Text on the map', () => {
    const key = (k: string) => ({ key: k, code: `Key${k.toUpperCase()}`, metaKey: false, ctrlKey: false, altKey: false, shiftKey: false }) as KeyboardEvent;
    const both = (k: string) => [matchAction(key(k), DEFAULT_KEYMAP, true, true), matchAction(key(k), DEFAULT_KEYMAP, true, false)];
    expect(both('r')).toEqual(['tool.route', 'tool.room']);
    expect(both('t')).toEqual(['tool.callout', 'tool.text']);
    expect(both('j')[0]).toBe('tool.arc');
    expect(both('h')[0]).toBe('view.markup');
  });

  it('a version 10 world opens unchanged but for its number', () => {
    expect(JSON.parse(JSON.stringify(parseProject(file('v10-moving'))))).toEqual({ ...JSON.parse(file('v10-moving')), schemaVersion: 11 });
    expect(JSON.parse(JSON.stringify(parseProject(file('v11-markup'))))).toEqual(JSON.parse(file('v11-markup')));
  });

  it('unknown fields on markup, its points and its beats survive edits', () => {
    const editor = new Editor(parseProject(file('v11-markup')));
    const room = editor.doc.sheets[0]!.rooms.find((r) => r.level?.elements.some((e) => e.id === 'mk-arc'))!;
    const ids = new Set(['mk-arc', 'mk-route']);
    editor.dispatch(moveElements(editor.doc, editor.activeSheetId, room.id, ids, 8, 0));
    editor.dispatch(flipShapes(editor.doc, editor.activeSheetId, room.id, ids));
    editor.dispatch(updateMarkup(editor.doc, editor.activeSheetId, room.id, ids, (e) => (e.type === 'route' ? { ...e, name: 'New' } : e), 'Name route'));
    const get = (id: string): any => editor.doc.sheets[0]!.rooms.find((r) => r.id === room.id)!.level!.elements.find((e) => e.id === id);
    editor.dispatch(replaceElement(editor.doc, editor.activeSheetId, room.id, withNewPoint(get('mk-route'), 0, { x: 70, y: 80 }), 'Add point'));
    expect(get('mk-arc')).toMatchObject({ airtime: 1.5, from: { x: 72, y: 64 } });
    expect(get('mk-route').points.find((p: any) => p.wait)).toMatchObject({ x: 56, y: 72, wait: 2 });
    expect(beatsOf(get('mk-route')).map((b: any) => [b.id, b.mood])).toEqual([['mk-b2', undefined], ['mk-b1', 'tense']]);
  });

  it('markup that is not well formed is kept but left alone', () => {
    const odd = [{ id: 'x', type: 'route', points: [{ x: 1, y: 1 }], beats: [] }, { id: 'y', type: 'arc', from: { x: 1 } }, { id: 'z', type: 'callout', x: 3, y: 3 }] as unknown as LevelElement[];
    const { editor, hall, drawn } = setup(...odd);
    expect(drawn().some(isKnown)).toBe(false);
    editor.openLevel(hall.id);
    expect(editor.levelIndex.pickable).toEqual([]);
    expect(parseProject(serializeProject(editor.doc))).toEqual(editor.doc);
  });
});

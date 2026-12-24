import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { addElements, outsideIds, setElements } from '../../src/commands/levels';
import { addRooms } from '../../src/commands/rooms';
import { runAction } from '../../src/editor/actions';
import { Editor, ERASER_SIZES } from '../../src/editor/editor';
import { setRounded } from '../../src/editor/levelActions';
import { edgeCurves, flattenRing, shapeRings } from '../../src/geometry/curves';
import { cutGround, RoundErase, trimGround } from '../../src/geometry/cutShapes';
import { groundFromStroke } from '../../src/geometry/freehand';
import { sharedArea } from '../../src/geometry/levelTerrain';
import { edgeDots, hitPoint } from '../../src/geometry/pointHandles';
import { areaContains, isSimplePolygon, polygonArea } from '../../src/geometry/polygon';
import { uncross } from '../../src/geometry/polygonOps';
import { shapesFromStroke } from '../../src/geometry/tidy';
import { createProject } from '../../src/model/project';
import { createRoom } from '../../src/model/rooms';
import { allPoints, elementBounds, flipShape, insertPoint, isProperShape, isShape, isSlope, removePoints, roundPoints, translateElement } from '../../src/model/terrain';
import type { BlockElement, LevelElement, PlatformElement, ShapeElement, ShapePoint, Vec } from '../../src/model/types';
import { parseProject, serializeProject } from '../../src/storage/serialize';

const pts = (...list: [number, number][]): Vec[] => list.map(([x, y]) => ({ x, y }));
const shape = (points: ShapePoint[], holes?: ShapePoint[][]): ShapeElement => ({ id: 's', type: 'shape', points, ...(holes && { holes }) });
const block = (x: number, y: number, width: number, height: number): BlockElement => ({ id: 'b', type: 'block', rects: [{ x, y, width, height }] });
const all = { x: -1000, y: -1000, width: 4000, height: 4000 };
const area = (e: LevelElement) => (isShape(e) ? sharedArea(shapeRings(e), all) : (e as BlockElement).rects.reduce((s, r) => s + r.width * r.height, 0));
const total = (list: readonly LevelElement[]) => list.reduce((s, e) => s + area(e), 0);
const circle = (cx: number, cy: number, r: number, n = 200): Vec[] => Array.from({ length: n }, (_, i) => ({ x: cx + r * Math.cos((i / n) * 2 * Math.PI), y: cy + r * Math.sin((i / n) * 2 * Math.PI) }));
/** A hand-drawn line through some corners, with a sample every 2 px and a small wobble. */
const hand = (corners: Vec[], wobble = 0.3): Vec[] =>
  corners.slice(0, -1).flatMap((a, i) => {
    const b = corners[i + 1]!;
    const n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 2);
    return Array.from({ length: n }, (_, k) => ({ x: a.x + ((b.x - a.x) * k) / n + Math.sin(k * 2.1 + i) * wobble, y: a.y + ((b.y - a.y) * k) / n + Math.cos(k * 1.7 + i) * wobble }));
  });
const round = (points: Vec[]): ShapePoint[] => points.map((p) => ({ ...p, smooth: true }));

describe('rounded points', () => {
  it('leave straight edges alone, and four of them make a circle', () => {
    const square = pts([0, 0], [100, 0], [100, 100], [0, 100]);
    expect(edgeCurves(square)).toEqual([null, null, null, null]);
    expect(flattenRing(square)).toBe(square);
    const disc = flattenRing(round(square));
    const r = 50 * Math.SQRT2;
    for (const p of disc) expect(Math.abs(Math.hypot(p.x - 50, p.y - 50) - r)).toBeLessThan(0.1);
  });

  it('do not bow a long wall when one end of it is rounded', () => {
    const [corner, ...rest] = pts([0, 0], [400, 0], [400, 40], [0, 40]);
    const b = elementBounds(shape([{ ...corner!, smooth: true }, ...rest]))!;
    expect(b.y).toBeGreaterThan(-20);
    expect(b.x).toBeGreaterThan(-20);
  });

  it('a flat top runs on into a round end, without bulging past it', () => {
    const [a, b, c, d, e] = pts([0, 0], [60, 0], [90, 20], [60, 40], [0, 40]);
    const box = elementBounds(shape([a!, b!, { ...c!, smooth: true }, d!, e!]))!;
    expect(box.y).toBeGreaterThan(-1e-6);
    expect(box.y + box.height).toBeLessThan(40 + 1e-6);
    expect(box.x + box.width).toBeLessThan(92);
  });

  it('count in the box, the inside and the copies of a shape', () => {
    const disc = shape(round(pts([0, 0], [100, 0], [100, 100], [0, 100])));
    expect(elementBounds(disc)!.width).toBeCloseTo(100 * Math.SQRT2, 0);
    expect(areaContains(shapeRings(disc), { x: 50, y: -15 })).toBe(true);
    expect(area(translateElement(disc, 30, 7))).toBeCloseTo(area(disc), 5);
    expect(area(flipShape(disc))).toBeCloseTo(area(disc), 5);
    expect(isSlope(shape(pts([0, 0], [9, 0], [0, 9])))).toBe(true);
    expect(isSlope(shape(round(pts([0, 0], [9, 0], [0, 9]))))).toBe(false);
  });

  it('a new point on a curve is rounded, on a straight edge sharp; dots sit on the line', () => {
    const [a, b, c, d] = pts([0, 0], [100, 0], [100, 100], [0, 100]);
    const e = shape([a!, { ...b!, smooth: true }, c!, d!]);
    expect(insertPoint(e, 0, { x: 50, y: -10 }).points[1]).toEqual({ x: 50, y: -10, smooth: true });
    expect(insertPoint(e, 2, { x: 50, y: 100 }).points[3]).toEqual({ x: 50, y: 100 });
    const dots = edgeDots(e, 1);
    expect(dots[2]).toMatchObject({ x: 50, y: 100, index: 2 });
    expect(dots[0]!.y).toBeLessThan(-5);
    expect(hitPoint(e, dots[0]!, 1)).toMatchObject({ kind: 'edge', index: 0 });
    expect(hitPoint(e, { x: 101, y: 1 }, 1)).toMatchObject({ kind: 'point', index: 1 });
  });

  it('points of holes are numbered after the outside; a hole left with two points is filled in', () => {
    const e = shape(pts([0, 0], [100, 0], [100, 100], [0, 100]), [pts([20, 20], [20, 60], [60, 20])]);
    expect(allPoints(e)).toHaveLength(7);
    expect(area(e)).toBe(10000 - 800);
    expect(hitPoint(e, { x: 20, y: 60 }, 1)).toMatchObject({ kind: 'point', index: 5 });
    expect(insertPoint(e, 6, { x: 40, y: 25 }).holes![0]).toHaveLength(4);
    expect(removePoints(e, new Set([5]))).not.toHaveProperty('holes');
    expect(removePoints(e, new Set([0, 1]))).toBeNull();
    expect(isProperShape(e)).toBe(true);
    expect(isProperShape(roundPoints(e, new Set([6]), true))).toBe(true);
    expect(isProperShape(shape(e.points, [pts([20, 20], [20, 60], [160, 20])]))).toBe(false);
  });
});

describe('drawing by hand', () => {
  const one = (stroke: Vec[], px = 1) => {
    const made = shapesFromStroke(stroke, px);
    expect(made).toHaveLength(1);
    return made[0]!;
  };

  it('a circle becomes a few rounded points, a box four sharp ones', () => {
    const disc = one(hand([...circle(100, 100, 50, 60), { x: 150, y: 100 }]));
    expect(disc.length).toBeLessThanOrEqual(8);
    expect(disc.every((p) => p.smooth)).toBe(true);
    expect(area(shape(disc)) / (Math.PI * 2500)).toBeCloseTo(1, 1);
    const box = one(hand(pts([0, 0], [100, 0], [100, 80], [0, 80], [0, 2])));
    expect(box.length).toBe(4);
    expect(box.some((p) => p.smooth)).toBe(false);
  });

  it('a ledge with one round end keeps its corners sharp', () => {
    const end = Array.from({ length: 30 }, (_, i) => ({ x: 200 + 30 * Math.sin((i / 29) * Math.PI), y: 30 - 30 * Math.cos((i / 29) * Math.PI) }));
    const made = one(hand([...pts([0, 0]), ...end, ...pts([0, 60], [0, 2])]));
    expect(made.length).toBeLessThanOrEqual(10);
    const sharp = made.filter((p) => !p.smooth);
    for (const c of pts([0, 0], [0, 60])) expect(Math.min(...sharp.map((p) => Math.hypot(p.x - c.x, p.y - c.y)))).toBeLessThan(5);
  });

  it('drawing twice as far away gives the same shape, twice as large', () => {
    const stroke = hand([...circle(0, 0, 50, 60), { x: 50, y: 0 }]);
    const far = one(stroke.map((p) => ({ x: p.x * 2, y: p.y * 2 })), 2);
    expect(far).toHaveLength(one(stroke).length);
  });

  it('a loop is filled, a crossing makes two pieces, and a click or a line makes nothing', () => {
    // Round once and a bit more, so the end overlaps the start.
    expect(one(hand([...circle(0, 0, 50, 60), ...circle(0, 0, 44, 60).slice(0, 12)])).length).toBeGreaterThan(3);
    expect(shapesFromStroke(hand(pts([0, 0], [100, 100], [100, 0], [0, 100], [0, 2])), 1)).toHaveLength(2);
    expect(shapesFromStroke(pts([5, 5]), 1)).toEqual([]);
    expect(shapesFromStroke(hand(pts([0, 0], [100, 0], [0, 0]), 0), 1)).toEqual([]);
  });

  it('any scribble gives proper shapes', () => {
    let seed = 7;
    const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    for (let i = 0; i < 40; i++) {
      const corners = Array.from({ length: 4 + Math.floor(rnd() * 8) }, () => ({ x: rnd() * 300, y: rnd() * 200 }));
      for (const points of shapesFromStroke(hand(corners), 1)) expect(isProperShape(shape(points))).toBe(true);
    }
  });

  it('ground is trimmed to the room, and says why when nothing is left', () => {
    const parts = [{ id: 'p', type: 'rect' as const, x: 100, y: 100, width: 200, height: 100 }];
    const at = { x: 100, y: 100 };
    const made = groundFromStroke(parts, at, circle(0, 50, 40), 1) as ShapeElement[];
    expect(made).toHaveLength(1);
    expect(total(made) / ((Math.PI * 1600) / 2)).toBeCloseTo(1, 1);
    expect(elementBounds(made[0]!)!.x).toBeCloseTo(0, 5);
    expect(groundFromStroke(parts, at, circle(-200, 50, 40), 1)).toBe('outside');
    expect(groundFromStroke(parts, at, pts([5, 5]), 1)).toBe('small');
    const whole = groundFromStroke(parts, at, circle(100, 50, 40), 1) as ShapeElement[];
    expect(whole[0]!.points.every((p) => p.smooth)).toBe(true);
  });

  it('trimmed ground is never flagged as outside, however shallow it meets the wall', () => {
    const room = createRoom({ x: 0, y: 0, width: 320, height: 160 }, 'layer', 'Hall');
    for (let i = 0; i < 30; i++) {
      const made = groundFromStroke(room.parts, { x: 0, y: 0 }, circle(20 + i * 9, -8 + i * 6, 25 + i), 1);
      if (typeof made === 'string') continue;
      expect(outsideIds({ ...room, level: { x: 0, y: 0, elements: made } })).toEqual([]);
    }
  });
});

describe('cutting curved ground', () => {
  const disc = shape(round(pts([0, 0], [100, 0], [100, 100], [0, 100])));

  it('box cuts give back the same area, with corners at the cut and few points', () => {
    const [left] = cutGround(disc, [{ x: 50, y: -100, width: 300, height: 300 }])!;
    expect(area(left!) / (area(disc) / 2)).toBeCloseTo(1, 2);
    expect(left!.points.length).toBeLessThanOrEqual(8);
    expect(left!.points.filter((p) => !p.smooth)).toHaveLength(2);
    const [right] = trimGround(disc, [{ x: 50, y: -100, width: 300, height: 300 }])!;
    expect(area(left!) + area(right!)).toBeCloseTo(area(disc), -1);
  });

  it('a cut in the middle leaves a hole; straight ground stays exact', () => {
    const e = { ...shape(pts([0, 0], [96, 0], [96, 64], [0, 64])), later: 'kept' } as ShapeElement;
    const [out, ...more] = cutGround(e, [{ x: 32, y: 16, width: 16, height: 16 }])!;
    expect(more).toEqual([]);
    expect(out).toMatchObject({ id: 's', later: 'kept' });
    expect(out!.holes).toHaveLength(1);
    expect(area(out!)).toBe(96 * 64 - 256);
    expect(out!.points).toHaveLength(4);
  });
});

describe('the round eraser', () => {
  const drag = (elements: LevelElement[], radius: number, ...path: Vec[]) => {
    const erase = new RoundErase(elements, radius);
    path.forEach((p) => erase.to(p));
    expect(erase.failed).toBe(false);
    return erase;
  };

  it('one dab in a block leaves a round hole; a drag right through leaves two pieces', () => {
    const [ring] = drag([block(0, 0, 200, 100)], 10, { x: 100, y: 50 }).finish() as ShapeElement[];
    expect(ring!.type).toBe('shape');
    expect(ring!).not.toHaveProperty('rects');
    expect(ring!.holes![0]!.length).toBeLessThanOrEqual(6);
    expect(area(ring!)).toBeCloseTo(20000 - Math.PI * 100, -1);
    const two = drag([block(0, 0, 200, 100)], 10, { x: 100, y: -20 }, { x: 100, y: 120 }).finish();
    expect(two).toHaveLength(2);
    expect(two[0]!.id).toBe('b');
    expect(new Set(two.map((e) => e.id)).size).toBe(2);
    expect(total(two)).toBeCloseTo(18000, -1);
  });

  it('what it shows while dragging is what it leaves', () => {
    const erase = drag([block(0, 0, 200, 100)], 8, ...hand(pts([-20, 30], [80, 60], [120, 20], [190, 90])));
    const live = erase.live;
    const done = erase.finish();
    expect(done.map((e) => e.id)).toEqual(live.map((e) => e.id));
    expect(Math.abs(total(done) - total(live))).toBeLessThan(60);
    const count = (list: readonly LevelElement[]) => list.filter(isShape).reduce((n, e) => n + allPoints(e).length, 0);
    expect(count(done)).toBeLessThan(count(live) / 3);
    for (const e of done) expect(isProperShape(e as ShapeElement)).toBe(true);
  });

  it('shortens platforms, leaves what it does not reach untouched, and nothing at all is no edit', () => {
    const far = block(400, 0, 50, 50);
    const later = { id: 'x', type: 'spinner' } as LevelElement;
    const platform: PlatformElement = { id: 'p', type: 'platform', x: 0, y: 50, width: 100 };
    const out = drag([later, far, platform], 10, { x: 50, y: 50 }).finish();
    expect(out.slice(0, 2)).toEqual([later, far]);
    expect(out[1]).toBe(far);
    expect((out.slice(2) as PlatformElement[]).map((e) => [Math.round(e.x), Math.round(e.width)])).toEqual([[0, 40], [60, 40]]);
    const list = [far, platform];
    const none = drag(list, 10, { x: 200, y: 200 });
    expect(none.live).toBe(list);
    expect(none.finish()).toBe(list);
  });

  it('many random drags never lose ground they did not pass, and never fail', () => {
    let seed = 3;
    const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    for (let i = 0; i < 25; i++) {
      const start: LevelElement[] = [block(0, 0, 200, 100), { ...shape(round(circle(260, 50, 45, 7))), id: 'c' }];
      let last = start as readonly LevelElement[];
      for (let k = 0; k < 3; k++) {
        const r = 4 + rnd() * 10;
        const path = Array.from({ length: 6 }, () => ({ x: rnd() * 320, y: rnd() * 100 }));
        const length = path.slice(1).reduce((s, p, j) => s + Math.hypot(p.x - path[j]!.x, p.y - path[j]!.y), 0);
        const next = drag([...last], r, ...path).finish();
        expect(total(last) - total(next)).toBeLessThan(length * 2 * r + Math.PI * r * r + 40);
        for (const e of next) if (isShape(e)) for (const ring of shapeRings(e)) expect(isSimplePolygon(ring)).toBe(true);
        last = next;
      }
    }
  });
});

describe('freehand in the editor', () => {
  function setup(...elements: LevelElement[]) {
    const editor = new Editor(createProject());
    const sheetId = editor.activeSheetId;
    const room = createRoom({ x: 0, y: 0, width: 320, height: 160 }, editor.activeLayerId, 'Hall');
    editor.dispatch(addRooms(sheetId, [room]));
    editor.dispatch(addElements(editor.doc, sheetId, room.id, elements, 'Draw'));
    editor.openLevel(room.id);
    return { editor, sheetId, roomId: room.id, drawn: () => editor.doc.sheets[0]!.rooms[0]!.level?.elements ?? [] };
  }

  it('Shift+G switches tiles and freehand in a level without an edit, and still switches snapping on the map', () => {
    const { editor } = setup();
    const { undoDepth } = editor;
    const { mode } = editor.doc.settings.grid;
    runAction('grid.toggleSnap', editor, null);
    expect([editor.freehand, editor.undoDepth, editor.doc.settings.grid.mode]).toEqual([true, undoDepth, mode]);
    editor.exitContext();
    runAction('grid.toggleSnap', editor, null);
    expect(editor.freehand).toBe(true);
    expect(editor.doc.settings.grid.mode).not.toBe(mode);
  });

  it('the eraser size stays within its limits', () => {
    const { editor } = setup();
    editor.eraserSize = 99;
    expect(editor.eraserSize).toBe(ERASER_SIZES.max);
    editor.eraserSize = 0;
    expect(editor.eraserSize).toBe(ERASER_SIZES.min);
  });

  it('points are rounded and sharpened, some or all, each as one undo step', () => {
    const { editor, drawn } = setup(shape(pts([0, 0], [100, 0], [100, 80], [0, 80])));
    editor.setElementSelection(['s']);
    const before = editor.doc;
    editor.setPointSelection([1]);
    setRounded(editor, true);
    expect((drawn()[0] as ShapeElement).points.map((p) => !!p.smooth)).toEqual([false, true, false, false]);
    expect([...editor.pointSelection]).toEqual([1]);
    editor.setPointSelection([]);
    setRounded(editor, true);
    expect((drawn()[0] as ShapeElement).points.every((p) => p.smooth)).toBe(true);
    setRounded(editor, false);
    expect(drawn()[0]).toEqual(shape(pts([0, 0], [100, 0], [100, 80], [0, 80])));
    for (let i = 0; i < 3; i++) editor.undo();
    expect(editor.doc).toEqual(before);
  });

  it('erasing by hand undoes, redoes, saves and reopens', () => {
    const { editor, sheetId, roomId, drawn } = setup(block(0, 0, 200, 100));
    const before = editor.doc;
    const erase = new RoundErase(drawn(), 10);
    erase.to({ x: 100, y: 50 });
    editor.dispatch(setElements(editor.doc, sheetId, roomId, erase.finish(), 'Erase'));
    const after = editor.doc;
    expect(parseProject(serializeProject(after))).toEqual(after);
    editor.undo();
    expect(editor.doc).toEqual(before);
    editor.redo();
    expect(editor.doc).toEqual(after);
  });
});

describe('files', () => {
  const file = (name: string) => readFileSync(new URL(`../fixtures/${name}.omnia.json`, import.meta.url), 'utf8');

  it('version 7 opens with its shapes unchanged; rounded points and holes keep unknown fields', () => {
    const old = JSON.parse(file('v7-shapes'));
    expect(parseProject(file('v7-shapes')).sheets[0]!.rooms[0]!.level).toEqual(old.sheets[0].rooms[0].level);
    const doc = parseProject(file('v8-freehand'));
    const shapes = doc.sheets[0]!.rooms[0]!.level!.elements.filter(isShape);
    const ring = shapes.find((e) => e.id === 'terrain-ring')!;
    expect(ring.holes![0]!.filter((p) => p.smooth)).toHaveLength(1);
    expect(shapes.find((e) => e.id === 'terrain-round')!.points[0]).toMatchObject({ smooth: true, futurePointField: 'kept' });
    expect(parseProject(serializeProject(doc))).toEqual(doc);
  });

  it('a shape with a damaged hole is kept but not touched', () => {
    const bad = { id: 'x', type: 'shape', points: pts([0, 0], [9, 0], [0, 9]), holes: [[{ x: 1 }]] } as unknown as LevelElement;
    expect(isShape(bad)).toBe(false);
    const erase = new RoundErase([bad], 50);
    erase.to({ x: 0, y: 0 });
    expect(erase.finish()).toEqual([bad]);
  });
});

it('the clipping library is asked only for what it can do: a crossing ring comes back uncrossed', () => {
  expect(uncross(pts([0, 0], [4, 4], [4, 0], [0, 4]))).toHaveLength(2);
  expect(polygonArea(uncross(pts([0, 0], [4, 0], [4, 4], [0, 4]))![0]![0]!)).toBe(16);
});

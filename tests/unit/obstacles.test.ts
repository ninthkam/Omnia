import { describe, expect, it } from 'vitest';
import { flipShapes, removeElements, updateMoving, updateObstacles } from '../../src/commands/levels';
import { copyElements, relinkWires } from '../../src/model/logic';
import { bodyBox, hasPath, isMoving, speedOf, TRAVEL_SPEED, withSpeed } from '../../src/model/moving';
import { isMine, isSeer, isWind, SEER_START, seerSpeed, sightBox, sightOf, SIGHT, WIND_SPEED, windSpeed, wayOf, withSize, withSight, withToggle, withWay, withWind } from '../../src/model/obstacles';
import { handleBox, isPointed, resized, withNewPoint } from '../../src/model/points';
import { elementBounds, elementCentre, isKnown, translateElement } from '../../src/model/terrain';
import type { DroneElement, LevelElement, MineElement, WindElement } from '../../src/model/types';
import { Editor } from '../../src/editor/editor';
import { LevelIndex } from '../../src/editor/levelIndex';
import { addRooms } from '../../src/commands/rooms';
import { addElements } from '../../src/commands/levels';
import { outsideElements } from '../../src/geometry/levelTerrain';
import { createProject } from '../../src/model/project';
import { createRoom } from '../../src/model/rooms';
import { parseProject, serializeProject } from '../../src/storage/serialize';
import { box, chaser, crusher, drone, mine, mover, TILE as T, trigger, turret, wind, wire } from './helpers/play';

/** A room of 40 x 20 tiles with these in its level. */
function setup(...elements: LevelElement[]) {
  const editor = new Editor(createProject());
  const sheetId = editor.activeSheetId;
  const room = createRoom({ x: 0, y: 0, width: 40 * T, height: 20 * T }, editor.activeSheet.layers.find((l) => l.name === 'Rooms')!.id, 'Hall');
  editor.dispatch(addRooms(sheetId, [room]));
  editor.dispatch(addElements(editor.doc, sheetId, room.id, elements, 'Add'));
  const drawn = () => editor.index.room(room.id)!.level?.elements ?? [];
  return { editor, sheetId, room, drawn };
}

describe('obstacles in the model', () => {
  it('are known, and one that is not well formed is left alone', () => {
    const [m, d, w] = [mine(3, 4), drone([[5, 5], [9, 5]]), wind(1, 2, 6, 3, 'n')];
    expect([m, d, w].every(isKnown)).toBe(true);
    expect([isMine(m), isMoving(d), hasPath(d), isPointed(d), isWind(w)]).toEqual([true, true, true, true, true]);
    for (const bad of [{ ...m, size: '8' }, { ...d, path: [] }, { ...w, width: null }]) {
      const odd = bad as unknown as LevelElement;
      expect(isKnown(odd)).toBe(false);
      expect(elementBounds(odd)).toBeNull();
    }
  });

  it('have boxes, move, and are resized', () => {
    const [m, d, w] = [mine(3, 4, 2), drone([[5, 5], [9, 5]]), wind(1, 2, 6, 3, 'n')];
    expect(elementBounds(m)).toEqual({ x: 2 * T, y: 3 * T, width: 2 * T, height: 2 * T });
    expect(elementCentre(m)).toEqual({ x: 3 * T, y: 4 * T });
    expect(elementBounds(d)).toEqual({ x: 4.5 * T, y: 4.5 * T, width: 5 * T, height: T });
    expect(translateElement(d, T, 0).path.map((p) => p.x)).toEqual([6 * T, 10 * T]);
    expect(translateElement(m, T, -T)).toEqual({ ...m, x: 4 * T, y: 3 * T });
    expect(handleBox(w)).toEqual(elementBounds(w));
    expect(resized(w, { x: 0, y: 0, width: 8, height: 16 })).toEqual({ ...w, x: 0, y: 0, width: 8, height: 16 });
    expect([handleBox(m), handleBox(d)]).toEqual([null, null]);
    expect(withSize(m, 24)).toEqual({ ...m, size: 24 });
    expect(withSize(m, m.size)).toBe(m);
  });

  it('say how strong and fast they are, in range', () => {
    const w = wind(0, 0, 4, 4, 'e');
    expect(windSpeed(w)).toBe(WIND_SPEED.start);
    expect(windSpeed(withWind(w, { speed: 999 }))).toBe(WIND_SPEED.max);
    expect(windSpeed({ ...w, speed: Number.NaN })).toBe(WIND_SPEED.start);
    expect(withWind(w, { speed: WIND_SPEED.start, way: 'e' })).toBe(w);
    expect(wayOf({ ...w, way: 'up' as never })).toBe('e');
    expect(withWind(withWind(w, { speed: 20 }), { way: 'n' })).toMatchObject({ way: 'n', speed: 20 });
    const m = mine(0, 0);
    expect(withToggle(withToggle(m, true), false)).toEqual(m);
    expect(withToggle(m, false)).toBe(m);
    const d = drone([[0, 0], [4, 0]]);
    expect(speedOf(d)).toBe(TRAVEL_SPEED.drone);
    expect(withSpeed(d, 9).speed).toBe(9);
  });

  it('change in one step, and undo', () => {
    const [m, w, d] = [mine(3, 4), wind(6, 2, 6, 3, 'n'), drone([[5, 5], [9, 5]])];
    const { editor, sheetId, room, drawn } = setup(m, w, d);
    const all = new Set([m.id, w.id, d.id]);
    const before = drawn();
    editor.dispatch(updateObstacles(editor.doc, sheetId, room.id, all, (e) => (isMine(e) ? withToggle(e, true) : isWind(e) ? withWind(e, { speed: 20 }) : e), 'Change'));
    expect(drawn()).toEqual([{ ...m, toggle: true }, { ...w, speed: 20 }, d]);
    editor.undo();
    expect(drawn()).toEqual(before);
    editor.dispatch(flipShapes(editor.doc, sheetId, room.id, all));
    expect(drawn()).toEqual([m, { ...w, way: 's' }, { ...d, path: [...d.path].reverse() }]);
    editor.undo();
    editor.dispatch(updateMoving(editor.doc, sheetId, room.id, all, (e) => withSpeed(e, 12), 'Speed'));
    expect(drawn()).toEqual([m, w, { ...d, speed: 12 }]);
    editor.undo();
    editor.dispatch(removeElements(editor.doc, sheetId, room.id, all));
    expect(drawn()).toEqual([]);
    editor.undo();
    expect(drawn()).toEqual(before);
    expect(updateObstacles(editor.doc, sheetId, room.id, all, (e) => e, 'Nothing')).toBeNull();
  });

  it('are saved and opened as they are', () => {
    const { editor, drawn } = setup(mine(3, 4, 1, true), wind(6, 2, 6, 3, 'n', 17), drone([[5, 5], [9, 5], [9, 9]], { loop: true, speed: 7 }));
    expect(parseProject(serializeProject(editor.doc)).sheets[0]!.rooms[0]!.level!.elements).toEqual(drawn());
  });

  it('a drone gains stops like a mover', () => {
    const d = drone([[5, 5], [9, 5]]);
    expect((withNewPoint(d, 1, { x: 9 * T, y: 9 * T }) as DroneElement).path).toHaveLength(3);
    expect(bodyBox(d)).toEqual({ x: 4.5 * T, y: 4.5 * T, width: T, height: T });
  });

  it('copies come with their wires', () => {
    const [t, w] = [trigger('lever', 1, 1), wind(5, 5, 4, 4, 'e')];
    const copies = copyElements([t, w, wire(t, w)]);
    expect(new Set(copies.map((e) => e.id)).size).toBe(3);
    expect(copies[2]).toMatchObject({ from: copies[0]!.id, to: copies[1]!.id });
    expect(relinkWires([wire(t, w)], new Map([[t.id, 'a']]))).toEqual([]);
  });

  it('are outside a room when their middle is, and wind only when none of it is inside', () => {
    const { room, editor } = setup();
    const inside = [mine(0, 5), wind(-4, 2, 8, 3, 'e'), drone([[2, 2], [39, 2]])];
    const out = [mine(41, 5), wind(-9, 2, 8, 3, 'e'), drone([[2, 2], [45, 2]])];
    expect(outsideElements(editor.index.room(room.id)!, [...inside, ...out], 16)).toEqual(out);
  });
});

describe('obstacles that see', () => {
  const all = () => [crusher(6, 4, 's'), chaser(12, 4), turret(16, 4)] as const;

  it('are known, have boxes, and are left alone when not well formed', () => {
    for (const e of all()) {
      expect([isKnown(e), isSeer(e), isMoving(e), hasPath(e), isPointed(e)], e.type).toEqual([true, true, false, false, false]);
      expect(elementBounds(e)).toEqual({ x: e.x - e.size / 2, y: e.y - e.size / 2, width: e.size, height: e.size });
      expect(translateElement(e, T, 0)).toEqual({ ...e, x: e.x + T });
      expect(withSize(e, 24)).toEqual({ ...e, size: 24 });
      expect(isKnown({ ...e, size: null } as unknown as LevelElement)).toBe(false);
    }
  });

  it('see and go as usual for their kind unless they say otherwise, in range', () => {
    for (const e of all()) {
      expect([sightOf(e), seerSpeed(e)]).toEqual([SEER_START[e.type].range, SEER_START[e.type].speed]);
      expect(withSight(e, { range: 999, speed: 0 })).toMatchObject({ range: SIGHT.max, speed: 0.5 });
      expect(withSight(e, { range: sightOf(e) })).toBe(e);
      expect(sightOf({ ...e, range: Number.NaN })).toBe(SEER_START[e.type].range);
      // Back to the usual after a change is kept as that number.
      expect(sightOf(withSight(withSight(e, { range: 5 }), { range: SEER_START[e.type].range }))).toBe(SEER_START[e.type].range);
    }
  });

  it('a crusher sees in a strip before its face', () => {
    const at = (way: 'n' | 'e' | 's' | 'w') => sightBox(crusher(20, 20, way, { range: 5 }), T);
    expect(at('s')).toEqual({ x: 19 * T, y: 21 * T, width: 2 * T, height: 5 * T });
    expect(at('n')).toEqual({ x: 19 * T, y: 14 * T, width: 2 * T, height: 5 * T });
    expect(at('e')).toEqual({ x: 21 * T, y: 19 * T, width: 5 * T, height: 2 * T });
    expect(at('w')).toEqual({ x: 14 * T, y: 19 * T, width: 5 * T, height: 2 * T });
  });

  it('change, flip and undo, are saved, picked, wired and flagged', () => {
    const list = all();
    const [c, d, t] = list;
    const { editor, sheetId, room, drawn } = setup(...list);
    const ids = new Set(list.map((e) => e.id));
    editor.dispatch(updateObstacles(editor.doc, sheetId, room.id, ids, (e) => (isSeer(e) ? withSight(e, { range: 7 }) : e), 'Range'));
    expect(drawn().map((e) => (e as typeof c).range)).toEqual([7, 7, 7]);
    expect(parseProject(serializeProject(editor.doc)).sheets[0]!.rooms[0]!.level!.elements).toEqual(drawn());
    editor.undo();
    editor.dispatch(flipShapes(editor.doc, sheetId, room.id, ids));
    expect(drawn()).toEqual([withWay(c, 'n'), d, t]);
    editor.undo();
    expect(drawn()).toEqual([...list]);
    const lever = trigger('lever', 30, 1);
    const index = new LevelIndex().sync([...list, lever, wire(lever, t)]);
    for (const e of list) {
      expect(index.elementAt(e, 2)?.id).toBe(e.id);
      expect(index.wireTargetAt(e, 2, lever.id)).toBe(e.id);
    }
    expect(outsideElements(editor.index.room(room.id)!, [c, chaser(41, 4), turret(39, 4)], 16)).toHaveLength(1);
  });
});

describe('picking obstacles', () => {
  const at = (x: number, y: number) => ({ x: x * T, y: y * T });

  it('finds mines and drones first, then ground, and wind last', () => {
    const [w, g, m, d] = [wind(0, 0, 20, 20, 'e'), box(4, 10, 6, 4), mine(6, 11), drone([[14, 5], [18, 5]])];
    const index = new LevelIndex().sync([m, d, g, w]);
    expect(index.elementAt(at(6, 11), 2)?.id).toBe(m.id);
    expect(index.elementAt(at(14, 5), 2)?.id).toBe(d.id);
    expect(index.elementAt(at(16, 5), 2)?.id).toBe(d.id);
    expect(index.elementAt(at(9, 13), 2)?.id).toBe(g.id);
    expect(index.elementAt(at(3, 3), 2)?.id).toBe(w.id);
    expect(index.elementAt(at(25, 3), 2)).toBeNull();
  });

  it('a box drawn inside wind does not take the wind, and one across its edge does', () => {
    const w = wind(0, 0, 20, 20, 'e');
    const index = new LevelIndex().sync([w]);
    expect(index.elementsTouching({ x: 5 * T, y: 5 * T, width: T, height: T })).toEqual([]);
    expect(index.elementsTouching({ x: 19 * T, y: 5 * T, width: 3 * T, height: T })).toEqual([w]);
  });

  it('wires can lead to them, and to what is in wind before the wind', () => {
    const [w, m, lift, t] = [wind(0, 0, 20, 20, 'e'), mine(6, 11), mover(3, 1, [[12, 12]]), trigger('lever', 30, 1)];
    const index = new LevelIndex().sync([lift, m, w, t, wire(t, m)]);
    expect(index.wireTargetAt(at(6, 11), 2, t.id)).toBe(m.id);
    expect(index.wireTargetAt(at(12, 12), 2, t.id)).toBe(lift.id);
    expect(index.wireTargetAt(at(2, 2), 2, t.id)).toBe(w.id);
    expect(index.wirePath(index.allWires[0]!.id)?.loose).toBe(false);
  });

  it('kinds can be told apart in a list', () => {
    const list: LevelElement[] = [mine(1, 1), wind(0, 0, 2, 2, 'e'), drone([[1, 1]])];
    expect([list.filter(isMine).length, list.filter(isWind).length] satisfies [number, number]).toEqual([1, 1]);
    expect((list[0] as MineElement).toggle).toBeUndefined();
    expect((list[1] as WindElement).speed).toBeUndefined();
  });
});

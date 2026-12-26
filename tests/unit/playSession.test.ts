import { describe, expect, it, vi } from 'vitest';
import { addDoors, createDoor } from '../../src/commands/doors';
import { addRooms } from '../../src/commands/rooms';
import { Editor } from '../../src/editor/editor';
import { openingsOf } from '../../src/geometry/openings';
import { combine, PAD_AT_REST, PLAY_KEYS, playAction, readPad } from '../../src/input/playControls';
import { createProject } from '../../src/model/project';
import { createRoom } from '../../src/model/rooms';
import type { LevelElement } from '../../src/model/types';
import { NO_CONTROLS, TICK, type Controls } from '../../src/play/character';
import { aim } from '../../src/play/playCamera';
import { PlaySession } from '../../src/play/session';
import { setUpPlay } from '../../src/play/setup';
import { rng } from './helpers/rng';
import { box, MOVES, Run, shape, TILE, world, kitWith } from './helpers/play';

const SCREEN = { width: 32, height: 18 };
const session = (elements: LevelElement[], start = { x: 5, y: 28 }) => new PlaySession({ world: world(60, 30, elements), kit: kitWith(MOVES), exits: [], height: 2, screen: SCREEN, zones: [], start });
const floor = () => box(0, 28, 60, 2);

describe('the clock of a run', () => {
  it('gives the same run at any frame rate, for controls pressed at any moment', () => {
    const r = rng(5);
    const events: { at: number; controls: Controls }[] = [];
    for (let at = 120; at < 6000; at += 20 + r.next() * 300) events.push({ at, controls: { ...NO_CONTROLS, move: r.pick([-1, 0, 1, 1]), run: r.bool(), jump: r.bool(), down: false, dash: r.bool() } });
    const play = (frame: () => number) => {
      const s = session([floor(), shape([[20, 28], [30, 22], [40, 28]])]);
      const queue = [...events];
      for (let now = 100; now < 6400; now += frame()) {
        while (queue.length > 0 && queue[0]!.at <= now) s.control(queue[0]!.at, queue.shift()!.controls);
        s.advance(now);
      }
      s.advance(6400);
      return { ...s.character, ticks: s.ticks };
    };
    const smooth = play(() => 1000 / 60);
    expect(smooth.x).not.toBe(5);
    expect(play(() => 1000 / 144)).toEqual(smooth);
    expect(play(() => 1000 / 30)).toEqual(smooth);
    const jitter = rng(9);
    expect(play(() => 4 + jitter.next() * 60)).toEqual(smooth);
  });

  it('sees a tap shorter than a tick', () => {
    const s = session([floor()]);
    s.advance(0);
    s.advance(50);
    s.control(51, { ...NO_CONTROLS, jump: true });
    s.control(52, NO_CONTROLS);
    s.advance(80);
    expect(s.character.vy).toBeLessThan(0);
  });

  it('does not race to catch up after a hitch, and a pause lets go of everything', () => {
    const s = session([floor()]);
    s.advance(0);
    s.advance(5000);
    expect(s.ticks).toBeLessThanOrEqual(Math.ceil(0.1 / TICK));
    s.control(5000, { ...NO_CONTROLS, move: 1 });
    s.advance(5090);
    expect(s.character.vx).toBeGreaterThan(0);
    s.pause();
    const { ticks } = s;
    s.advance(90_000);
    expect(s.ticks).toBe(ticks);
    s.advance(90_090);
    s.advance(90_180);
    expect(s.character.vx).toBe(0);
  });
});

describe('respawning', () => {
  it('a kill floor sends the character back at once, and clicking somewhere moves where that is', () => {
    const s = session([floor(), box(15, 27.5, 3, 0.5, 'kill')]);
    s.advance(0);
    s.control(0, { ...NO_CONTROLS, move: 1 });
    for (let t = 0; t < 4000 && s.deaths === 0; t += 16) s.advance(t);
    expect(s.deaths).toBe(1);
    expect(s.character.x).toBeCloseTo(5, 1);
    expect(s.character.y).toBeCloseTo(28, 1);
    expect(s.frame().death).not.toBeNull();
    // In the ground: on to it instead.
    expect(s.place({ x: 40, y: 28.6 })).toBe(true);
    expect(s.character.y).toBeLessThanOrEqual(28.001);
    const { spawn } = s;
    s.character.x = 50;
    s.respawn();
    expect(s.character).toMatchObject(spawn);
  });
});

describe('the camera', () => {
  const room = { x0: 0, y0: 0, x1: 100, y1: 40 };
  it('follows, stops at the walls, and shows a small room in the middle', () => {
    expect(aim(50, 20, [], room, SCREEN)).toEqual({ x: 50, y: 20 });
    const corner = aim(2, 39, [], room, SCREEN);
    expect(corner.x).toBeCloseTo(15.7);
    expect(corner.y).toBeCloseTo(31.3);
    expect(aim(2, 2, [], { x0: 0, y0: 0, x1: 24, y1: 16 }, SCREEN)).toEqual({ x: 12, y: 8 });
  });

  it('holds still in a Fixed zone, never shows past a Follow zone, and the smallest zone counts', () => {
    const follow = { kind: 'follow' as const, x: 0, y: 0, width: 50, height: 40 };
    const fixed = { kind: 'fixed' as const, x: 10, y: 10, width: 20, height: 10 };
    expect(aim(49, 20, [follow, fixed], room, SCREEN)).toEqual({ x: 34, y: 20 });
    expect(aim(11, 12, [follow, fixed], room, SCREEN)).toEqual({ x: 20, y: 15 });
    expect(aim(51, 20, [follow, fixed], room, SCREEN)).toEqual({ x: 51, y: 20 });
  });
});

describe('where play starts', () => {
  function level(elements: LevelElement[], sides: ('e' | 'w' | 's')[] = []) {
    const editor = new Editor(createProject());
    const room = { ...createRoom({ x: 64, y: 64, width: 40 * TILE, height: 24 * TILE }, editor.activeLayerId, 'Hall'), level: { x: 64, y: 64, elements } };
    editor.dispatch(addRooms(editor.activeSheetId, [room]));
    const doorLayer = editor.activeSheet.layers.find((l) => l.name === 'Doors')!.id;
    const doors = sides.map((side) => createDoor({ layerId: doorLayer, roomId: room.id, partId: room.parts[0]!.id, side, offset: 16 * TILE, width: 4 * TILE, type: 'open', requirementId: null, direction: 'out' }));
    if (doors.length) editor.dispatch(addDoors(editor.doc, editor.activeSheetId, doors));
    return { editor, start: (selected: string[] = []) => setUpPlay(editor.index.room(room.id)!, elements, editor.doc, openingsOf(room.id, editor.index.doorsOfRoom(room.id)), new Set(selected))?.start ?? null };
  }
  const figure = (id: string, x: number, y: number) => ({ id, type: 'figure', x: x * TILE, y: y * TILE }) as LevelElement;
  const ground = () => box(0, 20, 40, 4);

  it('is the first figure, or the selected one', () => {
    const l = level([ground(), figure('a', 10, 20), figure('b', 30, 19.8)], ['w']);
    expect(l.start()).toMatchObject({ x: 10 });
    expect(l.start(['b'])!.x).toBe(30);
    expect(l.start(['b'])!.y).toBeCloseTo(20, 2);
  });

  it('is just inside a door if there is no figure, one in a side wall first', () => {
    const at = level([ground()], ['s', 'e']).start()!;
    expect(at.x).toBeGreaterThan(38);
    expect(at.y).toBeCloseTo(20, 2);
    expect(level([ground()], ['e', 'w']).start()!.x).toBeLessThan(2);
  });

  it('is the middle of a room with neither, on the ground, and nowhere in a room that is full', () => {
    expect(level([ground()]).start()).toMatchObject({ x: 20 });
    expect(level([ground()]).start()!.y).toBeCloseTo(20, 2);
    expect(level([box(0, 0, 40, 24)]).start()).toBeNull();
  });

  it('reads the level without changing the world', () => {
    const l = level([ground(), figure('a', 10, 20)], ['w']);
    const before = JSON.stringify(l.editor.doc);
    const { undoDepth } = l.editor;
    l.start();
    expect(JSON.stringify(l.editor.doc)).toBe(before);
    expect(l.editor.undoDepth).toBe(undoDepth);
  });
});

describe('controls', () => {
  it('every key does one thing, and the later of left and right wins', () => {
    const all = PLAY_KEYS.flatMap((k) => k.keys);
    expect(new Set(all).size).toBe(all.length);
    expect(playAction('KeyA')).toBe('left');
    expect(playAction('KeyQ')).toBeNull();
    expect(combine(['left', 'right'], PAD_AT_REST).move).toBe(1);
    expect(combine(['right', 'left', 'run', 'jump'], PAD_AT_REST)).toEqual({ ...NO_CONTROLS, move: -1, run: true, jump: true });
    // Up also jumps on a keyboard, where nothing is climbed.
    expect(combine(['up', 'grab'], PAD_AT_REST)).toEqual({ ...NO_CONTROLS, up: true, upJumps: true, grab: true });
  });

  it('Use is E on the keyboard and Y on a gamepad', () => {
    expect(playAction('KeyE')).toBe('use');
    const pad = readPad({ axes: [0, 0], buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: i === 3, touched: false, value: i === 3 ? 1 : 0 })) });
    expect([...pad.held]).toEqual(['use']);
    expect(combine(['use'], PAD_AT_REST).use).toBe(true);
    expect(combine([], pad).use).toBe(true);
    expect(combine(['left'], PAD_AT_REST).use).toBe(false);
  });

  it('a gamepad: stick with a dead middle, D-pad, buttons and a half-pressed trigger', () => {
    const pad = (axes: number[], pressed: Record<number, number> = {}) => readPad({ axes, buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: pressed[i] === 1, touched: false, value: pressed[i] ?? 0 })) });
    expect(combine([], pad([0.1, 0])).move).toBe(0);
    expect(combine([], pad([0.55, 0])).move).toBeCloseTo(0.5);
    expect(combine([], pad([-1, 0])).move).toBe(-1);
    expect(combine([], pad([0, 0.9])).down).toBe(true);
    expect(combine([], pad([0, 0], { 14: 1, 0: 1, 7: 0.5 }))).toEqual({ ...NO_CONTROLS, move: -1, run: true, jump: true });
    expect(combine([], pad([0, -0.9], { 6: 0.6 }))).toEqual({ ...NO_CONTROLS, up: true, grab: true, tilt: 1 });
    expect(combine([], pad([0, 0], { 12: 1 })).up).toBe(true);
    // A stick half way swims half as fast, and the keys win over it.
    expect(combine([], pad([0, 0.55])).tilt).toBeCloseTo(-0.5);
    expect(combine(['up'], pad([0, 0.55])).tilt).toBe(0);
  });
});

describe('ground the library cannot fuse', () => {
  it('is kept as separate pieces that still hold the character', async () => {
    vi.resetModules();
    vi.doMock('../../src/geometry/polygonOps', async (original) => ({ ...(await original<object>()), subtractAreas: () => null }));
    const { buildWorld } = await import('../../src/play/playWorld');
    const w = buildWorld(createRoom({ x: 0, y: 0, width: 60 * TILE, height: 30 * TILE }, 'layer', 'Room'), [floor(), shape([[20, 28], [30, 22], [40, 28]])], TILE, { x: 0, y: 0 });
    vi.doUnmock('../../src/geometry/polygonOps');
    const r = new Run(w, 5, 28).settle();
    expect(r.c.y).toBeCloseTo(28, 1);
    r.hold({ move: 1 }, 5);
    expect(r.c.x).toBeGreaterThan(28);
    expect(r.inGround).toBeLessThan(0.0041);
    expect(w.isOpen({ x: 5, y: 29 })).toBe(false);
  });
});

import { describe, expect, it } from 'vitest';
import { addDoors } from '../../src/commands/doors';
import { addIcons, createIcon } from '../../src/commands/items';
import { addElements } from '../../src/commands/levels';
import { addRooms, moveRooms } from '../../src/commands/rooms';
import { runAction } from '../../src/editor/actions';
import { Editor } from '../../src/editor/editor';
import { inRoom, joinedRooms, NeighbourLevels } from '../../src/editor/neighbours';
import { planLevel, type LevelPlan } from '../../src/export/exportLevel';
import type { ExportOptions, LevelShows } from '../../src/export/exportMap';
import { SvgContext, SvgPath } from '../../src/export/svgContext';
import { DEFAULT_KEYMAP, matchAction } from '../../src/input/keymap';
import { createProject } from '../../src/model/project';
import { createRoom } from '../../src/model/rooms';
import type { Door, LevelElement, Room } from '../../src/model/types';
import { drawMapLevels } from '../../src/render/mapLevels';
import { getTheme } from '../../src/themes';

const C = 32;
const T = 8;
const el = (e: object) => e as LevelElement;
const block = (id: string, x: number, y: number, w = 1, h = 1) => el({ id, type: 'block', rects: [{ x: x * T, y: y * T, width: w * T, height: h * T }] });
const item = (id: string, x: number, y: number) => el({ id, type: 'item', kind: 'key', x: x * T, y: y * T, size: T, label: '', givesRequirementId: null, requirementId: null });
const lever = (id: string, x: number, y: number) => el({ id, type: 'trigger', kind: 'lever', x: x * T, y: y * T, width: T, height: T });
const wire = (id: string, from: string, to: string) => el({ id, type: 'wire', from, to, text: '' });
const zone = (id: string, x: number, y: number, w: number, h: number) => el({ id, type: 'zone', kind: 'follow', x: x * T, y: y * T, width: w * T, height: h * T, name: '' });
const trace = el({ id: 'photo', type: 'trace', pictureId: 'none', x: 0, y: 0, width: 80, height: 80, opacity: 0.5 });

/** Hall (24 × 16 tiles at 2, 2) with doors to East and, on East's side, from North; Far touches Hall but no door joins them. */
function setup(...elements: LevelElement[]) {
  const editor = new Editor(createProject());
  const sheetId = editor.activeSheetId;
  const room = (name: string, x: number, y: number, w: number, h: number) => createRoom({ x: x * C, y: y * C, width: w * C, height: h * C }, editor.activeLayerId, name);
  const hall = room('Hall', 2, 2, 6, 4);
  const east = room('East', 8, 2, 4, 8);
  const north = room('North', 2, 0, 6, 2);
  const far = room('Far', 2, 6, 3, 3);
  editor.dispatch(addRooms(sheetId, [hall, east, north, far]));
  const door = (id: string, from: Room, side: Door['side'], to: Room | null, offset = C): Door => ({ id, layerId: editor.activeLayerId, roomId: from.id, partId: from.parts[0]!.id, side, offset, width: C, type: 'open', requirementId: null, direction: 'out', toRoomId: to?.id ?? null });
  editor.dispatch(addDoors(editor.doc, sheetId, [door('e1', hall, 'e', east), door('e2', hall, 'e', east, C * 2.5), door('n', north, 's', hall), door('exit', hall, 'w', null)]));
  if (elements.length) editor.dispatch(addElements(editor.doc, sheetId, hall.id, elements, 'Draw'));
  editor.openLevel(hall.id);
  return { editor, sheetId, hall, east, north, far };
}

const names = (rooms: Room[]) => rooms.map((r) => r.name).sort();

describe('the levels next door', () => {
  it('are of the rooms a door leads to or from, each once', () => {
    const { editor, hall, far } = setup();
    expect(names(joinedRooms(editor.index, hall.id))).toEqual(['East', 'North']);
    expect(joinedRooms(editor.index, far.id)).toEqual([]);
  });

  it('leave out rooms on hidden layers', () => {
    const { editor, hall, east } = setup();
    const { doc } = editor;
    const layer = { ...doc.sheets[0]!.layers[0]!, id: 'hidden', visible: false };
    editor.replaceDocument({ ...doc, sheets: [{ ...doc.sheets[0]!, layers: [...doc.sheets[0]!.layers, layer], rooms: doc.sheets[0]!.rooms.map((r) => (r.id === east.id ? { ...r, layerId: 'hidden' } : r)) }] });
    expect(names(joinedRooms(editor.index, hall.id))).toEqual(['North']);
  });

  it('are only looked at again when something in them changes', () => {
    const { editor, sheetId, hall, east } = setup();
    editor.dispatch(addElements(editor.doc, sheetId, east.id, [block('floor', 0, 28, 16, 4)], 'Draw'));
    const levels = new NeighbourLevels();
    const get = () => levels.of(editor.index, editor.activeSheet, editor.doc.settings, hall.id).find((n) => n.room.id === east.id)!;
    const first = get();
    expect(first.contents.map((e) => e.id)).toEqual(['floor']);
    editor.dispatch(addElements(editor.doc, sheetId, hall.id, [block('a', 1, 1)], 'Draw'));
    expect(get().contents).toBe(first.contents);
    expect(get().terrain).toBe(first.terrain);
    editor.dispatch(addElements(editor.doc, sheetId, east.id, [block('b', 1, 1)], 'Draw'));
    expect(get().contents.map((e) => e.id)).toEqual(['floor', 'b']);
    expect(get().terrain.element('b')).toBeDefined();
  });

  it('a point is in a room when it is in one of its parts', () => {
    const { hall } = setup();
    expect(inRoom(hall, { x: 3 * C, y: 3 * C })).toBe(true);
    expect(inRoom(hall, { x: 9 * C, y: 3 * C })).toBe(false);
  });

  it('N works only inside a level', () => {
    const key = { key: 'n', code: 'KeyN', metaKey: false, ctrlKey: false, altKey: false, shiftKey: false };
    expect(matchAction(key, DEFAULT_KEYMAP, true, true)).toBe('view.neighbours');
    const { editor } = setup();
    let toggled = 0;
    const view = { tool: { active: false }, toggleNeighbours: () => toggled++ } as any;
    runAction('view.neighbours', editor, view);
    editor.exitContext();
    runAction('view.neighbours', editor, view);
    expect(toggled).toBe(1);
  });
});

describe('going straight to the level next door', () => {
  it('changes nothing in the world, lets go of what was selected, and Esc then goes to the map with that room selected', () => {
    const { editor, east, hall } = setup(block('a', 1, 1));
    editor.setElementSelection(['a']);
    const { doc, undoDepth } = editor;
    editor.switchLevel(east.id);
    expect(editor.levelRoomId).toBe(east.id);
    expect(editor.elementSelection.size).toBe(0);
    expect(editor.doc).toBe(doc);
    expect(editor.undoDepth).toBe(undoDepth);
    editor.switchLevel(hall.id);
    editor.switchLevel(east.id);
    editor.exitContext();
    expect(editor.levelRoomId).toBeNull();
    expect([...editor.selection]).toEqual([east.id]);
    expect(editor.context.kind).toBe('map');
  });

  it('does nothing on the map, or for a room that is not there', () => {
    const { editor, hall, east } = setup();
    editor.switchLevel('nowhere');
    expect(editor.levelRoomId).toBe(hall.id);
    editor.exitContext();
    editor.switchLevel(east.id);
    expect(editor.levelRoomId).toBeNull();
  });
});

const OPTS: ExportOptions = { format: 'png', area: 'map', themeId: 'classic-draft', grid: true, scale: 1, transparent: false };
const shows = (s: Partial<LevelShows> = {}): LevelShows => ({ markup: true, zones: true, neighbours: false, ...s });
function plan(editor: Editor, more: Partial<ExportOptions> = {}): LevelPlan {
  const p = planLevel(editor, { ...OPTS, level: shows(), ...more }, { view: { camera: { x: 100, y: 50, zoom: 2 }, width: 400, height: 300 } });
  if (!p.ok) throw new Error(p.error);
  return p.plan;
}
const ids = (p: LevelPlan) => p.contents.map((e) => e.id);

describe('pictures of a level', () => {
  it('the whole level is the room at 32 px a tile, with space for the labels at its doors', () => {
    const { editor } = setup(block('a', 0, 14, 24, 2));
    const p = plan(editor);
    expect([p.width, p.height]).toEqual([24 * 32 + 320, 16 * 32 + 168]);
    expect(p.rect).toEqual({ x: 2 * C - 40, y: 2 * C - 21, width: 24 * T + 80, height: 16 * T + 42 });
    expect(p.alone).toBe(true);
    expect(plan(editor, { scale: 4 })).toMatchObject({ pixelWidth: p.width * 4, reduced: false });
  });

  it('neighbours are shown whole, but not one that is far away', () => {
    const { editor, sheetId, east } = setup();
    const p = plan(editor, { level: shows({ neighbours: true }) });
    expect(p.alone).toBe(false);
    // Hall and North and East: from cell (2, 0) to (12, 10).
    expect(p.rect).toEqual({ x: 2 * C - 40, y: -21, width: 10 * C + 80, height: 10 * C + 42 });
    editor.exitContext();
    editor.dispatch(moveRooms(editor.doc, sheetId, [east.id], 100 * C, 0));
    editor.openLevel(editor.doc.sheets[0]!.rooms[0]!.id);
    expect(plan(editor, { level: shows({ neighbours: true }) }).rect.width).toBe(6 * C + 80);
  });

  it('the switches leave out markup and zones; photos and what is outside the room never show', () => {
    const { editor } = setup(block('a', 1, 14, 4), block('half', 22, 1, 6, 1), item('gone', 40, 2), lever('l', 2, 13), item('i', 6, 13), wire('w', 'l', 'i'), wire('toDoor', 'l', 'e1'), wire('loose', 'l', 'gone'), zone('z', 0, 0, 24, 16), trace);
    expect(ids(plan(editor))).toEqual(['a', 'half', 'l', 'i', 'w', 'toDoor', 'z']);
    expect(ids(plan(editor, { level: shows({ markup: false }) }))).toEqual(['a', 'half', 'l', 'i', 'z']);
    expect(ids(plan(editor, { level: shows({ zones: false }) }))).toEqual(['a', 'half', 'l', 'i', 'w', 'toDoor']);
  });

  it('a selection is only those pieces, with the wires between them and a tile of margin', () => {
    const { editor } = setup(block('a', 4, 10, 3, 1), lever('l', 5, 9), item('i', 9, 9.5), wire('w', 'l', 'i'), block('b', 1, 1));
    expect(planLevel(editor, { ...OPTS, area: 'selection' }, { view: null })).toEqual({ ok: false, error: 'Select pieces of the level to export' });
    editor.setElementSelection(['a', 'l']);
    let p = plan(editor, { area: 'selection' });
    expect(ids(p)).toEqual(['a', 'l']);
    expect(p.rect).toEqual({ x: 2 * C + 3 * T, y: 2 * C + 8 * T, width: 5 * T, height: 4 * T });
    expect([p.width, p.height, p.alone]).toEqual([160, 128, true]);
    // The room around them is too large for its walls to show, and keeps its colour.
    expect(p.index.doorsOfRoom(p.room.id)).toEqual([]);
    editor.setElementSelection(['a', 'l', 'i']);
    p = plan(editor, { area: 'selection' });
    expect(ids(p)).toEqual(['a', 'l', 'i', 'w']);
  });

  it('a selection of something switched off says so', () => {
    const { editor } = setup(zone('z', 0, 0, 24, 16));
    editor.setElementSelection(['z']);
    const p = planLevel(editor, { ...OPTS, area: 'selection', level: shows({ zones: false }) }, { view: null });
    expect(p).toMatchObject({ ok: false, error: expect.stringContaining('turn on') });
  });

  it('the current view is what is on screen', () => {
    const { editor } = setup();
    expect(plan(editor, { area: 'view' })).toMatchObject({ rect: { x: 100, y: 50, width: 200, height: 150 }, zoom: 2, width: 400, height: 300 });
  });

  it('includes the room’s map icons, and needs a level to be open', () => {
    const { editor, sheetId, hall } = setup();
    editor.dispatch(addIcons(editor.doc, sheetId, [createIcon({ id: 'boss', layerId: editor.activeLayerId, kind: 'boss', x: 4 * C, y: 4 * C, size: C, roomId: hall.id })]));
    expect(ids(plan(editor))).toEqual(['boss']);
    editor.exitContext();
    expect(planLevel(editor, OPTS, { view: null }).ok).toBe(false);
  });
});

describe('curves in SVG', () => {
  it('paths take curves, and can be added to each other', () => {
    const p = new SvgPath();
    p.moveTo(0, 0);
    p.bezierCurveTo(1, 2, 3, 4, 5, 6);
    p.quadraticCurveTo(7, 8, 9, 10);
    const all = new SvgPath('M1 1Z');
    all.addPath(p);
    expect(all.d).toBe('M1 1ZM0 0C1 2 3 4 5 6Q7 8 9 10');
  });

  it('rounded ground on the world map can be exported', () => {
    const points = [[0, 40], [60, 0], [90, 60]].map(([x, y]) => ({ x: x!, y: y!, smooth: true }));
    const room = { ...createRoom({ x: 0, y: 0, width: 320, height: 320 }, 'L', 'A'), level: { x: 0, y: 0, elements: [el({ id: 'e', type: 'shape', points })] } };
    const ctx = new SvgContext(400, 400);
    drawMapLevels(ctx as unknown as CanvasRenderingContext2D, { theme: getTheme('classic-draft'), camera: { x: 0, y: 0, zoom: 1 }, dpr: 1, cellSize: 32, tile: 8 }, [room], '#5ad1ff', 1);
    expect(ctx.toString()).toMatch(/ d="M[^"]*C/);
  });
});

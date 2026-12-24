import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { addDoors } from '../../src/commands/doors';
import { addIcons, createIcon, removeItems } from '../../src/commands/items';
import { addElements, eraseTerrain, moveElements, outsideIds, removeElements, setOnMap, setTriggerKind, setWireText } from '../../src/commands/levels';
import { detachParts, mergeRooms } from '../../src/commands/parts';
import { addRooms, removeRooms } from '../../src/commands/rooms';
import { duplicateSheet } from '../../src/commands/sheets';
import { deleteSelection, runAction } from '../../src/editor/actions';
import { parseTerrain, serializeTerrain } from '../../src/editor/clipboard';
import { addCopies, doorsOfRooms, itemsToCopy, makeCopies } from '../../src/editor/copies';
import { Editor } from '../../src/editor/editor';
import { placeTerrain, selectedToCopy } from '../../src/editor/levelActions';
import { placePreset } from '../../src/editor/presets';
import { DEFAULT_KEYMAP, LEVEL_ONLY_ACTIONS, matchAction } from '../../src/input/keymap';
import { isWire, triggerKind, wireBounds, wireLine } from '../../src/model/logic';
import { createProject } from '../../src/model/project';
import { CURRENT_SCHEMA_VERSION } from '../../src/model/schema';
import { createRoom } from '../../src/model/rooms';
import { isKnown } from '../../src/model/terrain';
import type { Door, LevelElement, Rect, Room, TriggerKind, WireElement } from '../../src/model/types';
import { parseProject, serializeProject } from '../../src/storage/serialize';

const C = 32;
const T = 8;
const cells = (x: number, y: number, w: number, h: number): Rect => ({ x: x * C, y: y * C, width: w * C, height: h * C });
const trigger = (id: string, kind: TriggerKind, x: number, y: number, w = 1, h = 1) => ({ id, type: 'trigger', kind, x: x * T, y: y * T, width: w * T, height: h * T }) as LevelElement;
const wire = (id: string, from: string, to: string, text = '') => ({ id, type: 'wire', from, to, text }) as WireElement;
const item = (id: string, x: number, y: number) => ({ id, type: 'item', kind: 'enemy', x: x * T, y: y * T, size: T, label: '', givesRequirementId: null, requirementId: null }) as LevelElement;
const trap = (id: string, x: number, y: number) => ({ id, type: 'trapDoor', x: x * T, y: y * T, width: 2 * T, hinge: 'left' }) as LevelElement;

/** A hall of 24 × 16 tiles (6 × 4 cells at 2,2), with a side room on its right and a door between them. The hall has a boss on the map. */
function setup(...elements: LevelElement[]) {
  const editor = new Editor(createProject());
  const sheetId = editor.activeSheetId;
  const hall = createRoom(cells(2, 2, 6, 4), editor.activeLayerId, 'Hall');
  const side = createRoom(cells(8, 2, 4, 4), editor.activeLayerId, 'Side');
  editor.dispatch(addRooms(sheetId, [hall, side]));
  const door: Door = { id: 'door', layerId: editor.activeLayerId, roomId: hall.id, partId: hall.parts[0]!.id, side: 'e', offset: C, width: C, type: 'open', requirementId: null, direction: 'out', toRoomId: null };
  editor.dispatch(addDoors(editor.doc, sheetId, [door]));
  editor.dispatch(addIcons(editor.doc, sheetId, [createIcon({ id: 'boss', layerId: editor.activeLayerId, kind: 'boss', x: 4 * C, y: 4 * C, size: C, roomId: hall.id })]));
  if (elements.length) editor.dispatch(addElements(editor.doc, sheetId, hall.id, elements, 'Draw'));
  const sheet = () => editor.doc.sheets.find((s) => s.id === sheetId)!;
  const room = (id = hall.id): Room => sheet().rooms.find((r) => r.id === id)!;
  const drawn = (id = hall.id): any[] => [...(room(id)?.level?.elements ?? [])];
  const wires = (id = hall.id): string[] => drawn(id).filter(isWire).map((w) => w.id);
  return { editor, sheetId, hall, side, sheet, room, drawn, wires };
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

const all = () => [trigger('lever', 'lever', 2, 10), trigger('area', 'area', 4, 4, 6, 6), trap('trap', 12, 12), item('foe', 6.5, 6.5), wire('w1', 'lever', 'trap'), wire('w2', 'lever', 'door'), wire('w3', 'boss', 'door', 'when defeated'), wire('w4', 'area', 'foe')];

describe('where wires run', () => {
  it('from the edge of one thing to the edge of the other, hanging a little', () => {
    const line = wireLine({ x: 0, y: 0, width: 10, height: 10 }, { x: 50, y: 0, width: 10, height: 10 });
    expect(line[0]).toEqual({ x: 10, y: 5 });
    expect(line.at(-1)!.x).toBeCloseTo(50, 6);
    expect(Math.max(...line.map((p) => p.y))).toBeGreaterThan(7);
  });

  it('from the nearest edge of an area to something in it', () => {
    const line = wireLine({ x: 0, y: 0, width: 100, height: 100 }, { x: 45, y: 10, width: 10, height: 10 });
    expect(line[0]).toEqual({ x: 50, y: 0 });
    expect(line.at(-1)).toEqual({ x: 50, y: 10 });
    // One standing on its floor is reached from above, where the line has room to show.
    expect(wireLine({ x: 0, y: 0, width: 100, height: 100 }, { x: 45, y: 89, width: 10, height: 10 })[0]).toEqual({ x: 50, y: 0 });
  });

  it('is never broken, wherever the two are', () => {
    const boxes: Rect[] = [{ x: 0, y: 0, width: 10, height: 10 }, { x: 3, y: 3, width: 2, height: 2 }, { x: 5, y: 0, width: 0, height: 8 }, { x: 5, y: 5, width: 0, height: 0 }, { x: -20, y: 5, width: 8, height: 0 }];
    for (const a of boxes) for (const b of boxes) {
      const box = wireBounds(a, b);
      for (const p of wireLine(a, b)) {
        expect(Number.isFinite(p.x) && Number.isFinite(p.y)).toBe(true);
        // The box it is looked up by holds all of it.
        expect(p.x >= box.x - 1e-9 && p.x <= box.x + box.width + 1e-9 && p.y >= box.y - 1e-9 && p.y <= box.y + box.height + 1e-9).toBe(true);
      }
    }
  });

  it('they follow both ends, and doors that move on the map', () => {
    const { editor, sheetId, hall } = setup(...all());
    editor.openLevel(hall.id);
    const end = (id: string) => editor.levelIndex.wirePath(id)!.line.at(-1)!;
    expect(end('w2')).toEqual({ x: 24 * T, y: 6 * T });
    const was = end('w1');
    editor.dispatch(moveElements(editor.doc, sheetId, hall.id, new Set(['trap', 'w1']), 4 * T, 0));
    expect(end('w1').x).toBeGreaterThan(was.x + 2 * T);
    editor.setPreview(moveElements(editor.doc, sheetId, hall.id, new Set(['lever']), 0, 2 * T));
    expect(editor.levelIndex.wirePath('w1')!.line[0]!.y).toBeGreaterThan(10 * T);
    editor.cancelPreview();
    expect(['w1', 'w2', 'w3', 'w4'].map((id) => editor.levelIndex.wirePath(id)!.loose)).toEqual([false, false, false, false]);
  });
});

describe('when an end goes, its wires go in the same undo step', () => {
  it('a trigger or a target deleted in the level', () => {
    const { editor, sheetId, hall, wires } = setup(...all());
    roundTrip(editor, () => editor.dispatch(removeElements(editor.doc, sheetId, hall.id, new Set(['lever']))));
    expect(wires()).toEqual(['w3', 'w4']);
    roundTrip(editor, () => editor.dispatch(removeElements(editor.doc, sheetId, hall.id, new Set(['foe']))));
    expect(wires()).toEqual(['w3']);
  });

  it('a door or an icon deleted on the map', () => {
    const { editor, sheetId, wires } = setup(...all());
    editor.setSelection(['door']);
    roundTrip(editor, () => editor.dispatch(deleteSelection(editor)));
    expect(wires()).toEqual(['w1', 'w4']);
    editor.undo();
    roundTrip(editor, () => editor.dispatch(removeItems(editor.doc, sheetId, new Set(['boss']))));
    expect(wires()).toEqual(['w1', 'w2', 'w4']);
  });

  it('the room whose wall the door was in, and a level with nothing left is no level', () => {
    const { editor, sheetId, side, hall, room, wires } = setup();
    editor.dispatch(addElements(editor.doc, sheetId, side.id, [wire('w', 'boss', 'door')], 'Wire'));
    // It belongs with what sets it off, so it is kept in the boss's room.
    expect([wires(side.id), wires(hall.id)]).toEqual([[], ['w']]);
    expect(room(side.id).level).toBeNull();
    editor.dispatch(addElements(editor.doc, sheetId, side.id, [trigger('t', 'lever', 1, 1), wire('w5', 't', 'door')], 'Wire'));
    roundTrip(editor, () => editor.dispatch(removeRooms(editor.doc, sheetId, [hall.id])));
    expect(wires(side.id)).toEqual([]);
  });

  it('but a wire to something this build does not know is left alone', () => {
    const { editor, sheetId, hall, wires } = setup(trigger('lever', 'lever', 2, 10), wire('odd', 'lever', 'from-the-future'));
    editor.dispatch(moveElements(editor.doc, sheetId, hall.id, new Set(['lever']), T, 0));
    expect(wires()).toEqual(['odd']);
  });
});

describe('merging and detaching rooms', () => {
  it('a wire goes with its trigger, is loose while its ends are apart, and joins up again', () => {
    const { editor, sheetId, hall, side, sheet, drawn, wires } = setup(...all());
    const merged = mergeRooms(editor.doc, sheetId, new Set([hall.id, side.id]))!;
    editor.dispatch(merged.command);
    const id = merged.survivorId;
    // The trap door goes to the right-hand part, and so does the boss.
    editor.dispatch(moveElements(editor.doc, sheetId, id, new Set(['trap']), 16 * T, 0));
    const right = sheet().rooms[0]!.parts[1]!.id;
    const split = detachParts(editor.doc, sheetId, id, new Set([right]))!;
    roundTrip(editor, () => editor.dispatch(split.command));
    expect(drawn(split.newRoomId).map((e) => e.id)).toEqual(['trap']);
    expect(wires(id)).toContain('w1');
    editor.openLevel(id);
    expect(editor.levelIndex.wirePath('w1')).toMatchObject({ loose: true });
    const again = mergeRooms(editor.doc, sheetId, new Set([id, split.newRoomId]))!;
    editor.dispatch(again.command);
    editor.openLevel(again.survivorId);
    expect(editor.levelIndex.wirePath('w1')).toMatchObject({ loose: false });
  });

  it('goes to the new room when what sets it off does, icons too', () => {
    const { editor, sheetId, hall, side, sheet, wires } = setup(trap('trap', 12, 12), trigger('lever', 'lever', 28, 10), wire('w1', 'lever', 'trap'), wire('w2', 'boss', 'trap'));
    const merged = mergeRooms(editor.doc, sheetId, new Set([hall.id, side.id]))!;
    editor.dispatch(merged.command);
    const [left, right] = sheet().rooms[0]!.parts.map((p) => p.id);
    const split = detachParts(editor.doc, sheetId, merged.survivorId, new Set([right!]))!;
    roundTrip(editor, () => editor.dispatch(split.command));
    expect([wires(merged.survivorId), wires(split.newRoomId)]).toEqual([['w2'], ['w1']]);
    editor.undo();
    const other = detachParts(editor.doc, sheetId, merged.survivorId, new Set([left!]))!;
    roundTrip(editor, () => editor.dispatch(other.command));
    expect([wires(merged.survivorId), wires(other.newRoomId)]).toEqual([['w1'], ['w2']]);
  });
});

describe('copies', () => {
  const joined = (list: readonly any[], from: string, to: string) => list.some((e) => isWire(e) && e.from === from && e.to === to);

  it('in a level take the wires between them, joined to the copies', () => {
    const { editor, hall, drawn } = setup(...all());
    editor.openLevel(hall.id);
    editor.setElementSelection(['lever', 'trap']);
    expect(selectedToCopy(editor).map((e) => e.id)).toEqual(['lever', 'trap', 'w1']);
    const pasted = parseTerrain(serializeTerrain(selectedToCopy(editor)))!;
    roundTrip(editor, () => placeTerrain(editor, pasted, 1, 'Paste'));
    const made = drawn().slice(all().length);
    expect(made.map((e) => e.type)).toEqual(['trigger', 'trapDoor', 'wire']);
    expect(joined(made, made[0].id, made[1].id)).toBe(true);
    editor.setElementSelection(['lever']);
    placeTerrain(editor, selectedToCopy(editor), 1, 'Duplicate');
    expect(drawn().at(-1).type).toBe('trigger');
  });

  it('of a room are wired to their own doors and icons', () => {
    const { editor, sheetId, hall, sheet, room } = setup(...all());
    const c = makeCopies(sheet(), [room()], [], 0, 10 * C, editor.activeLayerId, doorsOfRooms(sheet(), [hall.id]), itemsToCopy(sheet(), [hall.id]));
    editor.dispatch(addCopies(editor.doc, sheetId, c, 'Paste'));
    const copy = sheet().rooms.at(-1)!.level!.elements as any[];
    const named = (type: string) => copy.find((e) => e.type === type).id;
    expect(copy.filter(isWire)).toHaveLength(4);
    expect(joined(copy, named('trigger'), named('trapDoor'))).toBe(true);
    expect(joined(copy, c.icons[0]!.id, c.doors[0]!.id)).toBe(true);
    // Without the door, wires to it are left out.
    const bare = makeCopies(sheet(), [room()], [], 0, 20 * C, editor.activeLayerId, [], itemsToCopy(sheet(), [hall.id]));
    expect(bare.rooms[0]!.level!.elements.filter(isWire)).toHaveLength(2);
  });

  it('of a sheet are wired within themselves', () => {
    const { editor, sheetId } = setup(...all());
    editor.dispatch(duplicateSheet(editor.doc, sheetId)!.command);
    const copy = editor.doc.sheets.at(-1)!;
    const ids = new Set([...copy.rooms.flatMap((r) => r.level?.elements ?? []), ...copy.icons, ...copy.doors].map((x) => x.id));
    const wires = copy.rooms.flatMap((r) => r.level?.elements ?? []).filter(isWire);
    expect(wires).toHaveLength(4);
    expect(wires.every((w) => ids.has(w.from) && ids.has(w.to))).toBe(true);
    expect(ids.has('lever')).toBe(false);
  });
});

describe('triggers and wires in a level', () => {
  it('are known; the eraser leaves them alone, and a trigger is outside by its middle', () => {
    const { editor, sheetId, hall, room, drawn } = setup(...all(), trigger('far', 'plate', 30, 4), trigger('half', 'area', 20, 4, 6, 4), trigger('most', 'area', 20, 4, 12, 4));
    expect(drawn().every(isKnown)).toBe(true);
    expect(outsideIds(room())).toEqual(['far', 'most']);
    editor.dispatch(eraseTerrain(editor.doc, sheetId, hall.id, [{ x: -50, y: -50, width: 900, height: 900 }]));
    expect(drawn()).toHaveLength(all().length + 3);
  });

  it('are picked by what is drawn, and H hides wires and areas but not levers', () => {
    const { editor, hall } = setup(...all());
    editor.openLevel(hall.id);
    const pick = (x: number, y: number) => editor.levelIndex.elementAt({ x: x * T, y: y * T }, 3)?.id;
    const on = editor.levelIndex.wirePath('w1')!.line[1]!;
    expect([pick(2.5, 10.5), pick(4, 8), pick(9, 5), pick(on.x / T, on.y / T)]).toEqual(['lever', 'area', undefined, 'w1']);
    expect(editor.levelIndex.areaAt({ x: 9 * T, y: 5 * T })?.id).toBe('area');
    expect(editor.levelIndex.elementsTouching({ x: 8.7 * T, y: 4.5 * T, width: T, height: T })).toEqual([]);
    editor.levelIndex.markup = false;
    expect([pick(2.5, 10.5), pick(4, 8), pick(on.x / T, on.y / T)]).toEqual(['lever', undefined, undefined]);
    expect(editor.levelIndex.pickable).not.toContain('w1');
  });

  it('a wire can start from a trigger or an item, and lead to what moves, items and doors', () => {
    const { editor, hall } = setup(...all(), { id: 'g', type: 'block', rects: [{ x: 0, y: 14 * T, width: 24 * T, height: 2 * T }] } as LevelElement);
    editor.openLevel(hall.id);
    const { levelIndex } = editor;
    const at = (x: number, y: number) => ({ x: x * T, y: y * T });
    expect([levelIndex.wireStartAt(at(2.5, 10.5), 2)?.id, levelIndex.wireStartAt(at(6.5, 6.5), 2)?.id, levelIndex.wireStartAt(at(9, 5), 2)?.id, levelIndex.wireStartAt(at(13, 12), 2)]).toEqual(['lever', 'foe', 'area', null]);
    expect([levelIndex.wireTargetAt(at(13, 12), 2, 'lever'), levelIndex.wireTargetAt(at(6.5, 6.5), 2, 'lever'), levelIndex.wireTargetAt(at(24, 7), 2, 'lever'), levelIndex.wireTargetAt(at(5, 15), 2, 'lever'), levelIndex.wireTargetAt(at(6.5, 6.5), 2, 'foe')]).toEqual(['trap', 'foe', 'door', null, null]);
    expect([levelIndex.isSetOff('foe'), levelIndex.isSetOff('boss')]).toEqual([true, false]);
  });

  it('a trigger changes kind in place and keeps its wires, by the keys 1 to 3 too', () => {
    const { editor, sheetId, hall, drawn, wires } = setup(...all());
    const lever = () => drawn().find((e) => e.id === 'lever');
    roundTrip(editor, () => editor.dispatch(setTriggerKind(editor.doc, sheetId, hall.id, new Set(['lever', 'trap']), 'plate')));
    expect(lever()).toMatchObject({ kind: 'plate', x: 1.5 * T, y: 10.75 * T, width: 2 * T, height: T / 4 });
    expect(wires()).toHaveLength(4);
    editor.openLevel(hall.id);
    editor.setElementSelection(['lever']);
    runAction('ground.type3', editor, null);
    expect(triggerKind(lever())).toBe('area');
    roundTrip(editor, () => editor.dispatch(setWireText(editor.doc, sheetId, hall.id, 'w1', 'after 3 seconds')));
  });

  it('an item keeps its wires when it is shown on the map, and back', () => {
    const { editor, sheetId, hall, wires, sheet } = setup(...all());
    roundTrip(editor, () => editor.dispatch(setOnMap(editor.doc, sheetId, hall.id, new Set(['foe']), true)));
    expect(sheet().icons.map((i) => i.id)).toContain('foe');
    expect(wires()).toContain('w4');
    roundTrip(editor, () => editor.dispatch(setOnMap(editor.doc, sheetId, hall.id, new Set(['foe']), false)));
    expect(wires()).toContain('w4');
  });

  it('wires of an icon on a hidden layer are kept but not shown, and are not loose', () => {
    const { editor, hall, sheet, sheetId } = setup(...all(), wire('w5', 'lever', 'boss'));
    const layers = sheet().layers.map((l) => (l.id === sheet().icons[0]!.layerId ? { ...l, visible: false } : l));
    const doc = { ...editor.doc, sheets: editor.doc.sheets.map((s) => (s.id === sheetId ? { ...s, layers } : s)) };
    const hidden = new Editor(doc);
    hidden.openLevel(hall.id);
    expect(['w3', 'w5'].map((id) => hidden.levelIndex.wirePath(id))).toEqual([null, null]);
    expect(hidden.levelIndex.allWires).toHaveLength(5);
  });
});

describe('keys and files', () => {
  const file = (name: string) => readFileSync(new URL(`../fixtures/${name}.omnia.json`, import.meta.url), 'utf8');

  it('W is the Logic tool in a level, and nothing on the map', () => {
    const key = { key: 'w', code: 'KeyW', metaKey: false, ctrlKey: false, altKey: false, shiftKey: false } as KeyboardEvent;
    expect(matchAction(key, DEFAULT_KEYMAP, true, true)).toBe('tool.logic');
    expect(LEVEL_ONLY_ACTIONS.has('tool.logic')).toBe(true);
  });

  it('a version 11 world opens unchanged but for its number, and a version 12 one as it is', () => {
    expect(JSON.parse(JSON.stringify(parseProject(file('v11-markup'))))).toEqual({ ...JSON.parse(file('v11-markup')), schemaVersion: CURRENT_SCHEMA_VERSION });
    expect(JSON.parse(JSON.stringify(parseProject(file('v12-logic'))))).toEqual(JSON.parse(file('v12-logic')));
  });

  it('unknown fields survive edits, and a later kind of trigger is treated as an area', () => {
    const editor = new Editor(parseProject(file('v12-logic')));
    const get = (id: string): any => editor.doc.sheets[0]!.rooms[0]!.level!.elements.find((e) => e.id === id);
    const roomId = editor.doc.sheets[0]!.rooms[0]!.id;
    editor.dispatch(moveElements(editor.doc, editor.activeSheetId, roomId, new Set(['lg-lever', 'lg-later']), 8, 0));
    editor.dispatch(setWireText(editor.doc, editor.activeSheetId, roomId, 'w-lift', 'at once'));
    expect(get('lg-lever')).toMatchObject({ sound: 'clunk', x: 24 });
    expect(get('w-lift')).toMatchObject({ delay: 3, text: 'at once' });
    expect([get('lg-later').kind, triggerKind(get('lg-later'))]).toEqual(['tripwire', 'area']);
  });

  it('a placed preset is wired to its own copies', () => {
    const editor = new Editor(parseProject(file('v12-logic')));
    const placed = placePreset(editor.doc, editor.activeSheetId, editor.doc.presets[0]!, 0, 2000, editor.activeLayerId)!;
    editor.dispatch(placed.command);
    const room = editor.doc.sheets[0]!.rooms.find((r) => placed.roomIds.includes(r.id) && r.level)!;
    const [w] = room.level!.elements.filter(isWire);
    const ids = room.level!.elements.map((e) => e.id);
    expect(ids).toContain(w!.from);
    expect(ids).toContain(w!.to);
    expect(w!.from).not.toBe('pl-plate');
  });

  it('ones that are not well formed are kept but left alone', () => {
    const odd = [{ id: 'x', type: 'trigger', kind: 'lever', x: 1 }, { id: 'y', type: 'wire', from: 'x' }] as unknown as LevelElement[];
    const { editor, hall, drawn } = setup(...odd);
    expect(drawn().some(isKnown)).toBe(false);
    editor.openLevel(hall.id);
    expect(editor.levelIndex.pickable).toEqual(['boss']);
    expect(parseProject(serializeProject(editor.doc))).toEqual(editor.doc);
  });
});

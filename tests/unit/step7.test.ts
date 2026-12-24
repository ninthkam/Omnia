import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addDoors, addRequirement, createDoor, createRequirement } from '../../src/commands/doors';
import { addIcons, createIcon } from '../../src/commands/items';
import { addRegion, createRegion } from '../../src/commands/regions';
import { addRooms, moveRooms } from '../../src/commands/rooms';
import { setSheetProps } from '../../src/commands/settings';
import { addSheet, deleteSheet, duplicateSheet, moveSheet, nextSheetName, reIdSheet } from '../../src/commands/sheets';
import { Editor } from '../../src/editor/editor';
import { addPresets, deletePreset, placePreset, presetFromSelection, presetName, presetsToImport, renamePreset, uniqueName } from '../../src/editor/presets';
import { ProjectSession } from '../../src/editor/projectSession';
import { createProject, createSheet } from '../../src/model/project';
import { createRoom } from '../../src/model/rooms';
import { CURRENT_SCHEMA_VERSION } from '../../src/model/schema';
import type { Project, Rect, Room } from '../../src/model/types';
import { Autosaver } from '../../src/storage/autosave';
import { MIGRATIONS } from '../../src/storage/migrate';
import { parseLibrary, serializeLibrary } from '../../src/storage/presetLibrary';
import { parseProject, serializeProject } from '../../src/storage/serialize';
import { loadAutosave } from '../../src/storage/startup';
import { MemoryStore } from '../../src/storage/store';

const C = 32;
const rect = (x: number, y: number, w: number, h: number): Rect => ({ x: x * C, y: y * C, width: w * C, height: h * C });
const fixture = (name: string) => readFileSync(join(__dirname, '..', 'fixtures', name), 'utf8');

function setup(doc: Project = createProject()) {
  const editor = new Editor(doc);
  const room = (r: Rect, name: string): Room => {
    const x = createRoom(r, editor.activeLayerId, name);
    editor.dispatch(addRooms(editor.activeSheetId, [x]));
    return x;
  };
  return { editor, room };
}

describe('map sheets', () => {
  it('adding, renaming, reordering and deleting sheets are undoable; the last sheet stays', () => {
    const { editor } = setup();
    const first = editor.activeSheetId;
    expect(deleteSheet(editor.doc, first)).toBeNull();
    expect(nextSheetName(editor.doc)).toBe('Sheet 2');
    editor.dispatch(addSheet(editor.doc));
    editor.dispatch(addSheet(editor.doc));
    expect(editor.doc.sheets.map((s) => s.name)).toEqual(['World', 'Sheet 2', 'Sheet 3']);
    const third = editor.doc.sheets[2]!.id;
    editor.dispatch(moveSheet(editor.doc, third, 0));
    expect(editor.doc.sheets.map((s) => s.name)).toEqual(['Sheet 3', 'World', 'Sheet 2']);
    editor.dispatch(setSheetProps(editor.doc, third, { name: 'Caves' }));
    editor.dispatch(deleteSheet(editor.doc, third));
    expect(editor.doc.sheets.map((s) => s.name)).toEqual(['World', 'Sheet 2']);
    editor.undo();
    editor.undo();
    editor.undo();
    expect(editor.doc.sheets.map((s) => s.name)).toEqual(['World', 'Sheet 2', 'Sheet 3']);
    editor.redo();
    editor.redo();
    editor.redo();
    expect(editor.doc.sheets.map((s) => s.name)).toEqual(['World', 'Sheet 2']);
  });

  it('each sheet keeps its own selection and active layer; deleting the shown sheet shows its neighbour', () => {
    const { editor, room } = setup();
    const world = editor.activeSheetId;
    const hall = room(rect(0, 0, 4, 3), 'Hall');
    editor.setSelection([hall.id]);
    editor.dispatch(addSheet(editor.doc, createSheet('Caves'), world));
    const caves = editor.doc.sheets[1]!.id;
    editor.setActiveSheet(caves);
    expect(editor.selection.size).toBe(0);
    const pit = room(rect(0, 0, 2, 2), 'Pit');
    editor.activeLayerId = editor.activeSheet.layers[0]!.id;
    editor.setActiveSheet(world);
    expect([...editor.selection]).toEqual([hall.id]);
    expect(editor.activeLayerId).toBe(editor.activeSheet.layers.find((l) => l.name === 'Rooms')!.id);
    editor.setActiveSheet(caves);
    expect(editor.activeLayerId).toBe(editor.activeSheet.layers[0]!.id);
    expect(editor.activeSheet.rooms.map((r) => r.id)).toEqual([pit.id]);
    editor.dispatch(deleteSheet(editor.doc, caves));
    expect(editor.activeSheetId).toBe(world);
    expect([...editor.selection]).toEqual([hall.id]);
  });

  it('undoing an edit on another sheet shows that sheet', () => {
    const { editor, room } = setup();
    const world = editor.activeSheetId;
    const hall = room(rect(0, 0, 4, 3), 'Hall');
    editor.dispatch(addSheet(editor.doc, createSheet('Caves')));
    const caves = editor.doc.sheets[1]!.id;
    editor.setActiveSheet(caves);
    // Undo "New sheet": the Caves sheet goes, so World is shown.
    editor.undo();
    expect(editor.activeSheetId).toBe(world);
    editor.redo();
    // Move the room on World, then undo and redo it from Caves: World is shown each time.
    editor.dispatch(moveRooms(editor.doc, world, [hall.id], C, 0));
    editor.setActiveSheet(caves);
    editor.undo();
    expect(editor.activeSheetId).toBe(world);
    expect(editor.activeSheet.rooms[0]!.parts[0]!.x).toBe(0);
    editor.setActiveSheet(caves);
    editor.redo();
    expect(editor.activeSheetId).toBe(world);
  });

  it('duplicating a sheet gives every item a new id and keeps every link between them', () => {
    const doc = parseProject(fixture('v4-icons.omnia.json'));
    const result = duplicateSheet(doc, doc.sheets[0]!.id)!;
    const next = result.command.apply(doc);
    const [a, b] = next.sheets;
    expect(b!.id).toBe(result.sheetId);
    expect(b!.name).toBe(`${a!.name} copy`);
    const ids = (s: typeof a) => [s!.id, ...s!.layers.map((x) => x.id), ...s!.regions.map((x) => x.id), ...s!.groups.map((x) => x.id), ...s!.rooms.flatMap((r) => [r.id, ...r.parts.map((p) => p.id)]), ...s!.doors.map((x) => x.id), ...s!.icons.map((x) => x.id), ...s!.notes.map((x) => x.id)];
    const before = new Set(ids(a));
    expect(ids(b).filter((id) => before.has(id))).toEqual([]);
    const copy = new Editor(next);
    copy.setActiveSheet(b!.id);
    const original = new Editor(doc);
    // The same tethers, connections and attachments, by position.
    expect(copy.index.tethers().length).toBe(original.index.tethers().length);
    expect(b!.doors.map((d) => b!.rooms.findIndex((r) => r.id === d.toRoomId))).toEqual(a!.doors.map((d) => a!.rooms.findIndex((r) => r.id === d.toRoomId)));
    expect(b!.icons.map((i) => b!.rooms.findIndex((r) => r.id === i.roomId))).toEqual(a!.icons.map((i) => a!.rooms.findIndex((r) => r.id === i.roomId)));
    expect(b!.regions.find((r) => r.parentId)!.parentId).toBe(b!.regions.find((r) => !r.parentId)!.id);
    // Unknown fields are kept.
    expect((b!.icons[2] as any).futureIconField).toEqual({ sound: 'chime' });
    expect(reIdSheet(a!).rooms[0]!.parts[0]!.x).toBe(a!.rooms[0]!.parts[0]!.x);
  });
});

describe('presets', () => {
  function arena() {
    const { editor, room } = setup();
    const sheetId = editor.activeSheetId;
    const key = createRequirement('Red Key', '#ff6b9e', 'key');
    editor.dispatch(addRequirement(editor.doc, key));
    const region = createRegion('Forest', '#7cf29c');
    editor.dispatch(addRegion(editor.doc, sheetId, region));
    const sub = createRegion('Upper Forest', null, region.id);
    editor.dispatch(addRegion(editor.doc, sheetId, sub));
    const a = room(rect(2, 3, 5, 4), 'Arena');
    const b = room(rect(7, 3, 3, 4), 'Corridor');
    editor.dispatch(moveRooms(editor.doc, sheetId, [], 0, 0));
    editor.dispatch(
      addDoors(editor.doc, sheetId, [createDoor({ layerId: editor.activeLayerId, roomId: a.id, partId: a.parts[0]!.id, side: 'e', offset: C, width: C, type: 'locked', requirementId: key.id })]),
    );
    editor.dispatch(addIcons(editor.doc, sheetId, [createIcon({ layerId: editor.activeLayerId, kind: 'key', x: 8.5 * C, y: 4.5 * C, size: C, givesRequirementId: key.id })]));
    editor.dispatch({
      label: 'region',
      apply: (d) => ({ ...d, sheets: d.sheets.map((s) => ({ ...s, rooms: s.rooms.map((r) => ({ ...r, regionId: r.id === a.id ? sub.id : region.id })) })) }),
      revert: (d) => d,
    });
    return { editor, a, b, key, region, sub };
  }

  it('saving the selection keeps rooms, doors, items, regions and keys, moved to the origin by whole cells', () => {
    const { editor, a, b } = arena();
    editor.setSelection([a.id, b.id]);
    expect(presetName(editor)).toBe('Preset 1');
    const p = presetFromSelection(editor, 'Arena')!;
    expect(p.rooms.map((r) => r.name)).toEqual(['Arena', 'Corridor']);
    expect(p.rooms[0]!.parts[0]).toMatchObject({ x: 0, y: 0 });
    expect(p.doors).toHaveLength(1);
    expect(p.icons).toHaveLength(1);
    expect(p.icons[0]).toMatchObject({ x: 6.5 * C, y: 1.5 * C });
    expect(p.regions.map((r) => r.name).sort()).toEqual(['Forest', 'Upper Forest']);
    expect(p.requirements.map((r) => r.name)).toEqual(['Red Key']);
    // One room selected: the preset is named after it.
    editor.setSelection([a.id]);
    expect(presetName(editor)).toBe('Arena');
    editor.setSelection([]);
    expect(presetFromSelection(editor)).toBeNull();
  });

  it('saving, renaming and deleting presets are undoable', () => {
    const { editor, a } = arena();
    editor.setSelection([a.id]);
    const p = presetFromSelection(editor)!;
    editor.dispatch(addPresets(editor.doc, [p]));
    editor.dispatch(renamePreset(editor.doc, p.id, 'Boss room'));
    expect(editor.doc.presets.map((x) => x.name)).toEqual(['Boss room']);
    editor.dispatch(deletePreset(editor.doc, p.id));
    expect(editor.doc.presets).toEqual([]);
    editor.undo();
    editor.undo();
    expect(editor.doc.presets.map((x) => x.name)).toEqual(['Arena']);
  });

  it('placing a preset makes new copies with doors connected and items in their rooms, as one undo step', () => {
    const { editor, a, b } = arena();
    editor.setSelection([a.id, b.id]);
    const p = presetFromSelection(editor)!;
    const depth = editor.undoDepth;
    const placed = placePreset(editor.doc, editor.activeSheetId, p, 20 * C, 0, editor.activeLayerId)!;
    editor.dispatch(placed.command, { touched: placed.roomIds, select: placed.select });
    expect(editor.undoDepth).toBe(depth + 1);
    const sheet = editor.activeSheet;
    expect(sheet.rooms).toHaveLength(4);
    const [ca, cb] = sheet.rooms.slice(2);
    expect(ca!.id).not.toBe(a.id);
    expect(ca!.parts[0]).toMatchObject({ x: 20 * C, y: 0 });
    expect(ca!.regionId).toBe(sheet.rooms[0]!.regionId);
    const door = sheet.doors.find((d) => d.roomId === ca!.id)!;
    expect(door.toRoomId).toBe(cb!.id);
    expect(door.requirementId).toBe(editor.doc.requirements[0]!.id);
    const icon = sheet.icons.find((i) => i.roomId === cb!.id)!;
    expect(icon.givesRequirementId).toBe(editor.doc.requirements[0]!.id);
    expect(editor.doc.requirements).toHaveLength(1);
    expect(sheet.regions).toHaveLength(2);
    expect(new Set(editor.selection)).toEqual(new Set([ca!.id, cb!.id, icon.id]));
    // Two locked doors, two keys that open them: every door is tethered to every key.
    expect(editor.index.tethers()).toHaveLength(4);
    editor.undo();
    expect(editor.activeSheet.rooms).toHaveLength(2);
  });

  it('placing on another project adds the regions (with parents) and keys it needs, matching by name first', () => {
    const { editor, a, b } = arena();
    editor.setSelection([a.id, b.id]);
    const p = presetFromSelection(editor)!;
    const other = setup();
    // This project already has a "Forest" region (another id) but no Upper Forest and no keys.
    const forest = createRegion('Forest', '#123456');
    other.editor.dispatch(addRegion(other.editor.doc, other.editor.activeSheetId, forest));
    const placed = placePreset(other.editor.doc, other.editor.activeSheetId, p, 0, 0, other.editor.activeLayerId)!;
    other.editor.dispatch(placed.command, { select: placed.select });
    const sheet = other.editor.activeSheet;
    const upper = sheet.regions.find((r) => r.name === 'Upper Forest')!;
    expect(sheet.regions).toHaveLength(2);
    expect(upper.parentId).toBe(forest.id);
    expect(sheet.rooms.map((r) => r.regionId)).toEqual([upper.id, forest.id]);
    expect(other.editor.doc.requirements.map((r) => r.name)).toEqual(['Red Key']);
    expect(sheet.doors[0]!.requirementId).toBe(other.editor.doc.requirements[0]!.id);
    // The whole placement is one undo step.
    other.editor.undo();
    expect(other.editor.activeSheet.regions).toHaveLength(1);
    expect(other.editor.doc.requirements).toHaveLength(0);
  });

  it('library files round-trip, keep unknown fields, and import with new ids and unique names', () => {
    const { editor, a } = arena();
    editor.setSelection([a.id]);
    const p = { ...presetFromSelection(editor)!, futureField: 7 } as any;
    const text = serializeLibrary({ presets: [p], levelPresets: [] });
    expect(JSON.parse(text)).toMatchObject({ format: 'omnia-presets', schemaVersion: CURRENT_SCHEMA_VERSION });
    const back = parseLibrary(text).presets;
    expect(back).toEqual([p]);
    editor.dispatch(addPresets(editor.doc, [p]));
    const imported = presetsToImport(editor.doc.presets, [...back, ...back]);
    expect(imported.map((x) => x.name)).toEqual(['Arena (2)', 'Arena (3)']);
    expect(imported[0]!.id).not.toBe(p.id);
    expect(uniqueName('A', ['A', 'A (2)'])).toBe('A (3)');
    expect(() => parseLibrary('{"format":"omnia-project","schemaVersion":5}')).toThrow(/not an Omnia preset library/);
    expect(() => parseLibrary(JSON.stringify({ format: 'omnia-presets', schemaVersion: 99, presets: [] }))).toThrow(/newer version/);
    // A library entry missing fields gets them.
    expect(parseLibrary(JSON.stringify({ format: 'omnia-presets', schemaVersion: 5, presets: [{ id: 'x', name: 'Bare' }] })).presets[0]).toMatchObject({ rooms: [], doors: [], requirements: [] });
  });
});

describe('schema 5', () => {
  it('the 4 to 5 migration gives presets empty contents and keeps unknown fields', () => {
    const out = MIGRATIONS[4]!({ schemaVersion: 4, presets: [{ id: 'p', name: 'Old', futureP: 1 }], sheets: [] }) as any;
    expect(out.presets[0]).toEqual({ id: 'p', name: 'Old', futureP: 1, rooms: [], groups: [], doors: [], icons: [], notes: [], regions: [], requirements: [] });
  });

  it('a v4 file opens with an empty preset list that saves and reopens unchanged', () => {
    const doc = parseProject(fixture('v4-icons.omnia.json'));
    expect(doc.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(doc.presets).toEqual([]);
    expect(parseProject(serializeProject(doc))).toEqual(doc);
  });

  it('the v5 sample reads back its two sheets and its preset, which places with its doors, icons and tether', () => {
    const doc = parseProject(fixture('v5-presets.omnia.json'));
    expect(doc.sheets.map((s) => s.name)).toEqual(['World', 'Underground']);
    const [p] = doc.presets;
    expect(p!.name).toBe('Arena and corridor');
    expect((p as any).futurePresetField).toEqual({ pinned: true });
    const editor = new Editor(doc);
    editor.setActiveSheet('sheet-2');
    const placed = placePreset(editor.doc, 'sheet-2', p!, 0, 0, editor.activeLayerId)!;
    editor.dispatch(placed.command, { select: placed.select });
    const sheet = editor.activeSheet;
    expect(sheet.rooms.map((r) => r.name)).toEqual(['Mantis Arena', 'Corridor']);
    expect(sheet.groups).toHaveLength(1);
    expect(sheet.regions.map((r) => r.name).sort()).toEqual(['Forest', 'Upper Forest']);
    expect(sheet.doors).toHaveLength(3);
    // Same project: the keys are matched by id, not added again.
    expect(editor.doc.requirements).toHaveLength(2);
    expect(editor.index.tethers()).toHaveLength(1);
    expect(parseProject(serializeProject(editor.doc))).toEqual(editor.doc);
  });
});

describe('autosave and recovery', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  function saved(store: MemoryStore) {
    return store.current ? parseProject(store.current.json) : null;
  }

  it('saves about a second after the last change, not during a gesture', async () => {
    const store = new MemoryStore();
    const { editor, room } = setup();
    const session = new ProjectSession(editor);
    const auto = new Autosaver(editor, store, () => session.meta(), { delay: 1000 });
    const hall = room(rect(0, 0, 4, 3), 'Hall');
    expect(auto.state).toBe('pending');
    await vi.advanceTimersByTimeAsync(500);
    expect(store.current).toBeNull();
    // A drag in progress holds the save back until it is over.
    editor.setPreview(moveRooms(editor.doc, editor.activeSheetId, [hall.id], C, 0));
    await vi.advanceTimersByTimeAsync(2000);
    expect(store.current).toBeNull();
    editor.commitPreview();
    await vi.advanceTimersByTimeAsync(1100);
    expect(saved(store)).toEqual(editor.doc);
    expect(auto.state).toBe('saved');
    expect(store.current!.dirty).toBe(true);
  });

  it('takes a snapshot at most every five minutes of editing, keeping the last 20', async () => {
    const store = new MemoryStore();
    let now = 0;
    const { editor, room } = setup();
    const auto = new Autosaver(editor, store, () => ({ dirty: true, fileName: null, handle: null }), { delay: 10, snapshotEvery: 300_000, keep: 20, now: () => now });
    for (let i = 0; i < 30; i++) {
      now += 100_000;
      room(rect(i * 5, 0, 4, 3), `R${i}`);
      await vi.advanceTimersByTimeAsync(20);
    }
    // 3,000 s of editing: a snapshot every 300 s = 10.
    expect(store.snapshots).toHaveLength(10);
    for (let i = 0; i < 40; i++) await auto.snapshot('Test');
    expect(store.snapshots).toHaveLength(20);
    const [newest] = await auto.listSnapshots();
    expect(newest!.reason).toBe('Test');
    expect(newest!.rooms).toBe(30);
  });

  it('reopens the autosave on start; an unreadable one is kept as a snapshot', async () => {
    const store = new MemoryStore();
    expect((await loadAutosave(store)).saved).toBeNull();
    const doc = parseProject(fixture('v5-presets.omnia.json'));
    store.current = { json: JSON.stringify(doc), savedAt: 1, dirty: true, fileName: 'World.omnia.json', handle: null };
    const back = await loadAutosave(store);
    expect(back.doc).toEqual(doc);
    expect(back.saved!.fileName).toBe('World.omnia.json');
    store.current = { ...store.current, json: '{ broken' };
    const fresh = await loadAutosave(store);
    expect(fresh.doc.sheets[0]!.rooms).toEqual([]);
    expect(store.snapshots[0]!.json).toBe('{ broken');
    expect(store.snapshots[0]!.info.name).toBe('Unreadable autosave');
  });

  it('New takes a snapshot first; recovering it brings the project back; both are undo-free replacements', async () => {
    vi.useRealTimers();
    const store = new MemoryStore();
    const { editor, room } = setup();
    const session = new ProjectSession(editor);
    const auto = new Autosaver(editor, store, () => session.meta(), { delay: 5 });
    session.autosaver = auto;
    room(rect(0, 0, 4, 3), 'Hall');
    const before = editor.doc;
    expect(session.dirty).toBe(true);
    await session.newProject();
    expect(editor.activeSheet.rooms).toEqual([]);
    expect(editor.canUndo).toBe(false);
    expect(session.dirty).toBe(false);
    const [snap] = await auto.listSnapshots();
    expect(snap).toMatchObject({ reason: 'Before starting a new world', rooms: 1 });
    expect(saved(store)!.sheets[0]!.rooms).toEqual([]);
    await session.recover(snap!.id);
    expect(editor.doc).toEqual(before);
    // A recovered snapshot is not what is in a file.
    expect(session.dirty).toBe(true);
    expect((await auto.listSnapshots())[0]!.reason).toBe('Before recovering a snapshot');
  });
});

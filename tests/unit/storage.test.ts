import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { moveRooms, removeRooms } from '../../src/commands/rooms';
import { setGrid, setScale, setScreenFrame, setSheetProps } from '../../src/commands/settings';
import { Editor } from '../../src/editor/editor';
import { createProject } from '../../src/model/project';
import { CURRENT_SCHEMA_VERSION } from '../../src/model/schema';
import { MIGRATIONS, migrate, ProjectFileError, type RawProject } from '../../src/storage/migrate';
import { parseProject, serializeProject } from '../../src/storage/serialize';

const FIXTURES = join(__dirname, '..', 'fixtures');
const fixture = (name: string) => readFileSync(join(FIXTURES, name), 'utf8');

/** Collects every key path whose name starts with "future" in a JSON value. */
function futurePaths(value: unknown, path = ''): string[] {
  if (Array.isArray(value)) return value.flatMap((v, i) => futurePaths(v, `${path}[${i}]`));
  if (value && typeof value === 'object') {
    return Object.entries(value).flatMap(([k, v]) => [
      ...(k.startsWith('future') ? [`${path}.${k}`] : []),
      ...futurePaths(v, `${path}.${k}`),
    ]);
  }
  return [];
}

describe('save then reopen', () => {
  it('a new project round-trips exactly', () => {
    const doc = createProject('Round trip');
    expect(parseProject(serializeProject(doc))).toEqual(doc);
  });

  it('a project edited through commands round-trips exactly', () => {
    const editor = new Editor(createProject());
    const sheetId = editor.activeSheetId;
    editor.dispatch(setGrid(editor.doc, { cellSize: 16, style: 'dots', color: '#123456', opacity: 0.3 }));
    editor.dispatch(setScale(editor.doc, { gamePixelsPerCell: 8 }));
    editor.dispatch(setScreenFrame(editor.doc, sheetId, { x: -160, y: 96, widthCells: 20 }));
    editor.dispatch(setSheetProps(editor.doc, sheetId, { mapBounds: { x: 0, y: 0, width: 640, height: 480 } }));
    const reopened = parseProject(serializeProject(editor.doc));
    expect(reopened).toEqual(editor.doc);
    // And the reopened project is immediately editable and undoable.
    const again = new Editor(reopened);
    again.dispatch(setGrid(again.doc, { cellSize: 64 }));
    again.undo();
    expect(again.doc).toEqual(reopened);
  });

  it('the file is human-readable JSON with format and schemaVersion first', () => {
    const text = serializeProject(createProject());
    expect(text.startsWith(`{\n  "format": "omnia-project",\n  "schemaVersion": ${CURRENT_SCHEMA_VERSION},`)).toBe(true);
  });
});

describe('fixtures from earlier builds', () => {
  const files = readdirSync(FIXTURES).filter((f) => f.endsWith('.omnia.json'));

  it('there is at least one fixture per schema version', () => {
    for (let v = 1; v <= CURRENT_SCHEMA_VERSION; v++) {
      expect(files.some((f) => f.startsWith(`v${v}-`))).toBe(true);
    }
  });

  for (const file of files) {
    it(`${file} opens, migrates to the current version and is editable`, () => {
      const doc = parseProject(fixture(file));
      expect(doc.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
      expect(doc.sheets.length).toBeGreaterThan(0);
      const editor = new Editor(doc);
      editor.dispatch(setGrid(editor.doc, { cellSize: 40 }));
      expect(parseProject(serializeProject(editor.doc)).settings.grid.cellSize).toBe(40);
    });
  }

  it('v1 rooms fixture reads back rooms, parts and the overlap between rooms 2 and 3', () => {
    const doc = parseProject(fixture('v1-rooms.omnia.json'));
    const sheet = doc.sheets[0]!;
    expect(sheet.rooms.map((r) => r.parts.length)).toEqual([1, 1, 2]);
    const editor = new Editor(doc);
    expect(editor.index.overlapPairCount).toBe(1);
    expect(editor.index.roomAt(10, 10)?.id).toBe('room-1');
  });

  it('a project with rooms edited through commands round-trips exactly', () => {
    const editor = new Editor(parseProject(fixture('v1-rooms.omnia.json')));
    editor.dispatch(moveRooms(editor.doc, editor.activeSheetId, ['room-3'], 64, 0));
    editor.dispatch(removeRooms(editor.doc, editor.activeSheetId, ['room-1']));
    expect(parseProject(serializeProject(editor.doc))).toEqual(editor.doc);
  });

  it('v1 files gain empty tags and notes on every room when upgraded to v2', () => {
    const doc = parseProject(fixture('v1-rooms.omnia.json'));
    for (const room of doc.sheets[0]!.rooms) {
      expect(room.tags).toEqual([]);
      expect(room.notes).toBe('');
    }
  });

  it('the v1 to v2 migration changes only rooms and keeps unknown fields', () => {
    const raw = JSON.parse(fixture('v1-unknown-fields.omnia.json'));
    const out = MIGRATIONS[1]!(raw) as any;
    expect(out.futureTopLevel).toEqual(raw.futureTopLevel);
    expect(out.sheets[0].futureLinks).toEqual(raw.sheets[0].futureLinks);
    expect(out.sheets[0].rooms[0].futureRoomField).toEqual({ music: 'theme-2' });
    expect(out.sheets[0].rooms[0].tags).toEqual([]);
    expect(raw.sheets[0].rooms[0].tags).toBeUndefined(); // the input is not changed
  });

  it('v2 requirements gain a kind when upgraded to v3, and nothing else changes', () => {
    const raw = JSON.parse(fixture('v2-requirements.omnia.json'));
    const doc = parseProject(fixture('v2-requirements.omnia.json'));
    expect(doc.requirements).toEqual(raw.requirements.map((r: object) => ({ ...r, kind: 'ability' })));
    expect(doc.settings.doorResize).toBe('stay');
    expect(doc.sheets[0]!.rooms).toEqual(raw.sheets[0].rooms.map((r: object) => ({ ...r, level: null })));
  });

  it('v3 doors read back attached to their walls, with their connection', () => {
    const editor = new Editor(parseProject(fixture('v3-doors.omnia.json')));
    const index = editor.index;
    const link = index.door('door-link')!;
    expect(link.door.toRoomId).toBe('room-2');
    expect(link.seg).toMatchObject({ axis: 'y', line: 256, from: 48, to: 80 });
    expect(link.onWall).toBe(true);
    expect(index.door('door-exit')!.door).toMatchObject({ type: 'locked', requirementId: 'req-red-key', toRoomId: null });
    expect(editor.doc.requirements.map((r) => r.kind)).toEqual(['key', 'ability']);
  });

  it('v3 files gain empty icon and note lists that stay empty, and the doors are unchanged', () => {
    const raw = JSON.parse(fixture('v3-doors.omnia.json'));
    const doc = parseProject(fixture('v3-doors.omnia.json'));
    expect(doc.sheets[0]!.icons).toEqual([]);
    expect(doc.sheets[0]!.notes).toEqual([]);
    expect(doc.sheets[0]!.doors).toEqual(raw.sheets[0].doors);
  });

  it('the 3 to 4 migration fills in missing icon and note fields and keeps unknown ones', () => {
    const out = MIGRATIONS[3]!({ schemaVersion: 3, sheets: [{ icons: [{ id: 'i', layerId: 'l', futureX: 1 }], notes: [{ id: 'n', layerId: 'l' }] }] }) as any;
    expect(out.sheets[0].icons[0]).toEqual({ id: 'i', layerId: 'l', futureX: 1, kind: 'enemy', x: 0, y: 0, size: 32, color: null, label: '', roomId: null, givesRequirementId: null });
    expect(out.sheets[0].notes[0]).toMatchObject({ kind: 'label', text: '', size: 16, roomId: null });
  });

  it('v4 icons and notes read back in their rooms, with the key tethered to its door', () => {
    const editor = new Editor(parseProject(fixture('v4-icons.omnia.json')));
    const index = editor.index;
    const sheet = editor.activeSheet;
    expect(sheet.icons.map((i) => i.roomId)).toEqual(['room-2', 'room-1', null]);
    expect((sheet.icons[2] as any).futureIconField).toEqual({ sound: 'chime' });
    expect(sheet.notes.map((n) => n.kind)).toEqual(['label', 'sticky']);
    expect(index.tethers()).toEqual([expect.objectContaining({ doorId: 'door-exit', iconId: 'icon-key', requirementId: 'req-red-key' })]);
    expect(index.unsourcedRequirements()).toEqual(['req-dash']);
    // Moving the arena carries its boss icon and sticky note.
    editor.dispatch(moveRooms(editor.doc, editor.activeSheetId, ['room-1'], 32, 0));
    expect(editor.activeSheet.icons[1]!.x).toBe(96);
    expect(editor.activeSheet.notes[1]!.x).toBe(128);
    expect(parseProject(serializeProject(editor.doc))).toEqual(editor.doc);
  });

  it('v2 baseline keeps regions, groups, multi-part rooms, tags and notes', () => {
    const doc = parseProject(fixture('v2-baseline.omnia.json'));
    const sheet = doc.sheets[0]!;
    expect(sheet.regions.map((r) => r.name)).toEqual(['Forest', 'Upper Forest']);
    expect(sheet.groups.map((g) => g.name)).toEqual(['Group 1']);
    expect(sheet.rooms[0]!.tags).toEqual(['boss', 'save']);
    expect(sheet.rooms[0]!.notes).toBe('Arena with a save bench nearby.');
    expect(sheet.rooms[0]!.parts).toHaveLength(2);
    expect(parseProject(serializeProject(doc))).toEqual(doc);
  });

  it('v1 baseline reads back the stored values', () => {
    const doc = parseProject(fixture('v1-baseline.omnia.json'));
    expect(doc.settings.scale.gamePixelsPerCell).toBe(16);
    expect(doc.sheets[0]!.screenFrame).toEqual({ visible: true, x: 64, y: 32, widthCells: 16, heightCells: 9 });
    expect(doc.sheets[0]!.layers.map((l) => l.name)).toEqual(['Reference', 'Rooms', 'Doors', 'Icons', 'Annotations']);
  });
});

describe('unknown fields are preserved', () => {
  const text = fixture('v1-unknown-fields.omnia.json');
  const expected = futurePaths(JSON.parse(text));

  it('the fixture really has unknown fields at many levels', () => {
    expect(expected.length).toBeGreaterThanOrEqual(10);
  });

  it('survive open and save', () => {
    const saved = JSON.parse(serializeProject(parseProject(text)));
    expect(futurePaths(saved)).toEqual(expected);
  });

  it('survive edits to the objects that hold them, and undo', () => {
    const editor = new Editor(parseProject(text));
    const sheetId = editor.activeSheetId;
    editor.dispatch(setGrid(editor.doc, { cellSize: 48, mode: 'snap' }));
    editor.dispatch(setScale(editor.doc, { gamePixelsPerCell: 12 }));
    editor.dispatch(setScreenFrame(editor.doc, sheetId, { x: 480, visible: true }));
    editor.dispatch(setSheetProps(editor.doc, sheetId, { name: 'Renamed' }));
    expect(futurePaths(JSON.parse(serializeProject(editor.doc)))).toEqual(expected);
    editor.undo();
    editor.undo();
    expect(futurePaths(JSON.parse(serializeProject(editor.doc)))).toEqual(expected);
  });

  it('a part of an unknown shape type is kept untouched', () => {
    const doc = parseProject(text);
    const parts = doc.sheets[0]!.rooms[0]!.parts as unknown as Record<string, unknown>[];
    expect(parts[1]).toEqual({ id: 'part-2', type: 'arc', cx: 96, cy: 32, r: 32, sweep: 180 });
  });

  it('an unknown theme id is kept in the file', () => {
    expect(parseProject(text).settings.themeId).toBe('a-theme-from-later');
  });
});

describe('migration', () => {
  // A made-up history (v0 -> v1 -> v2) proves the upgrade chain itself.
  const table = {
    0: (d: RawProject) => ({ ...d, renamed: d.oldName, oldName: undefined }),
    1: (d: RawProject) => ({ ...d, addedInV2: [] }),
  };

  it('runs every step in order and stamps the new version', () => {
    const out = migrate({ schemaVersion: 0, oldName: 'x', keepMe: 1 }, 2, table);
    expect(out).toMatchObject({ schemaVersion: 2, renamed: 'x', addedInV2: [], keepMe: 1 });
  });

  it('leaves current-version files alone', () => {
    const data = { schemaVersion: 2, a: 1 };
    expect(migrate(data, 2, table)).toBe(data);
  });

  it('refuses files from a newer build instead of damaging them', () => {
    expect(() => migrate({ schemaVersion: 3 }, 2, table)).toThrow(/newer version/);
    const future = JSON.parse(fixture('v1-baseline.omnia.json'));
    future.schemaVersion = CURRENT_SCHEMA_VERSION + 1;
    expect(() => parseProject(JSON.stringify(future))).toThrow(ProjectFileError);
  });

  it('reports a missing migration step', () => {
    expect(() => migrate({ schemaVersion: 0 }, 2, { 1: table[1] })).toThrow(/No migration from schema 0/);
  });
});

describe('bad files', () => {
  it.each([
    ['not JSON', 'hello'],
    ['an array', '[]'],
    ['no schemaVersion', '{"sheets": []}'],
    ['another format', '{"format": "something-else", "schemaVersion": 1}'],
    ['no sheets', '{"format": "omnia-project", "schemaVersion": 1, "sheets": []}'],
  ])('rejects %s with a clear error', (_name, text) => {
    expect(() => parseProject(text)).toThrow(ProjectFileError);
  });

  it('fills in missing known fields with defaults', () => {
    const doc = parseProject('{"format":"omnia-project","schemaVersion":1,"sheets":[{"name":"Only"}],"settings":{"grid":{"cellSize":10}}}');
    expect(doc.settings.grid.cellSize).toBe(10);
    expect(doc.settings.grid.majorEvery).toBe(4);
    expect(doc.sheets[0]!.screenFrame.widthCells).toBe(16);
    expect(doc.sheets[0]!.rooms).toEqual([]);
  });
});

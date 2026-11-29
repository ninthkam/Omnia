import { describe, expect, it } from 'vitest';
import { addDoors, addRequirement, createDoor, createRequirement, deleteRequirement, updateDoors } from '../../src/commands/doors';
import { addIcons, addNotes, createIcon, createNote, moveItems, removeItems, updateIcons } from '../../src/commands/items';
import { updateLayer } from '../../src/commands/layers';
import { detachParts, mergeRooms, setPartRect } from '../../src/commands/parts';
import { addRooms, moveRooms, removeRooms } from '../../src/commands/rooms';
import { parseClip, serializeClip } from '../../src/editor/clipboard';
import { addCopies, itemsToCopy, makeCopies } from '../../src/editor/copies';
import { Editor } from '../../src/editor/editor';
import { buildOutliner } from '../../src/editor/outliner';
import { placeCopies } from '../../src/editor/paste';
import { noteBounds } from '../../src/model/items';
import { clipSegment } from '../../src/render/items';
import { createProject } from '../../src/model/project';
import { createRoom } from '../../src/model/rooms';
import type { Icon, IconKind, Note, Rect, Room } from '../../src/model/types';
import { parseProject, serializeProject } from '../../src/storage/serialize';

const C = 32;
const rect = (x: number, y: number, w: number, h: number): Rect => ({ x: x * C, y: y * C, width: w * C, height: h * C });

function setup() {
  const editor = new Editor(createProject());
  const sheetId = editor.activeSheetId;
  const layer = (name: string) => editor.activeSheet.layers.find((l) => l.name === name)!.id;
  const room = (r: Rect, name: string): Room => {
    const x = createRoom(r, editor.activeLayerId, name);
    editor.dispatch(addRooms(sheetId, [x]));
    return x;
  };
  /** An icon centred at cell (cx, cy). */
  const icon = (cx: number, cy: number, kind: IconKind = 'enemy', extra: Partial<Icon> = {}): Icon => {
    const i = createIcon({ layerId: layer('Icons'), kind, x: cx * C, y: cy * C, size: C, ...extra });
    editor.dispatch(addIcons(editor.doc, sheetId, [i]));
    return i;
  };
  const note = (x: number, y: number, extra: Partial<Note> = {}): Note => {
    const n = createNote({ layerId: layer('Annotations'), kind: 'label', x: x * C, y: y * C, size: 16, text: 'Well', ...extra });
    editor.dispatch(addNotes(editor.doc, sheetId, [n]));
    return n;
  };
  const getIcon = (id: string) => editor.activeSheet.icons.find((i) => i.id === id);
  const getNote = (id: string) => editor.activeSheet.notes.find((n) => n.id === id);
  return { editor, sheetId, layer, room, icon, note, getIcon, getNote };
}

describe('icons and notes belong to the room they are in', () => {
  it('an icon placed in a room attaches to it and moves with it; one placed outside is loose', () => {
    const { editor, sheetId, room, icon, getIcon } = setup();
    const a = room(rect(0, 0, 6, 4), 'A');
    const inside = icon(2.5, 1.5);
    const outside = icon(10.5, 1.5);
    expect(getIcon(inside.id)!.roomId).toBe(a.id);
    expect(getIcon(outside.id)!.roomId).toBeNull();
    // Moving the room carries the icon, in the same undo step.
    const depth = editor.undoDepth;
    editor.dispatch(moveRooms(editor.doc, sheetId, [a.id], 3 * C, C));
    expect(getIcon(inside.id)).toMatchObject({ x: 5.5 * C, y: 2.5 * C });
    expect(getIcon(outside.id)).toMatchObject({ x: 10.5 * C, y: 1.5 * C });
    expect(editor.undoDepth).toBe(depth + 1);
    editor.undo();
    expect(getIcon(inside.id)).toMatchObject({ x: 2.5 * C, y: 1.5 * C });
  });

  it('resizing a room leaves its icons where they are, still attached', () => {
    const { editor, sheetId, room, icon, getIcon } = setup();
    const a = room(rect(0, 0, 6, 4), 'A');
    const i = icon(5.5, 1.5);
    editor.dispatch(setPartRect(editor.doc, sheetId, a.id, a.parts[0]!.id, rect(0, 0, 3, 4)));
    expect(getIcon(i.id)).toMatchObject({ x: 5.5 * C, y: 1.5 * C, roomId: a.id });
  });

  it('dragging an icon into another room attaches it there; out of every room makes it loose', () => {
    const { editor, sheetId, room, icon, getIcon } = setup();
    const a = room(rect(0, 0, 4, 4), 'A');
    const b = room(rect(6, 0, 4, 4), 'B');
    const i = icon(1.5, 1.5);
    expect(getIcon(i.id)!.roomId).toBe(a.id);
    editor.dispatch(moveItems(editor.doc, sheetId, [i.id], 6 * C, 0));
    expect(getIcon(i.id)!.roomId).toBe(b.id);
    editor.dispatch(moveItems(editor.doc, sheetId, [i.id], 0, 6 * C));
    expect(getIcon(i.id)!.roomId).toBeNull();
    // A room arriving under a loose icon does not take it: only moving the icon does.
    editor.dispatch(moveRooms(editor.doc, sheetId, [b.id], 0, 6 * C));
    expect(getIcon(i.id)!.roomId).toBeNull();
  });

  it('moving a room and its icon together moves the icon once', () => {
    const { editor, sheetId, room, icon, getIcon } = setup();
    const a = room(rect(0, 0, 4, 4), 'A');
    const i = icon(1.5, 1.5);
    const rooms = moveRooms(editor.doc, sheetId, [a.id], 2 * C, 0)!;
    const items = moveItems(rooms.apply(editor.doc), sheetId, [i.id], 2 * C, 0)!;
    editor.dispatch({ label: 'Move', apply: (d) => items.apply(rooms.apply(d)), revert: (d) => rooms.revert(items.revert(d)) });
    expect(getIcon(i.id)).toMatchObject({ x: 3.5 * C, roomId: a.id });
  });

  it('merging takes icons to the surviving room; detaching takes them with the part; deleting deletes them', () => {
    const { editor, sheetId, room, icon, note, getIcon, getNote } = setup();
    const a = room(rect(0, 0, 4, 4), 'A');
    const b = room(rect(4, 0, 4, 4), 'B');
    const i = icon(5.5, 1.5);
    const n = note(4.5, 2);
    expect(getNote(n.id)!.roomId).toBe(b.id);
    const merged = mergeRooms(editor.doc, sheetId, [a.id, b.id])!;
    editor.dispatch(merged.command);
    expect(getIcon(i.id)!.roomId).toBe(a.id);
    expect(getNote(n.id)!.roomId).toBe(a.id);
    const det = detachParts(editor.doc, sheetId, a.id, [b.parts[0]!.id])!;
    editor.dispatch(det.command);
    expect(getIcon(i.id)!.roomId).toBe(det.newRoomId);
    editor.dispatch(removeRooms(editor.doc, sheetId, [det.newRoomId]));
    expect(getIcon(i.id)).toBeUndefined();
    expect(getNote(n.id)).toBeUndefined();
    editor.undo();
    expect(getIcon(i.id)!.roomId).toBe(det.newRoomId);
  });

  it('an item attached to a room on a hidden layer is hidden with it; a locked Icons layer keeps icons from being picked', () => {
    const { editor, sheetId, room, icon, layer } = setup();
    const a = room(rect(0, 0, 4, 4), 'A');
    const i = icon(1.5, 1.5);
    expect(editor.index.itemAt({ x: 1.5 * C, y: 1.5 * C })?.kind).toBe('icon');
    editor.dispatch(updateLayer(editor.doc, sheetId, layer('Icons'), { locked: true }));
    expect(editor.index.isVisible(i.id) && !editor.index.isPickable(i.id)).toBe(true);
    expect(editor.index.itemAt({ x: 1.5 * C, y: 1.5 * C })).toBeNull();
    editor.undo();
    editor.dispatch(updateLayer(editor.doc, sheetId, a.layerId, { visible: false }));
    expect(editor.index.isVisible(i.id)).toBe(false);
  });

  it('notes pick before icons; a sticky note attaches by its middle, a label by where its text starts', () => {
    const { room, icon, note, getNote, editor } = setup();
    const a = room(rect(0, 0, 4, 4), 'A');
    icon(1.5, 1.5);
    const label = note(1, 1);
    const sticky = note(3, 3, { kind: 'sticky', width: 5 * C, height: 3 * C });
    expect(getNote(label.id)!.roomId).toBe(a.id);
    expect(getNote(sticky.id)!.roomId).toBeNull(); // its middle (5.5, 4.5) is outside A
    expect(editor.index.itemAt({ x: 1.2 * C, y: 1.2 * C })?.kind).toBe('note');
    expect(noteBounds(getNote(sticky.id)!)).toEqual(rect(3, 3, 5, 3));
    expect(noteBounds({ ...label, text: 'a\nb' }).height).toBe(2 * 16 * 1.25);
  });
});

describe('copying icons and notes', () => {
  it('copies of rooms bring the icons and notes in them; items copied alone land loose and attach where they land', () => {
    const { editor, sheetId, room, icon, note } = setup();
    const a = room(rect(0, 0, 4, 4), 'A');
    room(rect(20, 0, 4, 4), 'B');
    icon(1.5, 1.5, 'key');
    note(1, 3);
    const lone = icon(12.5, 1.5, 'save');
    const sheet = editor.activeSheet;
    const copies = makeCopies(sheet, [sheet.rooms[0]!], [], 10 * C, 0, editor.activeLayerId, [], itemsToCopy(sheet, [a.id]));
    editor.dispatch(addCopies(editor.doc, sheetId, copies, 'Paste'));
    expect(copies.icons).toHaveLength(1);
    const copyIcon = editor.activeSheet.icons.find((i) => i.id === copies.icons[0]!.id)!;
    expect(copyIcon).toMatchObject({ x: 11.5 * C, roomId: copies.rooms[0]!.id });
    expect(editor.activeSheet.notes.find((n) => n.id === copies.notes[0]!.id)!.roomId).toBe(copies.rooms[0]!.id);

    // Paste the lone icon over room B: it attaches to B.
    const clip = parseClip(serializeClip([], [], [], { icons: [editor.activeSheet.icons.find((i) => i.id === lone.id)!], notes: [] }))!;
    expect(clip.icons).toHaveLength(1);
    editor.dispatch(null);
    const ok = placeCopies(editor, { rooms: [], icons: clip.icons.map((i) => ({ ...i, x: 21.5 * C })) }, 0, null, 'Paste');
    expect(ok).toBe(true);
    const pasted = editor.activeSheet.icons.at(-1)!;
    expect(pasted.id).not.toBe(lone.id);
    expect(editor.index.room(pasted.roomId!)?.name).toBe('B');
    expect([...editor.selection]).toEqual([pasted.id]);
  });
});

describe('tethers', () => {
  it('run from each locked door or gate to every icon that gives what it needs', () => {
    const { editor, sheetId, room, icon } = setup();
    const a = room(rect(0, 0, 4, 4), 'A');
    const key = createRequirement('Red Key', '#ff0000', 'key');
    const dash = createRequirement('Dash', '#00ffff', 'ability');
    editor.dispatch(addRequirement(editor.doc, key));
    editor.dispatch(addRequirement(editor.doc, dash));
    const doorsLayer = editor.activeSheet.layers.find((l) => l.name === 'Doors')!.id;
    const door = createDoor({ layerId: doorsLayer, roomId: a.id, partId: a.parts[0]!.id, side: 'e', offset: C, width: C, type: 'locked', requirementId: key.id });
    const gate = createDoor({ layerId: doorsLayer, roomId: a.id, partId: a.parts[0]!.id, side: 'n', offset: C, width: C, type: 'gate', requirementId: dash.id });
    editor.dispatch(addDoors(editor.doc, sheetId, [door, gate]));
    expect(editor.index.tethers()).toEqual([]);
    expect(editor.index.unsourcedRequirements().sort()).toEqual([key.id, dash.id].sort());

    const k1 = icon(10.5, 1.5, 'key', { givesRequirementId: key.id });
    const k2 = icon(10.5, 8.5, 'key', { givesRequirementId: key.id });
    const t = editor.index.tethers();
    expect(t.map((x) => x.iconId).sort()).toEqual([k1.id, k2.id].sort());
    expect(t[0]).toMatchObject({ doorId: door.id, requirementId: key.id, a: { x: 4 * C, y: 1.5 * C } });
    expect(editor.index.unsourcedRequirements()).toEqual([dash.id]);

    // A door that no longer needs it loses its tethers; moving the room moves the line's end.
    editor.dispatch(moveRooms(editor.doc, sheetId, [a.id], C, 0));
    expect(editor.index.tethers()[0]!.a).toEqual({ x: 5 * C, y: 1.5 * C });
    editor.dispatch(updateDoors(editor.doc, sheetId, [door.id], { type: 'open' }, 'Type'));
    expect(editor.index.tethers()).toEqual([]);
    editor.undo();

    // Deleting the key leaves the icons giving nothing (and undo brings it back).
    editor.dispatch(deleteRequirement(editor.doc, key.id));
    expect(editor.activeSheet.icons.every((i) => i.givesRequirementId === null)).toBe(true);
    expect(editor.index.tethers()).toEqual([]);
    editor.undo();
    expect(editor.index.tethers()).toHaveLength(2);
    // Clearing what an icon gives removes its tether.
    editor.dispatch(updateIcons(editor.doc, sheetId, [k2.id], { givesRequirementId: null }, 'Gives'));
    expect(editor.index.tethers()).toHaveLength(1);
  });

  it('the outliner lists keys and abilities with no source, loose items, and items under their room', () => {
    const { editor, room, icon, note, sheetId } = setup();
    const a = room(rect(0, 0, 4, 4), 'Hall');
    const key = createRequirement('Red Key', '#ff0000', 'key');
    editor.dispatch(addRequirement(editor.doc, key));
    const doorsLayer = editor.activeSheet.layers.find((l) => l.name === 'Doors')!.id;
    editor.dispatch(addDoors(editor.doc, sheetId, [createDoor({ layerId: doorsLayer, roomId: a.id, partId: a.parts[0]!.id, side: 'e', offset: C, width: C, type: 'locked', requirementId: key.id })]));
    icon(1.5, 1.5, 'boss', { label: 'Hollow Warden' });
    note(10, 10, { text: 'Secret area here' });
    const build = (query = '', open = new Set<string>()) =>
      buildOutliner({
        sheet: editor.activeSheet,
        overlaps: [],
        closed: new Set(),
        query,
        requirements: editor.doc.requirements,
        openRooms: open,
        unsourced: editor.index.unsourcedRequirements(),
      }).rows;
    const rows = build();
    expect(rows.find((r) => r.kind === 'room')).toMatchObject({ name: 'Hall', doors: 1, items: 1 });
    expect(rows.map((r) => r.kind)).toEqual(['room', 'looseHead', 'note', 'unsourcedHead', 'unsourced']);
    expect(build('', new Set([a.id])).map((r) => r.kind)).toEqual(['room', 'door', 'icon', 'looseHead', 'note', 'unsourcedHead', 'unsourced']);
    // Search finds icon labels and kinds, and note text.
    expect(build('warden').map((r) => r.kind)).toEqual(['room', 'icon']);
    expect(build('secret').map((r) => r.kind)).toEqual(['looseHead', 'note']);
  });
});

describe('drawing tethers', () => {
  it('only the part of a tether inside the view is drawn', () => {
    const view = { x: 0, y: 0, width: 100, height: 100 };
    expect(clipSegment({ x: -100, y: 50 }, { x: 200, y: 50 }, view)).toEqual([
      { x: 0, y: 50 },
      { x: 100, y: 50 },
    ]);
    expect(clipSegment({ x: 10, y: 10 }, { x: 20, y: 20 }, view)).toEqual([
      { x: 10, y: 10 },
      { x: 20, y: 20 },
    ]);
    expect(clipSegment({ x: -10, y: -10 }, { x: -5, y: 200 }, view)).toBeNull();
  });
});

describe('saving icons and notes', () => {
  it('icons and notes round-trip through save and open', () => {
    const { editor, room, icon, note } = setup();
    room(rect(0, 0, 4, 4), 'A');
    icon(1.5, 1.5, 'shop', { label: 'Sly', color: '#ffd166' });
    note(0, 5, { kind: 'sticky', width: 160, height: 96, text: 'Line one\nLine two' });
    const reopened = parseProject(serializeProject(editor.doc));
    expect(reopened).toEqual(editor.doc);
  });

  it('removing items is one undo step', () => {
    const { editor, sheetId, icon, note } = setup();
    const i = icon(1.5, 1.5);
    const n = note(3, 3);
    const before = editor.doc;
    editor.dispatch(removeItems(editor.doc, sheetId, [i.id, n.id]));
    expect(editor.activeSheet.icons).toEqual([]);
    expect(editor.activeSheet.notes).toEqual([]);
    editor.undo();
    expect(editor.doc).toEqual(before);
  });
});

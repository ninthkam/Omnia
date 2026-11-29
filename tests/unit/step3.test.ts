import { describe, expect, it } from 'vitest';
import { groupRooms, ungroup } from '../../src/commands/groups';
import { addPart, detachParts, mergeRooms, moveParts, removeParts, setPartRect } from '../../src/commands/parts';
import { addRegion, createRegion, deleteRegion, updateRegion } from '../../src/commands/regions';
import { addRooms, removeRooms, setRoomProps } from '../../src/commands/rooms';
import { runAction } from '../../src/editor/actions';
import { parseClip, serializeClip } from '../../src/editor/clipboard';
import { wholeGroups } from '../../src/editor/copies';
import { Editor } from '../../src/editor/editor';
import { placeCopies } from '../../src/editor/paste';
import { createProject } from '../../src/model/project';
import { descendantIds, nextPaletteColor, regionColor, regionMap, regionTree, roomDisplayColor, validParents } from '../../src/model/regions';
import { createRoom, roomBounds } from '../../src/model/rooms';
import { regionLabelVisible } from '../../src/render/rooms';

const C = 32;

function setup(rects: [number, number, number, number][]) {
  const editor = new Editor(createProject());
  const rooms = rects.map(([x, y, w, h], i) => createRoom({ x: x * C, y: y * C, width: w * C, height: h * C }, editor.activeLayerId, `Room ${i + 1}`));
  editor.dispatch(addRooms(editor.activeSheetId, rooms));
  return { editor, sheetId: editor.activeSheetId, ids: rooms.map((r) => r.id) };
}
const room = (e: Editor, id: string) => e.index.room(id)!;

describe('parts', () => {
  it('add, move, resize and delete parts; each is one undo step', () => {
    const { editor, sheetId, ids } = setup([[0, 0, 4, 2]]);
    const id = ids[0]!;
    editor.dispatch(addPart(editor.doc, sheetId, id, { x: 0, y: 2 * C, width: 2 * C, height: 2 * C }, 'p2'));
    expect(room(editor, id).parts.map((p) => p.id)).toContain('p2');
    expect(roomBounds(room(editor, id))).toEqual({ x: 0, y: 0, width: 4 * C, height: 4 * C });
    editor.dispatch(moveParts(editor.doc, sheetId, id, ['p2'], C, 0));
    editor.dispatch(setPartRect(editor.doc, sheetId, id, 'p2', { x: C, y: 2 * C, width: 3 * C, height: C }));
    editor.dispatch(removeParts(editor.doc, sheetId, id, ['p2']));
    expect(room(editor, id).parts).toHaveLength(1);
    for (let i = 0; i < 4; i++) editor.undo();
    expect(room(editor, id).parts).toHaveLength(1);
    expect(editor.undoDepth).toBe(1);
  });

  it('deleting the last part deletes the room', () => {
    const { editor, sheetId, ids } = setup([[0, 0, 2, 2]]);
    editor.dispatch(removeParts(editor.doc, sheetId, ids[0]!, [room(editor, ids[0]!).parts[0]!.id]));
    expect(editor.activeSheet.rooms).toHaveLength(0);
  });

  it('merge keeps the first-drawn room and gathers every part; overlaps between them go away', () => {
    const { editor, sheetId, ids } = setup([
      [0, 0, 4, 4],
      [3, 0, 4, 4],
      [10, 0, 2, 2],
    ]);
    editor.dispatch(setRoomProps(editor.doc, sheetId, [ids[0]!], { tags: ['keep'] }, 'tags'));
    expect(editor.index.overlapPairCount).toBe(1);
    const m = mergeRooms(editor.doc, sheetId, [ids[1]!, ids[0]!])!;
    expect(m.survivorId).toBe(ids[0]);
    editor.dispatch(m.command);
    expect(editor.activeSheet.rooms.map((r) => r.id)).toEqual([ids[0], ids[2]]);
    expect(room(editor, ids[0]!).parts).toHaveLength(2);
    expect(room(editor, ids[0]!).tags).toEqual(['keep']);
    expect(editor.index.overlapPairCount).toBe(0);
    editor.undo();
    expect(editor.activeSheet.rooms.map((r) => r.id)).toEqual(ids);
    expect(mergeRooms(editor.doc, sheetId, [ids[0]!])).toBeNull();
  });

  it('detach moves parts into a new room with the same region, layer and colour', () => {
    const { editor, sheetId, ids } = setup([[0, 0, 4, 2]]);
    editor.dispatch(setRoomProps(editor.doc, sheetId, ids, { color: '#ff0000', notes: 'x' }, 'c'));
    editor.dispatch(addPart(editor.doc, sheetId, ids[0]!, { x: 0, y: 2 * C, width: C, height: C }, 'p2'));
    const d = detachParts(editor.doc, sheetId, ids[0]!, ['p2'])!;
    editor.dispatch(d.command);
    const fresh = room(editor, d.newRoomId);
    expect(fresh.parts.map((p) => p.id)).toEqual(['p2']);
    expect(fresh.color).toBe('#ff0000');
    expect(fresh.notes).toBe('');
    expect(fresh.name).toBe('Room 2');
    expect(room(editor, ids[0]!).parts).toHaveLength(1);
    // Detaching every part is refused: they already are a room.
    expect(detachParts(editor.doc, sheetId, d.newRoomId, ['p2'])).toBeNull();
  });
});

describe('regions', () => {
  it('colour flows down: room, then region, then parent regions, then the theme', () => {
    const forest = createRegion('Forest', '#00ff00');
    const upper = createRegion('Upper', null, forest.id);
    const top = createRegion('Top', null, upper.id);
    const map = regionMap([forest, upper, top]);
    expect(regionColor(map, top.id)).toBe('#00ff00');
    const r = { ...createRoom({ x: 0, y: 0, width: 1, height: 1 }, 'l', 'R'), regionId: top.id };
    expect(roomDisplayColor(r, map, '#theme')).toBe('#00ff00');
    expect(roomDisplayColor({ ...r, color: '#123456' }, map, '#theme')).toBe('#123456');
    expect(roomDisplayColor({ ...r, regionId: null }, map, '#theme')).toBe('#theme');
    expect(regionTree([top, upper, forest]).map((x) => [x.region.name, x.depth])).toEqual([
      ['Forest', 0],
      ['Upper', 1],
      ['Top', 2],
    ]);
  });

  it('a region cannot be moved inside itself or its own subregions', () => {
    const { editor, sheetId } = setup([]);
    const a = createRegion('A', '#111111');
    const b = createRegion('B', null, a.id);
    editor.dispatch(addRegion(editor.doc, sheetId, a));
    editor.dispatch(addRegion(editor.doc, sheetId, b));
    expect(updateRegion(editor.doc, sheetId, a.id, { parentId: b.id })).toBeNull();
    expect(validParents(editor.activeSheet.regions, a.id)).toEqual([]);
    expect([...descendantIds(editor.activeSheet.regions, a.id)].sort()).toEqual([a.id, b.id].sort());
  });

  it('new region from selection assigns the rooms in one undo step', () => {
    const { editor, sheetId, ids } = setup([
      [0, 0, 2, 2],
      [3, 0, 2, 2],
    ]);
    const region = createRegion('Hub', '#abcdef');
    editor.dispatch(addRegion(editor.doc, sheetId, region, ids));
    expect(editor.activeSheet.rooms.every((r) => r.regionId === region.id)).toBe(true);
    expect(editor.index.roomColor(room(editor, ids[0]!), '#fff')).toBe('#abcdef');
    editor.undo();
    expect(editor.activeSheet.regions).toEqual([]);
    expect(editor.activeSheet.rooms.every((r) => r.regionId === null)).toBe(true);
  });

  it('deleting a region moves its subregions up and leaves its rooms without a region', () => {
    const { editor, sheetId, ids } = setup([[0, 0, 2, 2]]);
    const a = createRegion('A', '#111111');
    const b = createRegion('B', null, a.id);
    const c = createRegion('C', null, b.id);
    for (const r of [a, b, c]) editor.dispatch(addRegion(editor.doc, sheetId, r));
    editor.dispatch(setRoomProps(editor.doc, sheetId, ids, { regionId: b.id }, 'set'));
    editor.dispatch(deleteRegion(editor.doc, sheetId, b.id));
    expect(editor.activeSheet.regions.find((r) => r.id === c.id)!.parentId).toBe(a.id);
    expect(room(editor, ids[0]!).regionId).toBeNull();
    editor.undo();
    expect(room(editor, ids[0]!).regionId).toBe(b.id);
    expect(editor.activeSheet.regions.find((r) => r.id === c.id)!.parentId).toBe(b.id);
  });

  it('region layout covers rooms in nested regions and knows the depth', () => {
    const { editor, sheetId, ids } = setup([
      [0, 0, 2, 2],
      [10, 5, 2, 2],
    ]);
    const a = createRegion('A', '#111111');
    const b = createRegion('B', null, a.id);
    editor.dispatch(addRegion(editor.doc, sheetId, a, [ids[0]!]));
    editor.dispatch(addRegion(editor.doc, sheetId, b, [ids[1]!]));
    const layout = editor.index.regionLayout();
    expect(layout.get(a.id)).toEqual({ bounds: { x: 0, y: 0, width: 12 * C, height: 7 * C }, depth: 0 });
    expect(layout.get(b.id)).toEqual({ bounds: { x: 10 * C, y: 5 * C, width: 2 * C, height: 2 * C }, depth: 1 });
  });

  it('new top-level regions take the next unused palette colour', () => {
    expect(nextPaletteColor([createRegion('A', '#aaaaaa')], ['#AAAAAA', '#bbbbbb'])).toBe('#bbbbbb');
  });

  it('region titles show only when the region is a sensible size on screen', () => {
    expect(regionLabelVisible(300, 80, 1200)).toBe(true);
    expect(regionLabelVisible(90, 80, 1200)).toBe(false); // too small for the text / view
    expect(regionLabelVisible(2500, 80, 1200)).toBe(false); // zoomed in past it
    // One level at a time: a parent with labelled subregions hands over at 90% of the view...
    expect(regionLabelVisible(1000, 80, 1200, true)).toBe(true);
    expect(regionLabelVisible(1100, 80, 1200, true)).toBe(false);
    // ...and the subregions only appear once the parent is past that point.
    expect(regionLabelVisible(300, 80, 1200, false, 1000)).toBe(false);
    expect(regionLabelVisible(300, 80, 1200, false, 1100)).toBe(true);
  });
});

describe('groups', () => {
  it('group and ungroup are single undo steps; deleting all members removes the group', () => {
    const { editor, sheetId, ids } = setup([
      [0, 0, 2, 2],
      [3, 0, 2, 2],
      [6, 0, 2, 2],
    ]);
    const g = groupRooms(editor.doc, sheetId, [ids[0]!, ids[1]!])!;
    editor.dispatch(g.command);
    expect(editor.index.groupMembers(g.groupId)).toEqual([ids[0], ids[1]]);
    // Regrouping moves rooms into the new group and drops the emptied one.
    const g2 = groupRooms(editor.doc, sheetId, [ids[0]!, ids[1]!, ids[2]!])!;
    editor.dispatch(g2.command);
    expect(editor.activeSheet.groups.map((x) => x.id)).toEqual([g2.groupId]);
    editor.dispatch(removeRooms(editor.doc, sheetId, ids));
    expect(editor.activeSheet.groups).toEqual([]);
    editor.undo();
    expect(editor.activeSheet.groups.map((x) => x.id)).toEqual([g2.groupId]);
    editor.dispatch(ungroup(editor.doc, sheetId, [g2.groupId]));
    expect(editor.activeSheet.rooms.every((r) => r.groupId === null)).toBe(true);
    expect(groupRooms(editor.doc, sheetId, [ids[0]!])).toBeNull();
  });

  it('copying a whole group pastes a new group; copying part of one pastes ungrouped rooms', () => {
    const { editor, sheetId, ids } = setup([
      [0, 0, 2, 2],
      [3, 0, 2, 2],
    ]);
    editor.dispatch(groupRooms(editor.doc, sheetId, ids)!.command);
    const sheet = editor.activeSheet;
    const whole = parseClip(serializeClip(sheet.rooms, wholeGroups(sheet, ids)))!;
    expect(whole.groups).toHaveLength(1);
    placeCopies(editor, { rooms: whole.rooms, groups: whole.groups }, 1, null, 'Paste');
    expect(editor.activeSheet.groups).toHaveLength(2);
    const pasted = editor.activeSheet.rooms.slice(2);
    expect(new Set(pasted.map((r) => r.groupId)).size).toBe(1);
    expect(pasted[0]!.groupId).not.toBe(sheet.rooms[0]!.groupId);

    expect(wholeGroups(editor.activeSheet, [ids[0]!])).toEqual([]);
    placeCopies(editor, { rooms: [room(editor, ids[0]!)] }, 1, null, 'Paste');
    expect(editor.activeSheet.rooms.at(-1)!.groupId).toBeNull();
  });
});

describe('editing contexts', () => {
  it('Esc steps out: parts, then group, then the map', () => {
    const { editor, sheetId, ids } = setup([
      [0, 0, 2, 2],
      [3, 0, 2, 2],
    ]);
    const g = groupRooms(editor.doc, sheetId, ids)!;
    editor.dispatch(g.command);
    editor.enterGroup(g.groupId, [ids[0]!]);
    editor.enterParts(ids[0]!);
    expect(editor.context).toEqual({ kind: 'parts', roomId: ids[0], groupId: g.groupId });
    runAction('cancel', editor, null);
    expect(editor.context).toEqual({ kind: 'group', groupId: g.groupId });
    runAction('cancel', editor, null);
    expect(editor.context.kind).toBe('map');
    expect([...editor.selection].sort()).toEqual([...ids].sort());
  });

  it('in part editing, Delete, nudge and select-all act on parts', () => {
    const { editor, sheetId, ids } = setup([[0, 0, 4, 2]]);
    editor.dispatch(addPart(editor.doc, sheetId, ids[0]!, { x: 0, y: 2 * C, width: C, height: C }, 'p2'));
    editor.enterParts(ids[0]!, ['p2']);
    runAction('nudgeCell.right', editor, null);
    expect(room(editor, ids[0]!).parts[1]).toMatchObject({ x: C, y: 2 * C });
    runAction('edit.selectAll', editor, null);
    expect(editor.partSelection.size).toBe(2);
    editor.setPartSelection(['p2']);
    runAction('edit.delete', editor, null);
    expect(room(editor, ids[0]!).parts).toHaveLength(1);
  });

  it('undoing the creation of the room being edited returns to the map', () => {
    const { editor, ids } = setup([[0, 0, 2, 2]]);
    editor.enterParts(ids[0]!);
    editor.undo();
    expect(editor.context.kind).toBe('map');
  });

  it('merge and group shortcuts work on the selection', () => {
    const { editor, ids } = setup([
      [0, 0, 2, 2],
      [2, 0, 2, 2],
      [6, 0, 2, 2],
    ]);
    editor.setSelection([ids[0]!, ids[1]!]);
    runAction('edit.merge', editor, null);
    expect(editor.activeSheet.rooms).toHaveLength(2);
    expect([...editor.selection]).toEqual([ids[0]]);
    editor.setSelection([ids[0]!, ids[2]!]);
    runAction('edit.group', editor, null);
    expect(editor.activeSheet.groups).toHaveLength(1);
    runAction('edit.ungroup', editor, null);
    expect(editor.activeSheet.groups).toHaveLength(0);
  });
});

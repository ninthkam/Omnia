import { describe, expect, it } from 'vitest';
import { addLayer, deleteLayer, layerItemCount, moveLayer, nextLayerName, updateLayer } from '../../src/commands/layers';
import { addRegion, createRegion } from '../../src/commands/regions';
import { addRooms, setRoomProps } from '../../src/commands/rooms';
import { groupRooms } from '../../src/commands/groups';
import { Editor } from '../../src/editor/editor';
import { buildOutliner, NO_REGION, OVERLAPS, type OutlinerRow } from '../../src/editor/outliner';
import { SheetIndex } from '../../src/editor/sheetIndex';
import { alignmentGuides, ALL_PROBES, handleProbes, nearestGaps, smartSnap } from '../../src/geometry/smartSnap';
import { createProject } from '../../src/model/project';
import { createRoom } from '../../src/model/rooms';
import type { Project, Rect, Room, Sheet } from '../../src/model/types';
import { rng } from './helpers/rng';

const C = 32;
const rect = (x: number, y: number, w: number, h: number): Rect => ({ x: x * C, y: y * C, width: w * C, height: h * C });

function setup(): { editor: Editor; sheetId: string; layer: (name: string) => string } {
  const editor = new Editor(createProject());
  const sheetId = editor.activeSheetId;
  const layer = (name: string) => editor.activeSheet.layers.find((l) => l.name === name)!.id;
  return { editor, sheetId, layer };
}

function addRoom(editor: Editor, r: Rect, name: string, layerId = editor.activeLayerId): Room {
  const room = createRoom(r, layerId, name);
  editor.dispatch(addRooms(editor.activeSheetId, [room]));
  return room;
}

describe('layer commands', () => {
  it('add, rename, hide, lock, set opacity and reorder are each one undo step', () => {
    const { editor, sheetId, layer } = setup();
    const names = () => editor.activeSheet.layers.map((l) => l.name);
    expect(names()).toEqual(['Reference', 'Rooms', 'Doors', 'Icons', 'Annotations']);
    expect(nextLayerName(editor.activeSheet.layers)).toBe('Layer 1');

    editor.dispatch(addLayer(editor.doc, sheetId, undefined, 2));
    expect(names()).toEqual(['Reference', 'Rooms', 'Layer 1', 'Doors', 'Icons', 'Annotations']);
    const rooms = layer('Rooms');
    for (const patch of [{ visible: false }, { locked: true }, { opacity: 0.5 }, { name: 'Main' }]) {
      const depth = editor.undoDepth;
      editor.dispatch(updateLayer(editor.doc, sheetId, rooms, patch));
      expect(editor.undoDepth).toBe(depth + 1);
    }
    expect(editor.activeSheet.layers[1]).toMatchObject({ name: 'Main', visible: false, locked: true, opacity: 0.5 });
    expect(editor.undoLabel).toBe('Rename layer');
    expect(updateLayer(editor.doc, sheetId, rooms, { name: 'Main' })).toBeNull(); // no-op

    editor.dispatch(moveLayer(editor.doc, sheetId, rooms, 5));
    expect(names().at(-1)).toBe('Main');
    for (let i = 0; i < 6; i++) editor.undo();
    expect(names()).toEqual(['Reference', 'Rooms', 'Doors', 'Icons', 'Annotations']);
  });

  it('deleting a layer deletes its rooms (undoable); the last layer cannot be deleted', () => {
    const { editor, sheetId, layer } = setup();
    const a = addRoom(editor, rect(0, 0, 2, 2), 'A', layer('Rooms'));
    const b = addRoom(editor, rect(4, 0, 2, 2), 'B', layer('Rooms'));
    addRoom(editor, rect(8, 0, 2, 2), 'C', layer('Reference'));
    editor.dispatch(groupRooms(editor.doc, sheetId, [a.id, b.id])!.command);
    expect(layerItemCount(editor.activeSheet, layer('Rooms'))).toBe(2);

    editor.dispatch(deleteLayer(editor.doc, sheetId, layer('Rooms')));
    expect(editor.activeSheet.rooms.map((r) => r.name)).toEqual(['C']);
    expect(editor.activeSheet.groups).toEqual([]); // emptied group goes too
    expect(editor.activeSheet.layers.map((l) => l.name)).not.toContain('Rooms');
    editor.undo();
    expect(editor.activeSheet.rooms.map((r) => r.name)).toEqual(['A', 'B', 'C']);
    expect(editor.activeSheet.groups).toHaveLength(1);

    for (const l of editor.activeSheet.layers.slice(1)) editor.dispatch(deleteLayer(editor.doc, sheetId, l.id));
    expect(editor.activeSheet.layers).toHaveLength(1);
    expect(deleteLayer(editor.doc, sheetId, editor.activeSheet.layers[0]!.id)).toBeNull();
  });

  it('the active layer falls back to a default when it is deleted', () => {
    const { editor, sheetId, layer } = setup();
    editor.activeLayerId = layer('Icons');
    editor.dispatch(deleteLayer(editor.doc, sheetId, layer('Icons')));
    expect(editor.activeLayerId).toBe(layer('Rooms'));
  });
});

describe('layers in the sheet index', () => {
  it('draws by layer order first, then room order', () => {
    const { editor, sheetId, layer } = setup();
    const top = addRoom(editor, rect(0, 0, 4, 4), 'On top layer', layer('Annotations'));
    const low = addRoom(editor, rect(0, 0, 4, 4), 'On low layer', layer('Reference'));
    expect(editor.index.roomsIn(rect(0, 0, 1, 1)).map((r) => r.name)).toEqual(['On low layer', 'On top layer']);
    expect(editor.index.roomAt(16, 16)?.id).toBe(top.id);
    editor.dispatch(moveLayer(editor.doc, sheetId, layer('Reference'), 4));
    expect(editor.index.roomAt(16, 16)?.id).toBe(low.id);
  });

  it('hidden rooms are not drawn or picked; locked rooms are drawn but not picked; both drop out of the selection', () => {
    const { editor, sheetId, layer } = setup();
    const a = addRoom(editor, rect(0, 0, 4, 4), 'A', layer('Rooms'));
    const b = addRoom(editor, rect(10, 0, 4, 4), 'B', layer('Reference'));
    editor.setSelection([a.id, b.id]);

    editor.dispatch(updateLayer(editor.doc, sheetId, layer('Rooms'), { visible: false }));
    expect(editor.index.roomsIn(rect(-5, -5, 30, 30)).map((r) => r.name)).toEqual(['B']);
    expect(editor.index.roomAt(16, 16)).toBeNull();
    expect([...editor.selection]).toEqual([b.id]);

    editor.dispatch(updateLayer(editor.doc, sheetId, layer('Reference'), { locked: true }));
    expect(editor.index.roomsIn(rect(-5, -5, 30, 30)).map((r) => r.name)).toEqual(['B']);
    expect(editor.index.roomAt(11 * C, 16)).toBeNull();
    expect(editor.selection.size).toBe(0);

    editor.undo();
    editor.undo();
    expect(editor.index.isPickable(a.id) && editor.index.isPickable(b.id)).toBe(true);
  });

  it('the selection box touches the shape, not the bounding box', () => {
    const { editor } = setup();
    // An L: the box sits in the gap of the L and touches nothing.
    const l = createRoom(rect(0, 0, 6, 2), editor.activeLayerId, 'L');
    const room: Room = { ...l, parts: [...l.parts, { id: 'p2', type: 'rect', ...rect(0, 2, 2, 4) }] };
    editor.dispatch(addRooms(editor.activeSheetId, [room]));
    expect(editor.index.roomsTouching(rect(3, 3, 2, 2))).toEqual([]);
    expect(editor.index.roomsTouching(rect(1.5, 3, 2, 2)).map((r) => r.name)).toEqual(['L']);
    expect(editor.index.roomsTouching(rect(5, 1, 2, 2)).map((r) => r.name)).toEqual(['L']);
  });

  it('only rooms on the same layer overlap', () => {
    const { editor, sheetId, layer } = setup();
    const a = addRoom(editor, rect(0, 0, 4, 4), 'A', layer('Rooms'));
    const b = addRoom(editor, rect(2, 2, 4, 4), 'Sketch', layer('Reference'));
    expect(editor.index.overlapPairCount).toBe(0);
    editor.dispatch(setRoomProps(editor.doc, sheetId, [b.id], { layerId: layer('Rooms') }, 'Move to layer'));
    expect([...editor.index.overlapsOf(a.id)]).toEqual([b.id]);
    editor.undo();
    expect(editor.index.overlapPairCount).toBe(0);
  });

  it('lists each overlapping pair once', () => {
    const index = new SheetIndex();
    const { editor } = setup();
    addRoom(editor, rect(0, 0, 4, 4), 'A');
    addRoom(editor, rect(2, 2, 4, 4), 'B');
    addRoom(editor, rect(3, 0, 4, 4), 'C');
    index.sync(editor.activeSheet);
    expect(index.overlapPairList()).toHaveLength(index.overlapPairCount);
    expect(index.overlapPairCount).toBe(3);
  });
});

describe('snapping to rooms', () => {
  const T = 5; // threshold

  it('snaps an edge to a room beside it before lining up with one further away', () => {
    const beside: Rect = { x: 100, y: 0, width: 50, height: 50 }; // alongside on y
    const far: Rect = { x: -3, y: 500, width: 100, height: 50 }; // edges at -3 and 97, far below
    const moving: Rect = { x: 0, y: 10, width: 98, height: 20 }; // right edge at 98
    // Right edge 98: far's edge (97) is 1 away, beside's left edge (100) is 2 away; beside wins.
    expect(smartSnap(moving, [beside, far], ALL_PROBES, T).dx).toBe(2);
    // Without the room beside it, it lines up with the far one.
    expect(smartSnap(moving, [far], ALL_PROBES, T).dx).toBe(-1);
  });

  it('ignores targets beyond the threshold, and centres snap to centres', () => {
    const t: Rect = { x: 200, y: 0, width: 40, height: 40 }; // centre x 220
    expect(smartSnap({ x: 0, y: 0, width: 10, height: 10 }, [t], ALL_PROBES, T)).toEqual({ dx: 0, dy: 0 });
    expect(smartSnap({ x: 213, y: 300, width: 10, height: 10 }, [t], { x: ['mid'], y: [] }, T).dx).toBe(2);
  });

  it('a resize handle only moves its own edges', () => {
    expect(handleProbes('se')).toEqual({ x: ['max'], y: ['max'] });
    expect(handleProbes('n')).toEqual({ x: [], y: ['min'] });
    expect(handleProbes('w')).toEqual({ x: ['min'], y: [] });
  });

  it('random rectangles: a snapped edge always lands exactly on a target line', () => {
    const r = rng(77);
    for (let i = 0; i < 400; i++) {
      const targets = Array.from({ length: r.int(1, 6) }, () => ({ x: r.int(-200, 200), y: r.int(-200, 200), width: r.int(5, 80), height: r.int(5, 80) }));
      const m = { x: r.int(-200, 200) + r.next(), y: r.int(-200, 200) + r.next(), width: r.int(5, 80), height: r.int(5, 80) };
      const { dx, dy } = smartSnap(m, targets, ALL_PROBES, 8);
      expect(Math.abs(dx)).toBeLessThanOrEqual(8);
      expect(Math.abs(dy)).toBeLessThanOrEqual(8);
      const moved = { ...m, x: m.x + dx, y: m.y + dy };
      if (dx !== 0) {
        const mine = [moved.x, moved.x + moved.width / 2, moved.x + moved.width];
        const lines = targets.flatMap((t) => [t.x, t.x + t.width / 2, t.x + t.width]);
        expect(mine.some((v) => lines.some((l) => Math.abs(v - l) < 1e-9))).toBe(true);
      }
      if (dy !== 0) {
        const mine = [moved.y, moved.y + moved.height / 2, moved.y + moved.height];
        const lines = targets.flatMap((t) => [t.y, t.y + t.height / 2, t.y + t.height]);
        expect(mine.some((v) => lines.some((l) => Math.abs(v - l) < 1e-9))).toBe(true);
      }
    }
  });

  it('guides show exact alignments, running to the nearest lined-up room', () => {
    const r: Rect = { x: 0, y: 0, width: 10, height: 10 };
    const near: Rect = { x: 0, y: 30, width: 20, height: 5 };
    const far: Rect = { x: 0, y: 300, width: 20, height: 5 };
    const g = alignmentGuides(r, [near, far]);
    expect(g).toContainEqual({ axis: 'x', at: 0, from: 0, to: 35 });
    expect(g.filter((x) => x.axis === 'x' && x.at === 0)).toHaveLength(1);
  });

  it('gaps measure to the nearest room on each side that sits alongside', () => {
    const r: Rect = { x: 100, y: 100, width: 50, height: 50 };
    const gaps = nearestGaps(
      r,
      [
        { x: 180, y: 120, width: 10, height: 10 }, // right, 30 away
        { x: 170, y: 0, width: 10, height: 10 }, // right but not alongside
        { x: 0, y: 140, width: 60, height: 40 }, // left, 40 away
        { x: 110, y: 160, width: 20, height: 20 }, // below, 10 away
      ],
      1000,
    );
    expect(gaps).toContainEqual({ axis: 'x', from: 150, to: 180, at: 125 });
    expect(gaps).toContainEqual({ axis: 'x', from: 60, to: 100, at: 145 });
    expect(gaps).toContainEqual({ axis: 'y', from: 150, to: 160, at: 120 });
    expect(gaps).toHaveLength(3);
  });
});

describe('outliner rows', () => {
  function world(): { editor: Editor; sheet: () => Sheet } {
    const editor = new Editor(createProject());
    const sheetId = editor.activeSheetId;
    const vale = createRegion('Vale', '#5ad1ff');
    const spire = createRegion('Spire', '#c39bff');
    const upper = createRegion('Upper Spire', null, spire.id);
    for (const r of [vale, spire, upper]) editor.dispatch(addRegion(editor.doc, sheetId, r));
    const add = (name: string, regionId: string | null, tags: string[] = [], notes = '') => {
      const room = { ...createRoom(rect(0, 0, 1, 1), editor.activeLayerId, name), regionId, tags, notes };
      editor.dispatch(addRooms(sheetId, [room]));
    };
    add('Room 10', vale.id, ['boss']);
    add('Room 2', vale.id);
    add('Gate', spire.id, [], 'mirror puzzle');
    add('Peak', upper.id, ['save']);
    add('Loose', null, ['boss']);
    return { editor, sheet: () => editor.activeSheet };
  }
  const label = (row: OutlinerRow) =>
    row.kind === 'region' ? `${'  '.repeat(row.depth)}[${row.name} ${row.count}]` : row.kind === 'room' ? `${'  '.repeat(row.depth)}${row.name}` : row.kind;

  it('lists regions, subregions before own rooms, rooms sorted naturally, then rooms with no region', () => {
    const { sheet } = world();
    const { rows } = buildOutliner({ sheet: sheet(), overlaps: [], closed: new Set(), query: '' });
    expect(rows.map(label)).toEqual([
      '[Vale 2]',
      '  Room 2',
      '  Room 10',
      '[Spire 2]',
      '  [Upper Spire 1]',
      '    Peak',
      '  Gate',
      'none',
      '  Loose',
    ]);
  });

  it('closing a region hides what is inside it', () => {
    const { sheet } = world();
    const spire = sheet().regions.find((r) => r.name === 'Spire')!.id;
    const { rows } = buildOutliner({ sheet: sheet(), overlaps: [], closed: new Set([spire, NO_REGION]), query: '' });
    expect(rows.map(label)).toEqual(['[Vale 2]', '  Room 2', '  Room 10', '[Spire 2]', 'none']);
  });

  it('searches names, tags, notes and region names; #tag matches a tag exactly', () => {
    const { sheet } = world();
    const find = (query: string) => buildOutliner({ sheet: sheet(), overlaps: [], closed: new Set(), query });
    expect(find('peak').rows.map(label)).toEqual(['[Spire 1]', '  [Upper Spire 1]', '    Peak']);
    expect(find('mirror').matches).toHaveLength(1);
    expect(find('#boss').rows.map(label)).toEqual(['[Vale 1]', '  Room 10', 'none', '  Loose']);
    expect(find('#bos').matches).toEqual([]);
    expect(find('spire').rows.filter((r) => r.kind === 'room').map((r) => (r as { name: string }).name)).toEqual(['Peak', 'Gate']);
    expect(find('zzz').rows).toEqual([]);
  });

  it('lists overlapping pairs at the end, and with no regions lists rooms at the top level', () => {
    const editor = new Editor(createProject());
    const a = addRoom(editor, rect(0, 0, 4, 4), 'A');
    const b = addRoom(editor, rect(2, 2, 4, 4), 'B');
    const { rows } = buildOutliner({ sheet: editor.activeSheet, overlaps: editor.index.overlapPairList(), closed: new Set(), query: '' });
    expect(rows.map(label)).toEqual(['A', 'B', 'overlapsHead', 'overlap']);
    expect(rows[3]).toMatchObject({ kind: 'overlap', aName: 'A', bName: 'B' });
    const closed = buildOutliner({ sheet: editor.activeSheet, overlaps: editor.index.overlapPairList(), closed: new Set([OVERLAPS]), query: '' });
    expect(closed.rows).toHaveLength(3);
    void a;
    void b;
  });

  it('moving rooms to another layer is one undoable edit', () => {
    const { editor, layer } = setup();
    const a = addRoom(editor, rect(0, 0, 2, 2), 'A');
    editor.dispatch(setRoomProps(editor.doc, editor.activeSheetId, [a.id], { layerId: layer('Annotations') }, 'Move to layer'));
    expect(editor.index.room(a.id)?.layerId).toBe(layer('Annotations'));
    editor.undo();
    expect(editor.index.room(a.id)?.layerId).toBe(layer('Rooms'));
  });
});

export type { Project };

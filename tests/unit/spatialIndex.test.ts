import { describe, expect, it } from 'vitest';
import { addRooms, moveRooms, removeRooms, replaceRooms } from '../../src/commands/rooms';
import { Editor } from '../../src/editor/editor';
import { SheetIndex } from '../../src/editor/sheetIndex';
import { SpatialIndex } from '../../src/geometry/spatialIndex';
import { createProject } from '../../src/model/project';
import { createRoom, roomBounds, roomContainsPoint, roomOverlapAreas } from '../../src/model/rooms';
import type { Rect, Room, Sheet } from '../../src/model/types';
import { rng, type Rng } from './helpers/rng';

const touches = (a: Rect, b: Rect) =>
  a.x <= b.x + b.width && b.x <= a.x + a.width && a.y <= b.y + b.height && b.y <= a.y + a.height;

function randomRect(r: Rng, span = 20000): Rect {
  return { x: r.int(-span, span), y: r.int(-span, span), width: r.int(1, 2000), height: r.int(1, 1500) };
}

describe('spatial index', () => {
  it('queries match a brute-force search, including after updates and deletes', () => {
    const r = rng(7);
    const index = new SpatialIndex(512);
    const truth = new Map<string, Rect>();
    for (let i = 0; i < 2000; i++) {
      const rect = randomRect(r);
      index.set(`id${i}`, rect);
      truth.set(`id${i}`, rect);
    }
    for (let i = 0; i < 500; i++) {
      const id = `id${r.int(0, 1999)}`;
      if (r.bool(0.3)) {
        index.delete(id);
        truth.delete(id);
      } else {
        const rect = randomRect(r);
        index.set(id, rect);
        truth.set(id, rect);
      }
    }
    for (let q = 0; q < 300; q++) {
      const query = q % 50 === 0 ? { x: -1e6, y: -1e6, width: 2e6, height: 2e6 } : randomRect(r);
      const expected = [...truth].filter(([, b]) => touches(b, query)).map(([id]) => id).sort();
      expect(index.query(query).sort()).toEqual(expected);
    }
    expect(index.size).toBe(truth.size);
  });
});

/** Brute-force reference for SheetIndex answers. */
function bruteOverlaps(sheet: Sheet): Set<string> {
  const pairs = new Set<string>();
  for (const a of sheet.rooms)
    for (const b of sheet.rooms)
      if (a.id < b.id && roomOverlapAreas(a, b).length > 0) pairs.add(`${a.id}|${b.id}`);
  return pairs;
}

function indexOverlaps(index: SheetIndex, sheet: Sheet): Set<string> {
  const pairs = new Set<string>();
  for (const a of sheet.rooms) for (const b of index.overlapsOf(a.id)) if (a.id < b) pairs.add(`${a.id}|${b}`);
  return pairs;
}

function randomRoom(r: Rng, layerId: string): Room {
  const room = createRoom({ x: r.int(0, 60) * 32, y: r.int(0, 40) * 32, width: r.int(1, 8) * 32, height: r.int(1, 6) * 32 }, layerId, 'R');
  if (r.bool(0.3)) {
    const b = room.parts[0]!;
    room.parts.push({ id: `${room.id}-2`, type: 'rect', x: b.x + 32, y: b.y + b.height - 32, width: 96, height: 96 });
  }
  return room;
}

describe('sheet index kept in step with random edits', () => {
  for (const seed of [3, 11, 99]) {
    it(`overlaps, hit-testing and drawing order match a fresh brute-force answer (seed ${seed})`, () => {
      const r = rng(seed);
      const editor = new Editor(createProject());
      const sheetId = editor.activeSheetId;
      for (let step = 0; step < 250; step++) {
        const rooms = editor.activeSheet.rooms;
        const pick = () => rooms[r.int(0, rooms.length - 1)]!;
        const roll = r.next();
        if (roll < 0.35 || rooms.length < 3) {
          editor.dispatch(addRooms(sheetId, [randomRoom(r, editor.activeLayerId)]));
        } else if (roll < 0.6) {
          editor.dispatch(moveRooms(editor.doc, sheetId, [pick().id], r.int(-3, 3) * 32, r.int(-3, 3) * 32));
        } else if (roll < 0.75) {
          const room = pick();
          const p = room.parts[0]!;
          editor.dispatch(replaceRooms(editor.doc, sheetId, [{ ...room, parts: [{ ...p, width: r.int(1, 8) * 32 }, ...room.parts.slice(1)] }], 'Resize'));
        } else if (roll < 0.85) {
          editor.dispatch(removeRooms(editor.doc, sheetId, [pick().id]));
        } else if (roll < 0.95) {
          editor.undo();
        } else {
          editor.redo();
        }

        const sheet = editor.activeSheet;
        const index = editor.index;
        expect(indexOverlaps(index, sheet)).toEqual(bruteOverlaps(sheet));
        // A fresh index built from scratch agrees with the incremental one.
        expect(indexOverlaps(new SheetIndex().sync(sheet), sheet)).toEqual(bruteOverlaps(sheet));
        for (let k = 0; k < 5; k++) {
          const x = r.int(0, 70 * 32);
          const y = r.int(0, 50 * 32);
          const hits = sheet.rooms.filter((room) => roomContainsPoint(room, x, y));
          expect(index.roomAt(x, y)?.id ?? null).toBe(hits.at(-1)?.id ?? null);
        }
        const view = { x: r.int(0, 1500), y: r.int(0, 1000), width: 800, height: 600 };
        expect(index.roomsIn(view).map((room) => room.id)).toEqual(
          sheet.rooms.filter((room) => touches(roomBounds(room)!, view)).map((room) => room.id),
        );
      }
    });
  }

  it('finds something moved a little, within its buckets, at its new place only', () => {
    const index = new SpatialIndex(100);
    index.set('a', { x: 10, y: 10, width: 20, height: 20 });
    index.set('a', { x: 60, y: 60, width: 20, height: 20 });
    expect(index.query({ x: 0, y: 0, width: 40, height: 40 })).toEqual([]);
    expect(index.query({ x: 70, y: 70, width: 5, height: 5 })).toEqual(['a']);
    index.set('a', { x: 90, y: 60, width: 20, height: 20 });
    expect(index.query({ x: 105, y: 65, width: 2, height: 2 })).toEqual(['a']);
    index.delete('a');
    expect(index.query({ x: 0, y: 0, width: 300, height: 300 })).toEqual([]);
  });
});

import { describe, expect, it } from 'vitest';
import { compound, type Command } from '../../src/commands/command';
import { groupRooms, ungroup } from '../../src/commands/groups';
import { addLayer, deleteLayer, moveLayer, updateLayer } from '../../src/commands/layers';
import { addDoors, createDoor, removeDoors, updateDoors } from '../../src/commands/doors';
import { addPart, detachParts, mergeRooms } from '../../src/commands/parts';
import { addIcons, addNotes, createIcon, createNote, moveItems, removeItems, updateIcons } from '../../src/commands/items';
import { addRegion, createRegion, deleteRegion, updateRegion } from '../../src/commands/regions';
import { addRooms, moveRooms, removeRooms, replaceRooms, setRoomProps } from '../../src/commands/rooms';
import { setGrid, setOverlapPolicy, setScale, setScreenFrame, setSheetProps, setTheme } from '../../src/commands/settings';
import { Editor } from '../../src/editor/editor';
import { addPresets, deletePreset, placePreset, renamePreset } from '../../src/editor/presets';
import { addSheet, deleteSheet, duplicateSheet, moveSheet } from '../../src/commands/sheets';
import { deepEqual } from '../../src/model/equal';
import { createProject } from '../../src/model/project';
import { createRoom } from '../../src/model/rooms';
import type { Project } from '../../src/model/types';
import { serializeProject } from '../../src/storage/serialize';
import { rng, type Rng } from './helpers/rng';

/** A random edit valid for `doc`, or null when it happens to be a no-op. */
function randomCommand(r: Rng, doc: Project): Command | null {
  const sheetId = doc.sheets[0]!.id;
  const rooms = doc.sheets[0]!.rooms;
  const layers = doc.sheets[0]!.layers;
  const layerId = layers[r.int(0, layers.length - 1)]!.id;
  const pickLayer = () => layers[r.int(0, layers.length - 1)]!.id;
  const someRooms = () => rooms.filter(() => r.bool(0.3)).map((x) => x.id);
  const regions = doc.sheets[0]!.regions;
  const groups = doc.sheets[0]!.groups;
  const pickRoom = () => (rooms.length ? rooms[r.int(0, rooms.length - 1)]! : null);
  const doors = doc.sheets[0]!.doors;
  const items = [...doc.sheets[0]!.icons, ...doc.sheets[0]!.notes];
  const someItems = () => items.filter(() => r.bool(0.4)).map((x) => x.id);
  switch (r.int(0, 36)) {
    case 36:
      return setTheme(doc, r.pick(['classic-draft', 'neon-draft', 'flat-blocks', 'outline']));
    case 31:
      return r.bool() ? addSheet(doc) : (moveSheet(doc, doc.sheets[r.int(0, doc.sheets.length - 1)]!.id, r.int(0, doc.sheets.length - 1)));
    case 32:
      return doc.sheets.length > 1 ? deleteSheet(doc, doc.sheets[r.int(1, doc.sheets.length - 1)]!.id) : null;
    case 33:
      return doc.sheets.length < 4 ? (duplicateSheet(doc, sheetId)?.command ?? null) : null;
    case 34: {
      const picked = rooms.filter(() => r.bool(0.4));
      const ids = new Set(picked.map((x) => x.id));
      const preset = { id: `p${r.int(0, 3)}`, name: r.pick(['A', 'B']), rooms: picked, groups: [], doors: doors.filter((d) => ids.has(d.roomId)), icons: [], notes: [], regions: [], requirements: [] };
      if (r.bool()) return addPresets(doc, [preset]);
      return placePreset(doc, sheetId, preset, r.int(-4, 4) * 32, r.int(-4, 4) * 32, layerId)?.command ?? null;
    }
    case 35: {
      const p = doc.presets[r.int(0, doc.presets.length - 1)];
      if (!p) return null;
      return r.bool() ? renamePreset(doc, p.id, r.pick(['X', 'Y'])) : deletePreset(doc, p.id);
    }
    case 26:
      return addIcons(doc, sheetId, [
        createIcon({ layerId: pickLayer(), kind: r.pick(['enemy', 'key', 'save'] as const), x: r.int(-20, 20) * 32 + 16, y: r.int(-20, 20) * 32 + 16, size: 32 }),
      ]);
    case 27:
      return addNotes(doc, sheetId, [
        r.bool()
          ? createNote({ layerId: pickLayer(), kind: 'label', x: r.int(-20, 20) * 32, y: r.int(-20, 20) * 32, size: 16, text: r.pick(['Well', 'Spire']) })
          : createNote({ layerId: pickLayer(), kind: 'sticky', x: r.int(-20, 20) * 32, y: r.int(-20, 20) * 32, size: 12, width: 160, height: 96, text: 'Idea' }),
      ]);
    case 28:
      return moveItems(doc, sheetId, someItems(), r.int(-4, 4) * 16, r.int(-4, 4) * 16);
    case 29:
      return updateIcons(doc, sheetId, someItems(), { label: r.pick(['', 'A']), size: r.pick([16, 32, 64]), givesRequirementId: r.pick([null, 'req']) }, 'Icon');
    case 30:
      return removeItems(doc, sheetId, someItems());
    case 23: {
      const room = pickRoom();
      if (!room) return null;
      const part = room.parts[r.int(0, room.parts.length - 1)]!;
      const side = r.pick(['n', 'e', 's', 'w'] as const);
      return addDoors(doc, sheetId, [
        createDoor({ layerId: pickLayer(), roomId: room.id, partId: part.id, side, offset: r.int(0, 3) * 16, width: r.pick([16, 32, 64]), type: r.pick(['open', 'locked', 'oneWay'] as const) }),
      ]);
    }
    case 24:
      return doors.length ? updateDoors(doc, sheetId, [doors[r.int(0, doors.length - 1)]!.id], { type: r.pick(['secret', 'gate'] as const), offset: r.int(0, 6) * 16 }, 'Door') : null;
    case 25:
      return doors.length ? removeDoors(doc, sheetId, [doors[0]!.id]) : null;
    case 19:
      return addLayer(doc, sheetId, undefined, r.int(0, layers.length));
    case 20:
      return updateLayer(
        doc,
        sheetId,
        pickLayer(),
        r.pick([{ visible: r.bool() }, { locked: r.bool() }, { opacity: r.pick([0, 0.5, 1]) }, { name: r.pick(['L1', 'L2']) }]),
      );
    case 21:
      return r.bool(0.7) ? moveLayer(doc, sheetId, pickLayer(), r.int(0, layers.length - 1)) : deleteLayer(doc, sheetId, pickLayer());
    case 22:
      return setRoomProps(doc, sheetId, someRooms(), { layerId: pickLayer() }, 'Move to layer');
    case 11: {
      const room = pickRoom();
      return room ? addPart(doc, sheetId, room.id, { x: r.int(-20, 20) * 32, y: r.int(-20, 20) * 32, width: 64, height: 32 }) : null;
    }
    case 12:
      return mergeRooms(doc, sheetId, someRooms())?.command ?? null;
    case 13: {
      const room = rooms.find((x) => x.parts.length > 1);
      return room ? (detachParts(doc, sheetId, room.id, [room.parts[0]!.id])?.command ?? null) : null;
    }
    case 14: {
      const parent = regions.length && r.bool() ? regions[r.int(0, regions.length - 1)]!.id : null;
      return addRegion(doc, sheetId, createRegion('R', r.pick([null, '#ff0000']), parent), someRooms());
    }
    case 15: {
      if (!regions.length) return null;
      const reg = regions[r.int(0, regions.length - 1)]!;
      return r.bool()
        ? deleteRegion(doc, sheetId, reg.id)
        : updateRegion(doc, sheetId, reg.id, { color: r.pick([null, '#00ff00']), name: r.pick(['A', 'B']) });
    }
    case 16:
      return groupRooms(doc, sheetId, someRooms())?.command ?? null;
    case 17:
      return groups.length ? ungroup(doc, sheetId, [groups[0]!.id]) : null;
    case 18:
      return setRoomProps(doc, sheetId, someRooms(), { name: r.pick(['X', 'Y']), tags: r.pick([[], ['a'], ['a', 'b']]), notes: r.pick(['', 'n']) }, 'Props');
    case 6:
      return addRooms(
        sheetId,
        Array.from({ length: r.int(1, 3) }, () =>
          createRoom({ x: r.int(-20, 20) * 32, y: r.int(-20, 20) * 32, width: r.int(1, 6) * 32, height: r.int(1, 6) * 32 }, layerId, 'R'),
        ),
      );
    case 7:
      return removeRooms(doc, sheetId, someRooms());
    case 8:
      return moveRooms(doc, sheetId, someRooms(), r.int(-4, 4) * 16, r.int(-4, 4) * 16);
    case 9: {
      if (rooms.length === 0) return null;
      const room = rooms[r.int(0, rooms.length - 1)]!;
      const part = room.parts[0]!;
      return replaceRooms(doc, sheetId, [{ ...room, parts: [{ ...part, width: r.int(1, 8) * 32 }] }], 'Resize room');
    }
    case 10:
      return setOverlapPolicy(doc, r.pick(['flag', 'block'] as const));
    case 0:
      return setGrid(doc, {
        ...(r.bool() && { cellSize: r.pick([8, 16, 24, 32, 48, 64]) }),
        ...(r.bool() && { majorEvery: r.int(1, 8) }),
        ...(r.bool() && { style: r.pick(['lines', 'dots'] as const) }),
        ...(r.bool() && { color: r.pick([null, '#ff0000', '#00ffaa']) }),
        ...(r.bool() && { opacity: r.pick([null, 0, 0.25, 1]) }),
        ...(r.bool() && { mode: r.pick(['guide', 'snap'] as const) }),
        ...(r.bool() && { snapDivision: r.pick([1, 2, 4] as const) }),
        ...(r.bool() && { visible: r.bool() }),
      });
    case 1:
      return setScale(doc, { gamePixelsPerCell: r.pick([null, 8, 16, 120]) });
    case 2:
      return setScreenFrame(doc, sheetId, {
        x: r.int(-50, 50) * 16,
        y: r.int(-50, 50) * 16,
        ...(r.bool(0.3) && { widthCells: r.int(4, 32), heightCells: r.int(3, 18) }),
      });
    case 3:
      return setSheetProps(doc, sheetId, {
        mapBounds: r.bool() ? null : { x: 0, y: 0, width: r.int(1, 200) * 32, height: r.int(1, 120) * 32 },
      });
    case 4:
      return setSheetProps(doc, sheetId, { name: r.pick(['World', 'Forest', 'Depths']) });
    default: {
      // A compound command: two edits as one undo step.
      const a = randomCommand(r, doc);
      if (!a) return null;
      const b = randomCommand(r, a.apply(doc));
      return b ? compound('Two edits', [a, b]) : a;
    }
  }
}

describe('random command sequences', () => {
  for (const seed of [1, 2, 3, 42, 1234]) {
    it(`undo all restores the start, redo all restores the end (seed ${seed})`, () => {
      const r = rng(seed);
      const editor = new Editor(createProject());
      const start = editor.doc;
      for (let i = 0; i < 300; i++) editor.dispatch(randomCommand(r, editor.doc));
      const end = editor.doc;
      const depth = editor.undoDepth;
      expect(depth).toBeGreaterThan(100);

      for (let i = 0; i < depth; i++) editor.undo();
      expect(deepEqual(editor.doc, start)).toBe(true);
      expect(editor.canUndo).toBe(false);

      for (let i = 0; i < depth; i++) editor.redo();
      expect(deepEqual(editor.doc, end)).toBe(true);
      expect(serializeProject(editor.doc)).toBe(serializeProject(end));
    });

    it(`random walk of edits, undos and redos matches a snapshot model (seed ${seed})`, () => {
      const r = rng(seed * 7919);
      const editor = new Editor(createProject());
      // Reference model: the list of states and where we are in it.
      let states: Project[] = [editor.doc];
      let at = 0;
      for (let i = 0; i < 600; i++) {
        const roll = r.next();
        if (roll < 0.55) {
          const cmd = randomCommand(r, editor.doc);
          editor.dispatch(cmd);
          if (cmd) {
            states = states.slice(0, at + 1);
            states.push(editor.doc);
            at++;
          }
        } else if (roll < 0.8) {
          editor.undo();
          at = Math.max(0, at - 1);
        } else {
          editor.redo();
          at = Math.min(states.length - 1, at + 1);
        }
        expect(deepEqual(editor.doc, states[at])).toBe(true);
        expect(editor.canUndo).toBe(at > 0);
        expect(editor.canRedo).toBe(at < states.length - 1);
      }
    });
  }
});

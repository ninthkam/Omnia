import { describe, expect, it } from 'vitest';
import { ITEM_KINDS } from '../../src/commands/items';
import { Editor } from '../../src/editor/editor';
import { SheetIndex } from '../../src/editor/sheetIndex';
import { outsideElements } from '../../src/geometry/levelTerrain';
import { openingsOf } from '../../src/geometry/openings';
import { ABILITIES, canUse, currentCharacter } from '../../src/model/characters';
import { playAction } from '../../src/input/playControls';
import { levelOrigin, playerHeight, tileSize } from '../../src/model/levels';
import { TRIGGER_KINDS } from '../../src/model/logic';
import { isArc, isCallout, ROUTE_KINDS } from '../../src/model/markup';
import { MOVING_KINDS } from '../../src/model/moving';
import { OBSTACLE_KINDS } from '../../src/model/obstacles';
import { SURFACE_ORDER } from '../../src/model/surfaces';
import { isKnown } from '../../src/model/terrain';
import type { LevelElement, Project } from '../../src/model/types';
import { ZONE_KINDS } from '../../src/model/zones';
import { bodyOf } from '../../src/play/body';
import { checkJump, stillWorld, type Verdict } from '../../src/play/jumps';
import { movesOf } from '../../src/play/profile';
import { PlaySession } from '../../src/play/session';
import { setUpPlay, type RoomOnMap } from '../../src/play/setup';
import { createSampleLevel, SAMPLE_LEVEL_NAME } from '../../src/samples/sampleLevel';
import { parseProject, serializeProject } from '../../src/storage/serialize';
import { steer } from '../support/sampleRun';

const course = (doc: Project) => doc.sheets[0]!.rooms[0]!;

function play(doc: Project, frame = 1000 / 60) {
  const sheet = doc.sheets[0]!;
  const room = course(doc);
  const index = new SheetIndex().sync(sheet);
  const find = (id: string): RoomOnMap => {
    const r = index.room(id)!;
    return { room: r, contents: r.level!.elements, openings: openingsOf(id, index.doorsOfRoom(id)) };
  };
  const s = new PlaySession(setUpPlay(room, room.level!.elements, doc, find(room.id).openings, new Set(), find)!);
  const run = steer(s);
  for (let now = 0; now < 240_000 && !run.done && !run.failed; now += frame) s.advance(now);
  return { s, run, last: sheet.doors.find((d) => d.toRoomId !== null)! };
}

describe('the sample level', () => {
  const doc = createSampleLevel();
  const { elements } = course(doc).level!;

  it('can be played from start to finish without dying, and playing leaves it as it was', () => {
    const before = serializeProject(doc);
    const { s, run, last } = play(doc);
    expect(run.failed).toBeNull();
    expect(run.done).toBe(true);
    expect(s.deaths).toBe(0);
    // It ends in the room behind the door the Warden opens, about a minute after the start.
    expect(s.room.id).toBe(last.toRoomId);
    expect(s.character.x).toBeGreaterThan(20);
    expect(s.setup.world.signals.links.get(last.id)?.on).toBe(true);
    expect(s.ticks / 120).toBeLessThan(90);
    expect(serializeProject(doc)).toBe(before);
  });

  it('uses everything it sets off: the lever, the plate, the area, the lock and the boss, and both pickups', () => {
    const { s } = play(doc);
    expect([...s.setup.world.signals.links.values()].every((l) => l.on || l.by.every((t) => 'kind' in t && t.kind === 'plate'))).toBe(true);
    for (const r of doc.requirements) expect(s.has(r.id), r.name).toBe(true);
  });

  it('has every kind of piece', () => {
    const all = elements as (LevelElement & { surface?: string; kind?: string })[];
    const kinds = (type: string) => new Set(all.filter((e) => e.type === type).map((e) => e.kind));
    const types = new Set(all.map((e) => e.type));
    expect([...types].sort()).toEqual(['arc', 'block', 'callout', 'chaser', 'crusher', 'drone', 'figure', 'item', 'launchPad', 'mine', 'mover', 'platform', 'roller', 'route', 'shape', 'trace', 'trapDoor', 'trigger', 'turret', 'wind', 'wire', 'zone']);
    for (const kind of [...MOVING_KINDS, ...OBSTACLE_KINDS]) expect(types, kind).toContain(kind);
    expect(new Set(all.filter((e) => e.type === 'block' || e.type === 'shape').map((e) => e.surface ?? 'solid'))).toEqual(new Set(SURFACE_ORDER));
    expect(kinds('trigger')).toEqual(new Set(TRIGGER_KINDS));
    expect(kinds('zone')).toEqual(new Set(ZONE_KINDS));
    expect(kinds('route')).toEqual(new Set(ROUTE_KINDS));
    const items = new Set(doc.sheets[0]!.rooms.flatMap((r) => r.level!.elements as typeof all).filter((e) => e.type === 'item').map((e) => e.kind));
    expect(items).toEqual(new Set(ITEM_KINDS));
    // And both sorts of those that come in two.
    for (const has of [(e: any) => e.type === 'mover' && e.height === 0, (e: any) => e.type === 'mover' && e.loop, (e: any) => e.type === 'mine' && e.toggle, (e: any) => e.type === 'mine' && !e.toggle, (e: any) => e.type === 'callout' && e.idea]) expect(all.some(has)).toBe(true);
  });

  it('has only sound pieces inside the room, wires with both ends, and ids that are used once', () => {
    const room = course(doc);
    expect(elements.every(isKnown)).toBe(true);
    expect(outsideElements(room, elements, playerHeight(doc.settings))).toEqual([]);
    const ids = [...elements.map((e) => e.id), ...doc.sheets[0]!.doors.map((d) => d.id)];
    expect(new Set(ids).size).toBe(ids.length);
    for (const w of elements.filter((e) => e.type === 'wire') as (LevelElement & { from: string; to: string })[]) expect(ids.includes(w.from) && ids.includes(w.to)).toBe(true);
  });

  it('has a character with every ability, the last of which is found on the way', () => {
    const c = currentCharacter(doc);
    expect(ABILITIES.filter((a) => !canUse(doc, c, a.id)).map((a) => a.id)).toEqual(['waterBreath']);
    expect(ABILITIES.every((a) => canUse(doc, c, a.id, () => true))).toBe(true);
  });

  it('names the right keys in its notes', () => {
    const notes = elements.filter(isCallout).map((n) => n.text);
    for (const [text, key, action] of [['Dash into cracked ground (X)', 'KeyX', 'dash'], ['Hold C beside climbable ground', 'KeyC', 'grab'], ['Pull the lever with E', 'KeyE', 'use'], ['Space jumps', 'Space', 'jump'], ['Shift runs', 'ShiftLeft', 'run'], ['A and D move', 'KeyA', 'left'], ['A and D move', 'KeyD', 'right']] as const) {
      expect(notes.some((n) => n.includes(text)), text).toBe(true);
      expect(playAction(key), key).toBe(action);
    }
  });

  it('has jump arcs that check out as its notes say', () => {
    const tile = tileSize(doc.settings);
    const world = stillWorld(course(doc), elements, tile, levelOrigin(course(doc)));
    const kinds = elements.filter(isArc).map((a) => {
      const tries = checkJump(world, bodyOf(2), movesOf(doc), { x: a.from.x / tile, y: a.from.y / tile }, { x: a.to.x / tile, y: a.to.y / tile });
      for (;;) {
        const next = tries.next();
        if (next.done) return (next.value as Verdict).kind;
      }
    });
    expect(kinds).toEqual(['yes', 'yes', 'no']);
  });

  it('opens like a saved file, with nothing to undo, no overlaps, and its last door leading to the second room', () => {
    expect(parseProject(serializeProject(doc))).toEqual(doc);
    expect(doc.name).toBe(SAMPLE_LEVEL_NAME);
    expect(createSampleLevel().id).not.toBe(doc.id);
    const editor = new Editor(createSampleLevel());
    expect(editor.canUndo).toBe(false);
    const sheet = doc.sheets[0]!;
    const index = new SheetIndex().sync(sheet);
    expect(index.overlapPairCount).toBe(0);
    expect(index.offWallDoors()).toEqual([]);
    expect(sheet.doors.map((d) => d.toRoomId)).toEqual([sheet.rooms[1]!.id, null]);
  });
});

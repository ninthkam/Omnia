import { describe, expect, it } from 'vitest';
import { Editor } from '../../src/editor/editor';
import { SheetIndex } from '../../src/editor/sheetIndex';
import type { ItemElement } from '../../src/model/types';
import { createSampleWorld, SAMPLE_WORLD_NAME } from '../../src/samples/sampleWorld';
import { parseProject, serializeProject } from '../../src/storage/serialize';

describe('the sample world', () => {
  const doc = createSampleWorld();

  it('opens like a saved file, with two sheets, 27 rooms and nested regions', () => {
    expect(parseProject(serializeProject(doc))).toEqual(doc);
    expect(doc.name).toBe(SAMPLE_WORLD_NAME);
    expect(doc.sheets.map((s) => s.name)).toEqual(['Surface', 'Undercroft']);
    expect(doc.sheets.reduce((n, s) => n + s.rooms.length, 0)).toBe(27);
    expect(doc.sheets[0]!.regions.some((r) => r.parentId !== null)).toBe(true);
    // Ids are fresh each time.
    expect(createSampleWorld().id).not.toBe(doc.id);
  });

  it('has no overlaps, every door on an outer wall, and only one door leading nowhere (the world exit)', () => {
    for (const sheet of doc.sheets) {
      const index = new SheetIndex().sync(sheet);
      expect(index.overlapPairCount, sheet.name).toBe(0);
      expect(index.offWallDoors(), sheet.name).toEqual([]);
      for (const d of sheet.doors) expect(index.door(d.id), `${sheet.name} door`).toBeTruthy();
    }
    const exits = doc.sheets.flatMap((s) => s.doors.filter((d) => d.toRoomId === null).map((d) => s.rooms.find((r) => r.id === d.roomId)!.name));
    expect(exits).toEqual(['Lantern Gate']);
  });

  it('uses every kind of door, and every key and ability it needs is given by an icon on the same sheet', () => {
    const types = new Set(doc.sheets.flatMap((s) => s.doors.map((d) => d.type)));
    expect([...types].sort()).toEqual(['breakable', 'gate', 'locked', 'oneWay', 'open', 'secret']);
    for (const sheet of doc.sheets) {
      const index = new SheetIndex().sync(sheet);
      expect(index.unsourcedRequirements(), sheet.name).toEqual([]);
    }
  });

  it('puts every icon and note inside a room, apart from the notes beside the map', () => {
    for (const sheet of doc.sheets) {
      for (const i of sheet.icons) expect(i.roomId, `${sheet.name} ${i.kind}`).not.toBeNull();
    }
  });

  it('has a level in every room of the Surface, where every icon has a place of its own, close to where it is on the map', () => {
    const [surface, undercroft] = doc.sheets as [(typeof doc.sheets)[0], (typeof doc.sheets)[0]];
    expect(surface.rooms.filter((r) => !r.level).map((r) => r.name)).toEqual([]);
    expect(undercroft.rooms.every((r) => r.level === null)).toBe(true);
    for (const icon of surface.icons) {
      expect(icon.inLevel, icon.kind).toBeTruthy();
      expect(Math.hypot(icon.inLevel!.x - icon.x, icon.inLevel!.y - icon.y), `${icon.kind} at ${icon.x}, ${icon.y}`).toBeLessThan(doc.settings.grid.cellSize);
    }
    // One of each to find: there is no second copy among the pieces of the levels.
    const items = surface.rooms.flatMap((r) => r.level!.elements.filter((e) => e.type === 'item') as ItemElement[]);
    expect(items.filter((i) => i.givesRequirementId)).toEqual([]);
    const gives = surface.icons.map((i) => i.givesRequirementId).filter(Boolean);
    expect(gives.map((id) => doc.requirements.find((r) => r.id === id)!.name).sort()).toEqual(['Dash', 'Red Key', 'Wall Climb']);
  });

  it('loads in the editor as one world, with nothing to undo', () => {
    const editor = new Editor(createSampleWorld());
    expect(editor.activeSheet.name).toBe('Surface');
    expect(editor.canUndo).toBe(false);
  });
});

import { beforeAll, describe, expect, it, vi } from 'vitest';
import { addElements } from '../../src/commands/levels';
import { addRooms, moveRooms } from '../../src/commands/rooms';
import { Editor } from '../../src/editor/editor';
import { planExport, renderSvg, type ExportOptions } from '../../src/export/exportMap';
import { createProject } from '../../src/model/project';
import { createRoom } from '../../src/model/rooms';
import type { LevelElement } from '../../src/model/types';
import { levelShapes, mapLevelStrength } from '../../src/render/mapLevels';
import { THEMES } from '../../src/themes';

beforeAll(() => {
  // Node has no Path2D; preparing shapes only needs something to call.
  vi.stubGlobal(
    'Path2D',
    class {
      moveTo() {}
      lineTo() {}
      rect() {}
      bezierCurveTo() {}
    },
  );
});

const block = (id: string, x: number, y: number, width: number, height: number): LevelElement => ({ id, type: 'block', rects: [{ x, y, width, height }] }) as LevelElement;
const platform: LevelElement = { id: 'p', type: 'platform', x: 32, y: 40, width: 64 } as LevelElement;

function setup() {
  const editor = new Editor(createProject('Test'));
  const sheet = editor.activeSheet;
  const room = createRoom({ x: 320, y: 320, width: 256, height: 128 }, sheet.layers.find((l) => l.name === 'Rooms')!.id, 'Hall');
  editor.dispatch(addRooms(sheet.id, [room]));
  const add = (...e: LevelElement[]) => editor.dispatch(addElements(editor.doc, sheet.id, room.id, e, 'Draw'));
  const elements = () => editor.activeSheet.rooms[0]!.level!.elements;
  return { editor, room, add, elements };
}

const OPTS: ExportOptions = { format: 'svg', area: 'map', themeId: 'classic-draft', grid: false, scale: 1, transparent: false };
function svgOf(editor: Editor, levels: boolean, themeId = OPTS.themeId) {
  const opts = { ...OPTS, themeId };
  const r = planExport(editor.doc, editor.activeSheet, opts, { selectionSheet: null, view: null });
  if (!r.ok) throw new Error(r.error);
  return renderSvg(editor.doc, r.plan, opts, { tethers: 'all', levels });
}

describe('levels on the map', () => {
  it('prepares shapes once, keeps them when the room moves, and makes them again after an edit or undo', () => {
    const { editor, room, add, elements } = setup();
    add(block('a', 0, 96, 256, 32), platform);
    const before = elements();
    const first = levelShapes(before);
    expect(first.ground).not.toBeNull();
    expect(first.platforms).not.toBeNull();
    editor.dispatch(moveRooms(editor.doc, editor.activeSheetId, [room.id], 64, 32));
    expect(levelShapes(elements())).toBe(first);
    add(block('b', 0, 0, 32, 32));
    expect(levelShapes(elements())).not.toBe(first);
    editor.undo();
    expect(levelShapes(elements())).toBe(first);
  });

  it('fades out between 10% and 5% zoom at the usual cell size', () => {
    expect(mapLevelStrength(32)).toBe(1);
    expect(mapLevelStrength(32 * 0.15)).toBe(1);
    expect(mapLevelStrength(32 * 0.075)).toBeCloseTo(0.5);
    expect(mapLevelStrength(32 * 0.05)).toBe(0);
  });

  it('exports follow the switch, in every theme', () => {
    const { editor, add } = setup();
    expect(svgOf(editor, true)).not.toContain('id="levels"');
    add(block('a', 0, 96, 256, 32), platform);
    for (const { id } of THEMES) {
      expect(svgOf(editor, true, id)).toContain('id="levels"');
      expect(svgOf(editor, false, id)).not.toContain('id="levels"');
    }
    // The floor is where the level has it: 96 below the room's top, which is one cell from the edge of the picture.
    expect(svgOf(editor, true)).toContain('M32 128h256v32h-256Z');
  });

  it('terrain left outside the room is cut off on the map', () => {
    const { editor, add } = setup();
    add(block('b', 200, 0, 200, 32));
    expect(svgOf(editor, true)).toMatch(/<clipPath id="[^"]+"><path d="M[^"]+" clip-rule="evenodd"\/>/);
  });
});

import { describe, expect, it } from 'vitest';
import { addDoors, addRequirement, createDoor, createRequirement } from '../../src/commands/doors';
import { addIcons, addNotes, createIcon, createNote } from '../../src/commands/items';
import { addRegion, createRegion } from '../../src/commands/regions';
import { addRooms, moveRooms } from '../../src/commands/rooms';
import { setSheetProps, setTheme } from '../../src/commands/settings';
import { Editor } from '../../src/editor/editor';
import { PrefsStore } from '../../src/editor/prefs';
import { SheetIndex } from '../../src/editor/sheetIndex';
import { MAX_PIXELS, MAX_SIDE, planExport, renderSvg, selectionSheet, type ExportOptions } from '../../src/export/exportMap';
import { parseFont, SvgContext, SvgPath } from '../../src/export/svgContext';
import { sharedWalls } from '../../src/geometry/walls';
import { DEFAULT_KEYMAP, matchAction } from '../../src/input/keymap';
import { createProject } from '../../src/model/project';
import { createRoom } from '../../src/model/rooms';
import type { Project, Rect, Room } from '../../src/model/types';
import { mixColor, parseColor } from '../../src/render/color';
import { iconColor } from '../../src/render/items';
import { themedRoomColors } from '../../src/render/rooms';
import { parseProject, serializeProject } from '../../src/storage/serialize';
import { getTheme, THEMES } from '../../src/themes';
import { NEON_DRAFT } from '../../src/themes/neonDraft';

const C = 32;
const rect = (x: number, y: number, w: number, h: number): Rect => ({ x: x * C, y: y * C, width: w * C, height: h * C });

function setup(doc: Project = createProject()) {
  const editor = new Editor(doc);
  const room = (r: Rect | Rect[], name: string): Room => {
    const rects = Array.isArray(r) ? r : [r];
    let x = createRoom(rects[0]!, editor.activeLayerId, name);
    if (rects.length > 1) x = { ...x, parts: [...x.parts, ...rects.slice(1).map((b, i) => ({ ...x.parts[0]!, id: `${x.id}-p${i}`, ...b }))] };
    editor.dispatch(addRooms(editor.activeSheetId, [x]));
    return x;
  };
  return { editor, room };
}

const OPTS: ExportOptions = { format: 'png', area: 'map', themeId: 'classic-draft', grid: true, scale: 1, transparent: false };

// ------------------------------------------------------------------ themes --

describe('themes', () => {
  it('four themes are installed, each complete; Classic Draft is the default and the fallback for unknown ids', () => {
    expect(THEMES.map((t) => t.id)).toEqual(['classic-draft', 'neon-draft', 'flat-blocks', 'outline']);
    expect(createProject().settings.themeId).toBe('classic-draft');
    const keys = (o: object): string[] => Object.keys(o).sort();
    for (const t of THEMES) {
      expect(keys(t)).toEqual(keys(NEON_DRAFT));
      expect(keys(t.room)).toEqual(keys(NEON_DRAFT.room));
      expect(keys(t.icon)).toEqual(keys(NEON_DRAFT.icon));
      expect(keys(t.labels)).toEqual(keys(NEON_DRAFT.labels));
      expect(t.regionPalette.length).toBeGreaterThanOrEqual(8);
    }
    expect(getTheme('no-such-theme').id).toBe('classic-draft');
    // What the design asks of each.
    expect(getTheme('neon-draft').room.glow).not.toBeNull();
    // Classic Draft is Neon Draft without the glow.
    expect({ ...getTheme('classic-draft'), id: '', name: '', room: { ...getTheme('classic-draft').room, glow: null } }).toEqual({
      ...NEON_DRAFT,
      id: '',
      name: '',
      room: { ...NEON_DRAFT.room, glow: null },
    });
    expect(getTheme('classic-draft').room.glow).toBeNull();
    expect(getTheme('flat-blocks').wall).not.toBeNull();
    expect(getTheme('flat-blocks').room.fillOpacity).toBe(1);
    expect(getTheme('outline').room.fillOpacity).toBe(0);
  });

  it('changing the theme is one undoable step and is saved in the project file', () => {
    const { editor } = setup();
    expect(editor.doc.settings.themeId).toBe('classic-draft');
    editor.dispatch(setTheme(editor.doc, 'flat-blocks'));
    expect(editor.doc.settings.themeId).toBe('flat-blocks');
    expect(setTheme(editor.doc, 'flat-blocks')).toBeNull();
    expect(editor.undoLabel).toBe('Change theme');
    const reopened = parseProject(serializeProject(editor.doc));
    expect(reopened.settings.themeId).toBe('flat-blocks');
    editor.undo();
    expect(editor.doc.settings.themeId).toBe('classic-draft');
    editor.redo();
    expect(editor.doc.settings.themeId).toBe('flat-blocks');
  });

  it('colours: parsing and mixing', () => {
    expect(parseColor('#5ad1ff')).toEqual({ r: 90, g: 209, b: 255, a: 1 });
    expect(parseColor('#fff')).toEqual({ r: 255, g: 255, b: 255, a: 1 });
    expect(parseColor('rgba(11, 13, 18, 0.85)')).toEqual({ r: 11, g: 13, b: 18, a: 0.85 });
    expect(parseColor('#00000080')!.a).toBeCloseTo(0.5, 2);
    expect(parseColor('tomato')).toBeNull();
    expect(mixColor('#000000', '#ffffff', 0.5)).toBe('#808080');
    expect(mixColor('#123456', '#ffffff', 0)).toBe('#123456');
    expect(mixColor('tomato', '#ffffff', 0.5)).toBe('tomato');
  });

  it('room colours follow the theme: muted fills, pale outlines; icons take kind colours', () => {
    expect(themedRoomColors(getTheme('neon-draft'), '#5ad1ff')).toEqual({ fill: '#5ad1ff', stroke: '#5ad1ff' });
    const outline = themedRoomColors(getTheme('outline'), '#5ad1ff');
    expect(outline.fill).toBe('#5ad1ff');
    expect(outline.stroke).not.toBe('#5ad1ff');
    expect(parseColor(outline.stroke)!.r).toBeGreaterThan(90); // paler
    const flat = getTheme('flat-blocks');
    expect(iconColor({ kind: 'enemy', color: null }, flat)).toBe(flat.icon.kindColors!.enemy);
    expect(iconColor({ kind: 'enemy', color: '#123456' }, flat)).toBe('#123456');
    expect(iconColor({ kind: 'enemy', color: null }, getTheme('neon-draft'))).toBe('#ffffff');
  });
});

// ------------------------------------------------------------------- walls --

describe('walls between touching rooms', () => {
  const room = (rects: Rect[], id: string): Room => ({ ...createRoom(rects[0]!, 'L', id), id, parts: rects.map((r, i) => ({ id: `${id}${i}`, type: 'rect', ...r })) as Room['parts'] });

  it('finds the stretch two rooms share, and nothing for corners or gaps', () => {
    const a = room([rect(0, 0, 4, 4)], 'a');
    const b = room([rect(4, 1, 3, 5)], 'b');
    expect(sharedWalls(a, b)).toEqual([{ x1: 4 * C, y1: 1 * C, x2: 4 * C, y2: 4 * C }]);
    expect(sharedWalls(b, a)).toEqual([{ x1: 4 * C, y1: 1 * C, x2: 4 * C, y2: 4 * C }]);
    // Below, sharing part of the bottom wall.
    expect(sharedWalls(a, room([rect(2, 4, 5, 2)], 'c'))).toEqual([{ x1: 2 * C, y1: 4 * C, x2: 4 * C, y2: 4 * C }]);
    // Corner only, or a gap.
    expect(sharedWalls(a, room([rect(4, 4, 2, 2)], 'd'))).toEqual([]);
    expect(sharedWalls(a, room([rect(5, 0, 2, 2)], 'e'))).toEqual([]);
  });

  it('works on fused outlines (an L-shaped room touching on two walls)', () => {
    const l = room([rect(0, 0, 2, 4), rect(2, 2, 3, 2)], 'l');
    const box = room([rect(2, 0, 3, 2)], 'box');
    const walls = sharedWalls(l, box);
    expect(walls).toHaveLength(2);
    expect(walls).toContainEqual({ x1: 2 * C, y1: 0, x2: 2 * C, y2: 2 * C });
    expect(walls).toContainEqual({ x1: 2 * C, y1: 2 * C, x2: 5 * C, y2: 2 * C });
  });

  it('the index works walls out lazily, keeps them in step with edits, and lists each pair once', () => {
    const { editor, room: add } = setup();
    const a = add(rect(0, 0, 4, 4), 'A');
    const b = add(rect(4, 0, 4, 4), 'B');
    add(rect(0, 4, 4, 2), 'C');
    const all = rect(-10, -10, 30, 30);
    expect(editor.index.wallsIn(all)).toHaveLength(2);
    // Each pair once even when the query only covers one of the rooms.
    expect(editor.index.wallsIn(rect(5, 1, 1, 1))).toHaveLength(1);
    editor.dispatch(moveRooms(editor.doc, editor.activeSheetId, [b.id], 2 * C, 0));
    expect(editor.index.wallsIn(all)).toHaveLength(1);
    editor.undo();
    expect(editor.index.wallsIn(all)).toHaveLength(2);
    // Hidden layers are left out.
    const index = new SheetIndex().sync({ ...editor.activeSheet, layers: editor.activeSheet.layers.map((l) => ({ ...l, visible: false })) });
    expect(index.wallsIn(all)).toHaveLength(0);
    expect(a).toBeTruthy();
  });
});

// ---------------------------------------------------------------- SVG context --

describe('SVG recording context', () => {
  it('converts canvas arcs and rounded corners to SVG path commands', () => {
    const p = new SvgPath();
    p.arc(10, 10, 5, 0, Math.PI * 2);
    expect(p.d).toBe('M15 10A5 5 0 0 1 5 10A5 5 0 0 1 15 10');
    const half = new SvgPath();
    half.arc(0, 0, 4, Math.PI, 0); // the top half, clockwise on screen
    expect(half.d).toBe('M-4 0A4 4 0 0 1 4 0');
    const corner = new SvgPath();
    corner.moveTo(0, 0);
    corner.arcTo(10, 0, 10, 10, 3);
    expect(corner.d).toBe('M0 0L7 0A3 3 0 0 1 10 3');
    const r = new SvgPath();
    r.rect(1, 2, 3, 4);
    expect(r.d).toBe('M1 2h3v4h-3Z');
  });

  it('writes fills, strokes and text with separate opacity, merging halo and fill into one element', () => {
    const ctx = new SvgContext(100, 50, 'Test & map');
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = 'rgba(255, 0, 0, 0.5)';
    ctx.fillRect(0, 0, 10, 10);
    ctx.globalAlpha = 1;
    ctx.font = '800 20px system-ui, "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 5;
    ctx.lineJoin = 'round';
    ctx.strokeText('A <b>', 50, 25);
    ctx.fillStyle = '#5ad1ff';
    ctx.fillText('A <b>', 50, 25);
    const svg = ctx.toString();
    expect(svg).toContain('<title>Test &amp; map</title>');
    expect(svg).toContain('<rect x="0" y="0" width="10" height="10" fill="#ff0000" fill-opacity="0.25"/>');
    expect(svg).toContain(
      `<text x="50" y="25" font-family="system-ui, 'Segoe UI', sans-serif" font-size="20" font-weight="800" text-anchor="middle" dominant-baseline="central" fill="#5ad1ff" stroke="#000000" stroke-width="5" stroke-linejoin="round" paint-order="stroke">A &lt;b&gt;</text>`,
    );
  });

  it('keeps transforms on paths, opens clip groups until restore, and drops empty groups', () => {
    const ctx = new SvgContext(10, 10);
    ctx.beginGroup('rooms', 'Rooms');
    ctx.endGroup();
    ctx.beginGroup('icons', 'Icons');
    ctx.save();
    ctx.translate(5, 6);
    ctx.scale(0.5, 0.5);
    ctx.fillStyle = '#fff';
    ctx.fill(ctx.createPath('M0 0h24v24z'));
    ctx.restore();
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, 4, 4);
    ctx.clip();
    ctx.fillRect(0, 0, 8, 8);
    ctx.restore();
    ctx.endGroup();
    const svg = ctx.toString();
    expect(svg).not.toContain('id="rooms"');
    expect(svg).toContain('<g id="icons" inkscape:groupmode="layer" inkscape:label="Icons">');
    expect(svg).toContain('<path d="M0 0h24v24z" transform="translate(5 6) scale(0.5)" fill="#ffffff"/>');
    expect(svg).toContain('<clipPath id="clip"><path d="M0 0h4v4h-4Z"/></clipPath>');
    expect(svg.match(/<g/g)!.length).toBe(svg.match(/<\/g>/g)!.length);
  });

  it('reads CSS font shorthands', () => {
    expect(parseFont('600 11px system-ui, sans-serif')).toEqual({ style: '', weight: '600', size: 11, family: 'system-ui, sans-serif' });
    expect(parseFont('italic bold 12.5px Georgia')).toEqual({ style: 'italic', weight: '700', size: 12.5, family: 'Georgia' });
    expect(parseFont('nonsense').size).toBe(10);
  });
});

// ------------------------------------------------------------------ export --

describe('export', () => {
  function world() {
    const { editor, room } = setup();
    const a = room(rect(0, 0, 6, 4), 'Gate Hall');
    const b = room(rect(6, 1, 4, 3), 'Root Tunnel');
    room(rect(20, 20, 2, 2), 'Far Room');
    const sheetId = editor.activeSheetId;
    const key = createRequirement('Red Key', '#ff6b9e', 'key');
    editor.dispatch(addRequirement(editor.doc, key));
    editor.dispatch(addRegion(editor.doc, sheetId, createRegion('Mossy Vale', '#7cf29c'), [a.id, b.id]));
    editor.dispatch(addDoors(editor.doc, sheetId, [createDoor({ layerId: editor.activeLayerId, roomId: a.id, partId: a.parts[0]!.id, side: 'e', offset: C, width: C, type: 'locked', requirementId: key.id })]));
    const icon = createIcon({ layerId: editor.activeLayerId, kind: 'key', x: 2 * C, y: 2 * C, size: C, roomId: a.id, givesRequirementId: key.id });
    editor.dispatch(addIcons(editor.doc, sheetId, [icon]));
    editor.dispatch(addNotes(editor.doc, sheetId, [createNote({ layerId: editor.activeLayerId, kind: 'label', x: 0, y: -2 * C, size: 16, text: 'The Vale' })]));
    return { editor, a, b, icon };
  }

  it('the whole map is everything on the sheet plus a cell of margin, at 100%; or the fixed map size', () => {
    const { editor } = world();
    const r = planExport(editor.doc, editor.activeSheet, OPTS, { selectionSheet: null, view: null });
    if (!r.ok) throw new Error(r.error);
    expect(r.plan.rect.x).toBe(-C);
    expect(r.plan.rect.y).toBeLessThanOrEqual(-3 * C); // the label above the rooms
    expect(r.plan.rect.x + r.plan.rect.width).toBe(23 * C);
    expect(r.plan.zoom).toBe(1);
    expect(r.plan.pixelWidth).toBe(r.plan.width);
    const two = planExport(editor.doc, editor.activeSheet, { ...OPTS, scale: 2 }, { selectionSheet: null, view: null });
    expect(two.ok && two.plan.pixelWidth).toBe(r.plan.width * 2);

    editor.dispatch(setSheetProps(editor.doc, editor.activeSheetId, { mapBounds: rect(0, 0, 40, 20) }));
    const fixed = planExport(editor.doc, editor.activeSheet, OPTS, { selectionSheet: null, view: null });
    expect(fixed.ok && fixed.plan.rect).toEqual(rect(0, 0, 40, 20));
    expect(fixed.ok && [fixed.plan.width, fixed.plan.height]).toEqual([40 * C, 20 * C]);
  });

  it('a selection export holds only the selected rooms with their doors, icons and notes', () => {
    const { editor, a, icon } = world();
    expect(selectionSheet(editor)).toBeNull();
    const none = planExport(editor.doc, editor.activeSheet, { ...OPTS, area: 'selection' }, { selectionSheet: null, view: null });
    expect(none.ok).toBe(false);
    editor.setSelection([a.id]);
    const sheet = selectionSheet(editor)!;
    expect(sheet.rooms.map((r) => r.name)).toEqual(['Gate Hall']);
    expect(sheet.doors).toHaveLength(1);
    expect(sheet.icons.map((i) => i.id)).toEqual([icon.id]);
    expect(sheet.notes).toHaveLength(0);
    const r = planExport(editor.doc, editor.activeSheet, { ...OPTS, area: 'selection' }, { selectionSheet: sheet, view: null });
    expect(r.ok && r.plan.rect).toEqual(rect(-1, -1, 8, 6));
  });

  it('a view export is exactly what is on screen', () => {
    const { editor } = world();
    const view = { camera: { x: 100, y: 50, zoom: 2 }, width: 800, height: 600 };
    const r = planExport(editor.doc, editor.activeSheet, { ...OPTS, area: 'view', scale: 2 }, { selectionSheet: null, view });
    expect(r.ok && r.plan).toMatchObject({ rect: { x: 100, y: 50, width: 400, height: 300 }, zoom: 2, width: 800, height: 600, pixelWidth: 1600, pixelHeight: 1200, reduced: false });
  });

  it("a PNG too large for Chrome is scaled down to fit and says so; SVG is not limited", () => {
    const { editor } = world();
    editor.dispatch(setSheetProps(editor.doc, editor.activeSheetId, { mapBounds: { x: 0, y: 0, width: 12000, height: 6000 } }));
    const r = planExport(editor.doc, editor.activeSheet, { ...OPTS, scale: 4 }, { selectionSheet: null, view: null });
    if (!r.ok) throw new Error(r.error);
    expect(r.plan.reduced).toBe(true);
    expect(r.plan.scale).toBeLessThan(4);
    expect(r.plan.pixelWidth).toBeLessThanOrEqual(MAX_SIDE);
    expect(r.plan.pixelWidth * r.plan.pixelHeight).toBeLessThanOrEqual(MAX_PIXELS);
    const svg = planExport(editor.doc, editor.activeSheet, { ...OPTS, format: 'svg', scale: 4 }, { selectionSheet: null, view: null });
    expect(svg.ok && svg.plan).toMatchObject({ width: 12000, height: 6000, scale: 1, reduced: false });
  });

  it('an empty sheet has nothing to export', () => {
    const { editor } = setup();
    const r = planExport(editor.doc, editor.activeSheet, OPTS, { selectionSheet: null, view: null });
    expect(r.ok).toBe(false);
  });

  it('SVG export: well-formed, grouped by kind and layer, text kept as text, in the chosen theme, no editing aids', () => {
    const { editor, a } = world();
    editor.setSelection([a.id]);
    for (const themeId of ['classic-draft', 'neon-draft', 'flat-blocks', 'outline']) {
      const opts = { ...OPTS, format: 'svg' as const, themeId };
      const r = planExport(editor.doc, editor.activeSheet, opts, { selectionSheet: null, view: null });
      if (!r.ok) throw new Error(r.error);
      const svg = renderSvg(editor.doc, r.plan, opts, { tethers: 'all', levels: true }, 'Untitled world');
      expect(svg.startsWith('<?xml')).toBe(true);
      expect(wellFormed(svg)).toBe(true);
      for (const id of ['background', 'grid', 'rooms', 'rooms-Rooms', 'doors', 'room-names', 'region-names', 'tethers', 'icons', 'text']) expect(svg).toContain(`id="${id}"`);
      if (themeId === 'flat-blocks') expect(svg).toContain('id="walls"');
      else expect(svg).not.toContain('id="walls"');
      expect(svg).toContain('>Gate Hall</text>');
      expect(svg).toContain('>MOSSY VALE</text>');
      expect(svg).toContain('>The Vale</text>');
      expect(svg).toContain(`fill="${getTheme(themeId).canvas.background}"`);
    }
    // No grid when asked.
    const opts = { ...OPTS, format: 'svg' as const, grid: false };
    const r = planExport(editor.doc, editor.activeSheet, opts, { selectionSheet: null, view: null });
    expect(r.ok && renderSvg(editor.doc, r.plan, opts, { tethers: 'all', levels: true })).not.toContain('id="grid"');
  });
});

// --------------------------------------------------------- shortcuts, prefs --

describe('shortcuts and preferences', () => {
  const key = (k: string, mods: { meta?: boolean; shift?: boolean } = {}) =>
    matchAction({ key: k, code: k.length === 1 ? `Key${k.toUpperCase()}` : k, metaKey: !!mods.meta, ctrlKey: false, shiftKey: !!mods.shift, altKey: false } as KeyboardEvent, DEFAULT_KEYMAP, true);

  it('Mod+Shift+E exports, M toggles the minimap, and Mod+E is still Merge', () => {
    expect(key('E', { meta: true, shift: true })).toBe('file.export');
    expect(key('m')).toBe('view.minimap');
    expect(key('e', { meta: true })).toBe('edit.merge');
  });

  it('the minimap is shown by default', () => {
    expect(new PrefsStore(null).get().minimap).toBe(true);
  });
});

/** A small check that tags open and close in order (no XML parser in Node). */
function wellFormed(xml: string): boolean {
  const body = xml.replace(/<\?xml[^>]*\?>/, '');
  const stack: string[] = [];
  for (const m of body.matchAll(/<(\/?)([A-Za-z][\w:-]*)[^>]*?(\/?)>/g)) {
    const [, close, name, self] = m;
    if (self) continue;
    if (close) {
      if (stack.pop() !== name) return false;
    } else stack.push(name!);
  }
  return stack.length === 0;
}

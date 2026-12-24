import { expect, test, type Page } from '@playwright/test';
import { openApp } from '../support/app';
import { canvasBox, load, place, select, type Scene } from './scene';

/** Pictures for the "level presets" slides. Run with `npm run shots -- tests/shots/v2step7b.spec.ts`. */

const OUT = 'public/whats-new/v2-step-7b';
const LOOK = process.env.OMNIA_LOOK;
const ROOM = { x: 24, y: 16 };

type Terrain = NonNullable<Scene['rooms'][number]['terrain']>;

/** A room of 48 × 28 tiles with a spike pit to jump over. */
const GROUND: Terrain = {
  blocks: [
    [[0, 22, 14, 6]],
    [[26, 22, 22, 6]],
    [[14, 26, 12, 2]],
    [[36, 14, 12, 2]],
  ],
  platforms: [[17, 19, 3], [21, 16, 3]],
  figures: [[4, 22]],
};

const scene = (terrain: Terrain): Scene => ({
  rooms: [
    { name: 'Moss Gallery', color: '#7cf29c', parts: [[24, 16, 12, 7]], terrain },
    { name: 'Stair', color: '#5ad1ff', parts: [[36, 14, 5, 12]] },
    { name: 'Cellar', color: '#b48cff', parts: [[18, 18, 6, 4]] },
  ],
});

/** Presets of a trap, a lift and a jump puzzle, and the drawer open. */
async function stock(page: Page): Promise<void> {
  await page.evaluate(() => {
    const { editor, prefs } = (window as any).__omnia;
    const t = 8;
    const block = (id: string, x: number, y: number, w: number, h: number, surface?: string) => ({ id, type: 'block', rects: [{ x: x * t, y: y * t, width: w * t, height: h * t }], ...(surface && { surface }) });
    const platform = (id: string, x: number, y: number, w: number) => ({ id, type: 'platform', x: x * t, y: y * t, width: w * t });
    const lever = (id: string, x: number, y: number) => ({ id, type: 'trigger', kind: 'lever', x: x * t, y: y * t, width: t, height: t });
    const wire = (id: string, from: string, to: string) => ({ id, type: 'wire', from, to, text: '' });
    const item = (id: string, kind: string, x: number, y: number) => ({ id, type: 'item', kind, x: x * t, y: y * t, size: t, label: '', givesRequirementId: null, requirementId: null });
    const presets = [
      { name: 'Spike pit', elements: [block('a', 0, 2, 3, 4), block('b', 9, 2, 3, 4), block('c', 3, 5, 6, 1), block('d', 3, 4, 6, 1, 'kill'), platform('e', 5, 1, 2)] },
      { name: 'Trap door drop', elements: [block('a', 0, 4, 5, 2), { id: 'b', type: 'trapDoor', x: 5 * t, y: 4 * t, width: 3 * t, hinge: 'left' }, block('c', 8, 4, 5, 2), lever('l', 1, 3), wire('w', 'l', 'b'), item('i', 'item', 10, 3)] },
      { name: 'Climb', elements: [platform('a', 0, 9, 4), platform('b', 5, 6, 4), platform('c', 0, 3, 4), block('d', 5, 0, 4, 2), item('i', 'item', 1, 2)] },
    ];
    const { doc, levelRoomId } = editor;
    editor.replaceDocument({ ...doc, levelPresets: presets.map((p, i) => ({ id: `lp${i}`, requirements: [], ...p })) });
    editor.openLevel(levelRoomId);
    prefs.set({ presetsOpen: true });
  });
  await page.getByTestId('preset-card').first().waitFor();
  await settle(page);
}

/** The canvas and the drawer under it, so both are in the picture. */
async function withDrawer(page: Page, col: number, row: number, zoom: number) {
  await page.setViewportSize({ width: 1240, height: 700 });
  await settle(page);
  const c = await canvasBox(page);
  await place(page, ROOM.x + col / 4, ROOM.y + row / 4, c.x, c.y, zoom);
  await settle(page);
  const drawer = (await page.getByTestId('presets-drawer').boundingBox())!;
  const bottom = drawer.y + drawer.height;
  const width = 860;
  const height = (width * 9) / 16;
  return { x: c.x, y: bottom - height, width, height };
}

const settle = (page: Page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
const quiet = (page: Page) => page.mouse.move(5, 5).then(() => settle(page));

async function open(page: Page, terrain = GROUND) {
  await openApp(page, { minimap: false });
  const ids = await load(page, scene(terrain));
  await select(page, [ids.rooms['Moss Gallery']!]);
  await page.getByTestId('canvas').focus();
  await page.keyboard.press('Enter');
  await settle(page);
  return ids;
}

/** A 16:9 picture of the canvas round a tile. */
async function frame(page: Page, col: number, row: number, zoom: number, width = 800, top = 90) {
  const c = await canvasBox(page);
  const height = (width * 9) / 16;
  const clip = { x: c.x + (c.width - width) / 2, y: c.y + top, width, height };
  await place(page, ROOM.x + col / 4, ROOM.y + row / 4, clip.x + width / 2, clip.y + height / 2, zoom);
  await settle(page);
  return clip;
}

if (LOOK) {
  for (const theme of ['neon-draft', 'classic-draft', 'flat-blocks', 'outline']) {
    test(`look ${theme}`, async ({ page }) => {
      await open(page);
      await page.evaluate((themeId) => {
        const { editor } = (window as any).__omnia;
        editor.replaceDocument({ ...editor.doc, settings: { ...editor.doc.settings, themeId } });
        editor.openLevel(editor.doc.sheets[0].rooms[0].id);
      }, theme);
      let clip = await frame(page, 24, 14, 1.9, 860, 60);
      await quiet(page);
      await page.screenshot({ path: `${LOOK}/${theme}-level.png`, clip });
      clip = await frame(page, 24, 14, 0.8, 860, 60);
      await page.screenshot({ path: `${LOOK}/${theme}-far.png`, clip: { ...clip, x: clip.x + 215, y: clip.y + 120, width: 430, height: 242 } });
    });
  }
}

/** A preset on its way into the level. */
test('drag', async ({ page }) => {
  await open(page, { ...GROUND, blocks: [[[0, 22, 16, 6]], [[28, 22, 20, 6]], [[36, 14, 12, 2]], [[16, 26, 12, 2]]], platforms: [] });
  await stock(page);
  const clip = await withDrawer(page, -3, 0.5, 2.1);
  const card = (await page.getByTestId('preset-card').first().boundingBox())!;
  const c = await canvasBox(page);
  await page.mouse.move(card.x + 60, card.y + 40);
  await page.mouse.down();
  await page.mouse.move(c.x + (3 + 22) * 8 * 2.1, c.y + (23.5 - 0.5) * 8 * 2.1, { steps: 8 });
  await settle(page);
  await page.screenshot({ path: `${OUT}/drag.png`, clip });
  await page.keyboard.press('Escape');
  await page.mouse.up();
});

/** What was selected has just been saved, and its name is being typed. */
test('save', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const { editor } = (window as any).__omnia;
    editor.setElementSelection(editor.levelContents.filter((e: any) => e.type === 'platform' || e.rects?.[0].x === 14 * 8).map((e: any) => e.id));
  });
  await page.getByTestId('canvas').focus();
  await page.keyboard.press('ControlOrMeta+Shift+p');
  await expect(page.getByTestId('preset-name-input')).toBeFocused();
  await page.keyboard.type('Pit jump');
  const clip = await withDrawer(page, -3, 0.5, 2.1);
  await page.screenshot({ path: `${OUT}/save.png`, clip });
});

/** The same drawer in the level and its toggle. */
test('drawer', async ({ page }) => {
  await open(page);
  await stock(page);
  await page.setViewportSize({ width: 1240, height: 700 });
  await withDrawer(page, 20, 0.5, 2.1);
  const drawer = (await page.getByTestId('presets-drawer').boundingBox())!;
  await quiet(page);
  await page.screenshot({ path: `${OUT}/cards.png`, clip: { x: drawer.x, y: drawer.y + drawer.height - 281, width: 500, height: 281 } });
});

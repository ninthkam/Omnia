import { test, type Page } from '@playwright/test';
import { mapToPage, openApp } from '../support/app';
import { canvasBox, load, place, select, type Scene } from './scene';

/** Pictures for the "surfaces, items and the player" slides. Run with `npm run shots -- tests/shots/v2step4a.spec.ts`. */

const OUT = 'public/whats-new/v2-step-4a';
const LOOK = process.env.OMNIA_LOOK;
const T = 8;
const MILL = { x: 24, y: 16 };

type Terrain = NonNullable<Scene['rooms'][number]['terrain']>;

/** A room of 40 × 20 tiles with one of everything. */
const EVERYTHING: Terrain = {
  shapes: [
    [[0, 0], [40, 0], [40, 2], [33, 1.6, 1], [26, 3, 1], [18, 1.8, 1], [9, 3.2, 1], [3, 5, 1], [0, 4.4]],
    [[0, 20], [0, 12], [5, 12], [7.5, 14.5], [9, 15], [9, 20]],
  ],
  blocks: [[[9, 17, 6, 3]], [[15, 14, 5, 6]], [[20, 18, 9, 2]], [[29, 13, 11, 7]]],
  platforms: [[10, 10.5, 4, 'crumbling'], [22, 9, 4], [30, 7, 5, 'breakable']],
  surfaces: [['kill', 9, 16, 6, 1], ['water', 20, 15, 9, 3, 'e'], ['bumper', 16, 13, 2, 1], ['breakable', 29, 9, 2, 4]],
  items: [['save', 2.5, 11.5], ['upgrade', 32.5, 6.5, '', 'Dash'], ['collectible', 11.5, 9.8], ['collectible', 12.5, 9.8], ['lock', 36.5, 12.5, '', 'Rust Key'], ['exit', 38.5, 12.5]],
  figures: [[4.5, 12], [24, 9], [34, 13]],
};
const scene = (terrain: Terrain): Scene => ({
  requirements: [
    { name: 'Dash', color: '#5ef0e0', kind: 'ability' },
    { name: 'Rust Key', color: '#ff9d5c', kind: 'key' },
  ],
  rooms: [
    { name: 'Tide Mill', color: '#b48cff', parts: [[24, 16, 10, 5]], terrain },
    { name: 'Weir', color: '#5ad1ff', parts: [[18, 17, 6, 4]], terrain: { blocks: [[[0, 13, 7, 3]], [[17, 11, 7, 5]]], surfaces: [['water', 7, 12, 10, 4], ['kill', 7, 0, 10, 1]], platforms: [[9, 8, 5, 'crumbling']], items: [['collectible', 11.5, 7]] } },
    { name: 'Loft', color: '#7cf29c', parts: [[34, 14, 6, 7]], terrain: { blocks: [[[0, 21, 24, 7]]], surfaces: [['breakable', 9, 17, 5, 4], ['bumper', 18, 20, 3, 1]], platforms: [[3, 12, 6], [14, 9, 6]], items: [['collectible', 5.5, 11], ['collectible', 7.5, 11], ['boss', 17, 7]] } },
  ],
  icons: [{ kind: 'save', at: [35, 15], label: 'Bench' }],
});

const settle = (page: Page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
const at = (page: Page, col: number, row: number) => mapToPage(page, MILL.x * 32 + col * T, MILL.y * 32 + row * T);

async function open(page: Page, terrain = EVERYTHING) {
  await openApp(page, { minimap: false });
  const ids = await load(page, scene(terrain));
  await select(page, [ids.rooms['Tide Mill']!]);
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
  await place(page, MILL.x + col / 4, MILL.y + row / 4, clip.x + width / 2, clip.y + height / 2, zoom);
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
      let clip = await frame(page, 20, 10, 2.6, 860, 60);
      await page.mouse.move(5, 5);
      await page.screenshot({ path: `${LOOK}/${theme}-level.png`, clip });
      await page.keyboard.press('Escape');
      await settle(page);
      clip = await frame(page, 20, 10, 1, 860, 60);
      await page.screenshot({ path: `${LOOK}/${theme}-map.png`, clip });
    });
  }
}

/** The left end of the canvas, with the tool's bar in the picture. */
async function corner(page: Page, col: number, row: number, zoom: number, width = 720) {
  const c = await canvasBox(page);
  const clip = { x: c.x, y: c.y, width, height: (width * 9) / 16 };
  await place(page, MILL.x + col / 4, MILL.y + row / 4, clip.x + 20, clip.y + 100, zoom);
  await settle(page);
  return clip;
}

test('surfaces', async ({ page }) => {
  await open(page, { ...EVERYTHING, items: [], figures: [] });
  await page.keyboard.press('b');
  await page.keyboard.press('2');
  const clip = await corner(page, 8, 6, 2.55, 720);
  await page.mouse.move(5, 5);
  await settle(page);
  await page.screenshot({ path: `${OUT}/surfaces.png`, clip });
});

test('current', async ({ page }) => {
  await open(page, { ...EVERYTHING, items: [], figures: [] });
  await page.keyboard.press('v');
  await page.setViewportSize({ width: 1100, height: 760 });
  await settle(page);
  const c = await canvasBox(page);
  await place(page, MILL.x + 15.2 / 4, MILL.y + 8 / 4, c.x + c.width - 430, c.y + 20, 3.4);
  await settle(page);
  const p = await at(page, 24, 17.2);
  await page.mouse.click(p.x, p.y);
  await page.getByTestId('surface-kind').scrollIntoViewIfNeeded();
  await settle(page);
  const kinds = (await page.getByTestId('surface-kind').boundingBox())!;
  const width = 1100 - (c.x + c.width - 430);
  const height = (width * 9) / 16;
  await page.mouse.move(5, 5);
  await settle(page);
  await page.screenshot({ path: `${OUT}/current.png`, clip: { x: c.x + c.width - 430, y: Math.max(c.y, kinds.y - 90), width, height } });
});

test('items', async ({ page }) => {
  await open(page, { ...EVERYTHING, figures: [] });
  await page.keyboard.press('i');
  await page.getByTestId('item-kind-upgrade').click();
  const clip = await corner(page, 20.5, 2.5, 3.3, 760);
  const p = await at(page, 25.5, 8.5);
  await page.mouse.move(p.x, p.y);
  await settle(page);
  await page.screenshot({ path: `${OUT}/items.png`, clip });
});

test('player', async ({ page }) => {
  await open(page, { ...EVERYTHING, items: [], figures: [[3.5, 12], [12.5, 10.5], [17.5, 13], [24, 9], [35, 13]] });
  const clip = await frame(page, 20, 10, 2.45, 800, 60);
  await page.mouse.move(5, 5);
  await settle(page);
  await page.screenshot({ path: `${OUT}/player.png`, clip });
});

test('map', async ({ page }) => {
  await open(page);
  await page.keyboard.press('Escape');
  await select(page, []);
  const clip = await frame(page, 20, 8, 1.08, 800, 60);
  await page.mouse.move(5, 5);
  await settle(page);
  await page.screenshot({ path: `${OUT}/map.png`, clip });
});

import { test, type Page } from '@playwright/test';
import { mapToPage, openApp } from '../support/app';
import { canvasBox, load, place, select, type Scene } from './scene';

/** Pictures for the "moving things" slides. Run with `npm run shots -- tests/shots/v2step4b.spec.ts`. */

const OUT = 'public/whats-new/v2-step-4b';
const LOOK = process.env.OMNIA_LOOK;
const T = 8;
const MILL = { x: 24, y: 16 };

type Terrain = NonNullable<Scene['rooms'][number]['terrain']>;

/** A room of 40 × 20 tiles with one of everything that moves. */
const EVERYTHING: Terrain = {
  shapes: [
    [[0, 0], [40, 0], [40, 2], [33, 1.6, 1], [26, 2.6, 1], [18, 1.6, 1], [9, 2.4, 1], [3, 4, 1], [0, 3.4]],
    [[0, 20], [0, 9], [5, 9], [14, 15], [14, 20]],
  ],
  blocks: [[[20, 15, 5, 5]], [[27, 15, 3, 5]], [[30, 13, 10, 7]]],
  platforms: [[33, 6, 7]],
  surfaces: [['kill', 14, 18, 6, 2]],
  moving: [
    { roller: [[2, 8], [5.4, 8], [13.6, 13.4]], size: 2 },
    { mover: [[15.5, 13], [15.5, 6], [21.5, 6]] },
    { trapDoor: [25, 15, 2] },
    { launchPad: [32, 13], aim: [3, -8] },
    { mover: [[27, 5], [30, 5], [30, 9], [27, 9]], size: [2, 1], loop: true },
  ],
  figures: [[22.5, 15], [36, 13]],
};
const scene = (terrain: Terrain): Scene => ({
  rooms: [
    { name: 'Tide Mill', color: '#b48cff', parts: [[24, 16, 10, 5]], terrain },
    { name: 'Weir', color: '#5ad1ff', parts: [[18, 17, 6, 4]], terrain: { blocks: [[[0, 13, 7, 3]], [[17, 9, 7, 7]]], surfaces: [['kill', 7, 14, 10, 2]], moving: [{ mover: [[8.5, 11], [15.5, 11]] }, { launchPad: [4, 13], aim: [3, -7] }] } },
    { name: 'Loft', color: '#7cf29c', parts: [[34, 14, 6, 7]], terrain: { blocks: [[[0, 21, 12, 7]], [[15, 21, 9, 7]]], platforms: [[3, 12, 6]], moving: [{ trapDoor: [12, 21, 3], hinge: 'right' }, { mover: [[13, 6], [19, 6], [19, 12], [13, 12]], size: [2, 2], loop: true }] } },
  ],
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


const quiet = (page: Page) => page.mouse.move(5, 5).then(() => settle(page));

/** The left end of the canvas, with the tool's bar in the picture. */
async function corner(page: Page, col: number, row: number, zoom: number, width = 720) {
  const c = await canvasBox(page);
  const clip = { x: c.x, y: c.y, width, height: (width * 9) / 16 };
  await place(page, MILL.x + col / 4, MILL.y + row / 4, clip.x + 20, clip.y + 60, zoom);
  await settle(page);
  return clip;
}

test('things', async ({ page }) => {
  await open(page);
  await page.keyboard.press('m');
  const clip = await corner(page, 0.5, 2, 2.35, 780);
  await quiet(page);
  await page.screenshot({ path: `${OUT}/things.png`, clip });
});

test('path', async ({ page }) => {
  await open(page);
  const clip = await frame(page, 18.5, 9, 3.6, 760, 60);
  const p = await at(page, 14.4, 13.1);
  await page.mouse.click(p.x, p.y);
  await quiet(page);
  await page.screenshot({ path: `${OUT}/path.png`, clip });
});

test('loop', async ({ page }) => {
  await open(page);
  await page.setViewportSize({ width: 1100, height: 760 });
  await settle(page);
  const c = await canvasBox(page);
  await place(page, MILL.x + 24.5 / 4, MILL.y + 1 / 4, c.x + c.width - 430, c.y + 20, 5);
  await settle(page);
  const p = await at(page, 26.4, 4.7);
  await page.mouse.click(p.x, p.y);
  await page.getByTestId('mover-goes').scrollIntoViewIfNeeded();
  await quiet(page);
  const width = 1100 - (c.x + c.width - 430);
  await page.screenshot({ path: `${OUT}/loop.png`, clip: { x: c.x + c.width - 430, y: c.y, width, height: (width * 9) / 16 } });
});

test('doors and pads', async ({ page }) => {
  await open(page);
  const clip = await frame(page, 29.5, 10.5, 3.6, 760, 60);
  const p = await at(page, 32.5, 12.9);
  await page.mouse.click(p.x, p.y);
  await quiet(page);
  await page.screenshot({ path: `${OUT}/pad.png`, clip });
});

test('map', async ({ page }) => {
  await open(page);
  await page.keyboard.press('Escape');
  await select(page, []);
  const clip = await frame(page, 20, 8, 1.08, 800, 60);
  await quiet(page);
  await page.screenshot({ path: `${OUT}/map.png`, clip });
});

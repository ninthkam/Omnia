import { test, type Page } from '@playwright/test';
import { mapToPage, openApp } from '../support/app';
import { canvasBox, load, place, select, type Scene } from './scene';

/** Pictures for the "camera zones" slides. Run with `npm run shots -- tests/shots/v2step6b.spec.ts`. */

const OUT = 'public/whats-new/v2-step-6b';
const LOOK = process.env.OMNIA_LOOK;
const ROOM = { x: 24, y: 16 };

type Terrain = NonNullable<Scene['rooms'][number]['terrain']>;

/** A room of 72 × 40 tiles: a hall to walk through, with a boss room on its right. */
const GROUND: Terrain = {
  shapes: [
    [[0, 0], [72, 0], [72, 2], [60, 3, 1], [46, 2, 1], [30, 3.4, 1], [14, 2.2, 1], [0, 4]],
    [[0, 40], [0, 32], [14, 32], [18, 34, 1], [26, 34, 1], [30, 31], [38, 31], [38, 40]],
  ],
  blocks: [[[38, 31, 34, 9]], [[40, 2, 3, 19]], [[0, 18, 9, 2]], [[17, 22, 8, 2]]],
  platforms: [[10, 26, 5], [28, 17, 6], [48, 24, 5], [61, 24, 5]],
  items: [['save', 2, 17.4, ''], ['enemy', 57, 30.3, 'Warden']],
  figures: [[6, 32]],
};
const ZONES: Terrain['zones'] = [
  ['follow', 0, 0, 40, 40, 'Hall'],
  ['fixed', 40, 18, 32, 18, 'Boss'],
];
const EVERYTHING: Terrain = { ...GROUND, zones: ZONES };

const scene = (terrain: Terrain): Scene => ({
  rooms: [
    { name: 'Signal Tower', color: '#5ad1ff', parts: [[24, 16, 18, 10]], terrain },
    { name: 'Stair', color: '#7cf29c', parts: [[42, 14, 5, 12]] },
    { name: 'Cellar', color: '#b48cff', parts: [[18, 20, 6, 4]] },
  ],
});

const settle = (page: Page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
const quiet = (page: Page) => page.mouse.move(5, 5).then(() => settle(page));

async function open(page: Page, terrain = EVERYTHING) {
  await openApp(page, { minimap: false });
  const ids = await load(page, scene(terrain));
  await select(page, [ids.rooms['Signal Tower']!]);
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
      let clip = await frame(page, 36, 20, 1.42, 860, 60);
      await quiet(page);
      await page.screenshot({ path: `${LOOK}/${theme}-level.png`, clip });
      clip = await frame(page, 36, 20, 0.55, 860, 60);
      await page.screenshot({ path: `${LOOK}/${theme}-far.png`, clip: { ...clip, x: clip.x + 215, y: clip.y + 120, width: 430, height: 242 } });
    });
  }
}

/** Selects the nth piece of a type. */
const pick = (page: Page, type: string, n = 0) =>
  page.evaluate(([type, n]) => {
    const { editor } = (window as any).__omnia;
    editor.setElementSelection([editor.levelContents.filter((e: any) => e.type === type)[n as number].id]);
  }, [type, n] as const);

/** The right end of the canvas with the inspector beside it. */
async function beside(page: Page, col: number, row: number, zoom: number, canvas = 430) {
  await page.setViewportSize({ width: 1100, height: 760 });
  await settle(page);
  const c = await canvasBox(page);
  const x = c.x + c.width - canvas;
  await place(page, ROOM.x + col / 4, ROOM.y + row / 4, x, c.y, zoom);
  await settle(page);
  const width = 1100 - x;
  return { x, y: c.y, width, height: (width * 9) / 16 };
}

/** The left end of the canvas, with the tool's bar in the picture. */
async function corner(page: Page, col: number, row: number, zoom: number, width = 720) {
  const c = await canvasBox(page);
  await place(page, ROOM.x + col / 4, ROOM.y + row / 4, c.x + 20, c.y + 60, zoom);
  await settle(page);
  return { x: c.x, y: c.y, width, height: (width * 9) / 16 };
}

test('level', async ({ page }) => {
  await open(page);
  await select(page, []);
  const clip = await frame(page, 36, 20, 1.42, 860, 60);
  await quiet(page);
  await page.screenshot({ path: `${OUT}/level.png`, clip });
});

/** The bar, and the ghost of one screen under the pointer. */
test('draw', async ({ page }) => {
  await open(page, { ...GROUND, zones: [ZONES![0]!] });
  await page.keyboard.press('z');
  await page.keyboard.press('2');
  const clip = await corner(page, 0, 0, 1.3, 860);
  const p = await mapToPage(page, (ROOM.x + 56 / 4) * 32, (ROOM.y + 27 / 4) * 32);
  await page.mouse.move(p.x, p.y, { steps: 4 });
  await settle(page);
  await page.screenshot({ path: `${OUT}/draw.png`, clip });
});

/** A selected zone, with one camera view inside it. */
test('view', async ({ page }) => {
  await open(page);
  const clip = await beside(page, -2, -6, 1.36, 560);
  await pick(page, 'zone', 0);
  await quiet(page);
  await page.screenshot({ path: `${OUT}/view.png`, clip });
});

test('size', async ({ page }) => {
  await open(page, { ...GROUND, zones: [['follow', 14, 14, 24, 14, 'Ledges']] });
  const clip = await beside(page, 4, 4, 1.8, 560);
  await pick(page, 'zone', 0);
  await page.getByTestId('zone-small').scrollIntoViewIfNeeded();
  await quiet(page);
  await page.screenshot({ path: `${OUT}/size.png`, clip });
});

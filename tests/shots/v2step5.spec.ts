import { test, type Page } from '@playwright/test';
import { openApp } from '../support/app';
import { canvasBox, load, place, select, type Scene } from './scene';

/** Pictures for the "markup" slides. Run with `npm run shots -- tests/shots/v2step5.spec.ts`. */

const OUT = 'public/whats-new/v2-step-5';
const LOOK = process.env.OMNIA_LOOK;
const ROOM = { x: 24, y: 16 };

type Terrain = NonNullable<Scene['rooms'][number]['terrain']>;

/** A room of 40 × 20 tiles. */
const GROUND: Terrain = {
  shapes: [
    [[0, 0], [40, 0], [40, 1.6], [32, 2.4, 1], [22, 1.4, 1], [12, 2.6, 1], [4, 1.8, 1], [0, 3]],
    [[0, 20], [0, 14], [8, 14], [10, 15.4, 1], [10.5, 20]],
  ],
  blocks: [[[17, 14, 7, 6]], [[30, 11, 10, 9]], [[0, 7, 6, 2]]],
  platforms: [[12, 11, 3], [25.5, 8, 3]],
  surfaces: [['kill', 10.5, 18, 6.5, 2], ['water', 24, 16, 6, 4]],
  items: [['key', 3, 6.4, '']],
  figures: [[5, 14]],
};
const ROUTES: Terrain['routes'] = [
  {
    name: 'First visit',
    points: [[1, 13], [8, 13, 1], [13.5, 10, 1], [20, 13, 1], [27, 7, 1], [34, 10, 1], [39.4, 10]],
    beats: [[0.8, 'See the key above'], [2, 'First real jump'], [3, 'Safe to rest'], [5, 'Way out']],
  },
  { kind: 'secret', points: [[12.8, 10], [9, 6.6, 1], [4.5, 5.6]], beats: [[1, 'Needs double jump']] },
  { kind: 'return', points: [[38, 10.4], [31, 9.4, 1], [27, 14.6, 1], [22, 13.4, 1], [18, 13.4]] },
];
const ARCS: Terrain['arcs'] = [[[8, 14], [10.5, 9], [13, 11]], [[23, 14], [25.5, 6], [27, 8]]];
const CALLOUTS: Terrain['callouts'] = [[14, 18.2, 15, 15.6, 'First spikes in the game'], [27, 17, 29.8, 15.4, 'Swimming comes later, so this has to look shallow'], [3, 7, 7.5, 4, 'Move the key behind a breakable wall?', true]];
const EVERYTHING: Terrain = { ...GROUND, routes: ROUTES, arcs: ARCS, callouts: CALLOUTS };

const scene = (terrain: Terrain): Scene => ({
  rooms: [
    { name: 'Lamp Gallery', color: '#5ad1ff', parts: [[24, 16, 10, 5]], terrain },
    { name: 'Wick Hall', color: '#7cf29c', parts: [[34, 14, 6, 7]] },
    { name: 'Cellar', color: '#b48cff', parts: [[18, 17, 6, 4]] },
  ],
});

const settle = (page: Page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
const quiet = (page: Page) => page.mouse.move(5, 5).then(() => settle(page));

async function open(page: Page, terrain = EVERYTHING) {
  await openApp(page, { minimap: false });
  const ids = await load(page, scene(terrain));
  await select(page, [ids.rooms['Lamp Gallery']!]);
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
      let clip = await frame(page, 20, 10, 2.6, 860, 60);
      await quiet(page);
      await page.screenshot({ path: `${LOOK}/${theme}-level.png`, clip });
      clip = await frame(page, 20, 10, 0.9, 860, 60);
      await page.screenshot({ path: `${LOOK}/${theme}-far.png`, clip: { ...clip, x: clip.x + 215, y: clip.y + 120, width: 430, height: 242 } });
    });
  }
}

/** Selects a piece of the level by its place in the scene: every route, then every jump, then every callout. */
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
  const clip = await frame(page, 20, 10, 2.5, 860, 60);
  await quiet(page);
  await page.screenshot({ path: `${OUT}/level.png`, clip });
});

test('jump', async ({ page }) => {
  await open(page, { ...GROUND, arcs: ARCS });
  await pick(page, 'arc');
  const clip = await frame(page, 11, 12, 4, 760, 60);
  await quiet(page);
  await page.screenshot({ path: `${OUT}/jump.png`, clip });
});

test('route', async ({ page }) => {
  await open(page, { ...GROUND, routes: ROUTES!.map((r) => ({ ...r, beats: [] })) });
  await page.keyboard.press('r');
  await page.keyboard.press('2');
  const clip = await corner(page, 0.4, 3, 4, 760);
  await pick(page, 'route', 1);
  await quiet(page);
  await page.screenshot({ path: `${OUT}/route.png`, clip });
});

test('beats', async ({ page }) => {
  await open(page, { ...GROUND, routes: [ROUTES![0]!] });
  const clip = await beside(page, 4, 5.4, 2.6, 520);
  await pick(page, 'route');
  await page.getByTestId('beat-list').scrollIntoViewIfNeeded();
  await quiet(page);
  await page.screenshot({ path: `${OUT}/beats.png`, clip });
});

test('callouts', async ({ page }) => {
  await open(page, { ...GROUND, callouts: CALLOUTS });
  const clip = await frame(page, 10.2, 10.8, 3.1, 820, 60);
  await quiet(page);
  await page.screenshot({ path: `${OUT}/callouts.png`, clip });
});

test('hidden', async ({ page }) => {
  await open(page);
  await page.keyboard.press('h');
  await select(page, []);
  const clip = await frame(page, 20, 10, 2.5, 860, 60);
  await quiet(page);
  await page.screenshot({ path: `${OUT}/hidden.png`, clip });
});

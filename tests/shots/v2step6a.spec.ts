import { test, type Page } from '@playwright/test';
import { mapToPage, openApp } from '../support/app';
import { canvasBox, load, place, select, type Scene } from './scene';

/** Pictures for the "triggers and wires" slides. Run with `npm run shots -- tests/shots/v2step6a.spec.ts`. */

const OUT = 'public/whats-new/v2-step-6a';
const LOOK = process.env.OMNIA_LOOK;
const ROOM = { x: 24, y: 16 };

type Terrain = NonNullable<Scene['rooms'][number]['terrain']>;

/** A room of 40 × 20 tiles, with a door in its right wall. */
const GROUND: Terrain = {
  shapes: [
    [[0, 0], [40, 0], [40, 1.6], [32, 2.4, 1], [22, 1.4, 1], [12, 2.6, 1], [4, 1.8, 1], [0, 3]],
    [[0, 20], [0, 14], [8, 14], [10, 15.4, 1], [10.5, 20]],
  ],
  blocks: [[[16, 14, 8, 6]], [[27, 12, 13, 8]], [[0, 7, 6, 2]]],
  surfaces: [['kill', 10.5, 18.5, 5.5, 1.5], ['water', 24, 16, 3, 4]],
  items: [['key', 3, 6.4, ''], ['enemy', 33, 11.4, 'Warden']],
  moving: [{ mover: [[13, 13], [13, 8]] }, { trapDoor: [24, 13.5, 3] }],
  figures: [[5, 14]],
};
const TRIGGERS: Terrain['triggers'] = [['lever', 3, 13], ['plate', 19, 13.75], ['area', 28, 6, 9, 6]];
const WIRES: Terrain['wires'] = [
  ['trigger:0', 'mover:0', 'after 1 second'],
  ['trigger:1', 'trapDoor:0'],
  ['trigger:1', 'item:0', 'first time only'],
  ['trigger:2', 'item:1'],
  ['item:1', 'door:0', 'when defeated'],
];
const EVERYTHING: Terrain = { ...GROUND, triggers: TRIGGERS, wires: WIRES };

const scene = (terrain: Terrain): Scene => ({
  rooms: [
    { name: 'Lock House', color: '#5ad1ff', parts: [[24, 16, 10, 5]], terrain },
    { name: 'Vault', color: '#7cf29c', parts: [[34, 14, 6, 7]] },
    { name: 'Cellar', color: '#b48cff', parts: [[18, 17, 6, 4]] },
  ],
  doors: [{ room: 'Lock House', side: 'e', offset: 2 }],
});

const settle = (page: Page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
const quiet = (page: Page) => page.mouse.move(5, 5).then(() => settle(page));

async function open(page: Page, terrain = EVERYTHING) {
  await openApp(page, { minimap: false });
  const ids = await load(page, scene(terrain));
  await select(page, [ids.rooms['Lock House']!]);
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
  const clip = await frame(page, 20, 10, 2.5, 860, 60);
  await quiet(page);
  await page.screenshot({ path: `${OUT}/level.png`, clip });
});

test('triggers', async ({ page }) => {
  await open(page, { ...GROUND, triggers: TRIGGERS });
  await page.keyboard.press('w');
  const clip = await corner(page, 0, 3, 2.9, 860);
  await quiet(page);
  await page.screenshot({ path: `${OUT}/triggers.png`, clip });
});

/** Drawing a wire, with everything it can lead to lit up. */
test('wire', async ({ page }) => {
  await open(page, { ...GROUND, triggers: TRIGGERS });
  await page.keyboard.press('w');
  const clip = await frame(page, 18, 10.5, 3, 860, 60);
  const at = (col: number, row: number) => mapToPage(page, (ROOM.x + col / 4) * 32, (ROOM.y + row / 4) * 32);
  const from = await at(3.5, 13.5);
  const to = await at(13, 13);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 8 });
  await settle(page);
  await page.screenshot({ path: `${OUT}/wire.png`, clip });
  await page.mouse.up();
});

test('inspector', async ({ page }) => {
  await open(page);
  const clip = await beside(page, 9, 4, 2.4, 430);
  await pick(page, 'trigger', 1);
  await page.getByTestId('sets-off').scrollIntoViewIfNeeded();
  await quiet(page);
  await page.screenshot({ path: `${OUT}/inspector.png`, clip });
});

test('map', async ({ page }) => {
  await open(page);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await select(page, []);
  const clip = await frame(page, 20, 9, 1.9, 860, 60);
  await quiet(page);
  await page.screenshot({ path: `${OUT}/map.png`, clip });
});

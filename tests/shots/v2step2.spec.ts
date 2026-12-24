import { test, type Page } from '@playwright/test';
import { mapToPage, openApp } from '../support/app';
import { canvasBox, load, place, select, shot as shotTo, type Scene } from './scene';

/** Pictures for the v2 step 2 "What's new" slides. Run with `npm run shots -- tests/shots/v2step2.spec.ts`. */

const OUT = 'public/whats-new/v2-step-2';
const shot = (page: Page, name: string, clip: Parameters<typeof shotTo>[3]) => shotTo(page, OUT, name, clip);

/** Size of a level tile in map units, and the hall's top-left corner in cells. */
const T = 8;
const HALL = { x: 24, y: 16 };

const SCENE: Scene = {
  requirements: [{ name: 'Red Key', color: '#ff6b9e', kind: 'key' }],
  rooms: [
    { name: 'Bell Tower', color: '#7cf29c', parts: [[20, 14, 4, 9]] },
    {
      name: 'Great Hall',
      color: '#5ad1ff',
      parts: [[24, 16, 9, 5]],
      terrain: {
        blocks: [
          [[0, 17, 12, 3]],
          [[16, 17, 20, 3]],
          [[22, 13, 7, 4]],
          [[29, 16, 7, 1]],
          [[0, 0, 9, 3]],
          [[28, 0, 8, 2]],
        ],
        slopes: [
          [16, 13, 6, 4, 'se'],
          [29, 13, 4, 3, 'sw'],
          [9, 0, 5, 3, 'nw'],
        ],
        platforms: [
          [4, 12, 5],
          [11, 8, 5],
          [30, 7, 4],
        ],
      },
    },
    { name: 'Well', color: '#7cf29c', parts: [[26, 21, 4, 6]] },
    { name: 'Vault', color: '#5ad1ff', parts: [[33, 15, 6, 6]] },
  ],
  doors: [
    { room: 'Great Hall', side: 'w', offset: 3 },
    { room: 'Great Hall', side: 'e', offset: 3, type: 'locked', requirement: 'Red Key' },
    { room: 'Great Hall', side: 's', offset: 3, type: 'open' },
  ],
  icons: [
    { kind: 'enemy', at: [30.4, 18.7] },
    { kind: 'save', at: [25.5, 19.7] },
  ],
};

test.describe.configure({ mode: 'serial' });

const settle = (page: Page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

async function openHall(page: Page, scene = SCENE) {
  await openApp(page, { minimap: false });
  const ids = await load(page, scene);
  await select(page, [ids.rooms['Great Hall']!]);
  await page.getByTestId('canvas').focus();
  await page.keyboard.press('Enter');
  await settle(page);
  return ids.rooms['Great Hall']!;
}

/** Page position of the middle of a tile in the hall. */
const tile = (page: Page, col: number, row: number) => mapToPage(page, HALL.x * 32 + (col + 0.5) * T, HALL.y * 32 + (row + 0.5) * T);
/** Page position of a crossing of tile lines in the hall. */
const corner = (page: Page, col: number, row: number) => mapToPage(page, HALL.x * 32 + col * T, HALL.y * 32 + row * T);

/** A 16:9 picture of the canvas round a tile. */
async function frame(page: Page, col: number, row: number, zoom: number, width = 800) {
  const c = await canvasBox(page);
  const height = (width * 9) / 16;
  const clip = { x: c.x + (c.width - width) / 2, y: c.y + 90, width, height };
  await place(page, HALL.x + col / 4, HALL.y + row / 4, clip.x + width / 2, clip.y + height / 2, zoom);
  await settle(page);
  return clip;
}

test('terrain', async ({ page }) => {
  await openHall(page);
  const clip = await frame(page, 18, 10.5, 2.35);
  await shot(page, 'terrain', clip);
});

test('blocks', async ({ page }) => {
  await openHall(page);
  const clip = await frame(page, 14, 13, 3.4);
  await page.keyboard.press('b');
  const a = await tile(page, 12, 10);
  const b = await tile(page, 18, 11);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 4 });
  await page.screenshot({ path: `${OUT}/blocks.png`, clip }); // `shot` would move the mouse
  await page.mouse.up();
});

test('slopes', async ({ page }) => {
  await openHall(page);
  const clip = await frame(page, 13, 12, 3.1);
  await page.keyboard.press('s');
  const a = await corner(page, 5, 17);
  const b = await corner(page, 12, 12);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 4 });
  await page.screenshot({ path: `${OUT}/slopes.png`, clip });
  await page.mouse.up();
});

test('select', async ({ page }) => {
  const width = 640;
  const height = 360;
  await openHall(page);
  const right = page.viewportSize()!.width;
  const clip = { x: right - width, y: 0, width, height };
  await place(page, HALL.x + 25 / 4, HALL.y + 14 / 4, clip.x + 175, clip.y + height / 2 + 20, 2.6);
  await settle(page);
  const p = await tile(page, 21, 16);
  await page.mouse.click(p.x, p.y);
  await shot(page, 'select', clip);
});

test('outside', async ({ page }) => {
  const id = await openHall(page);
  // Shrink the room from the right, as on the map.
  await page.evaluate(async (id) => {
    const o = (window as any).__omnia;
    const path = '/src/commands/parts.ts';
    const { setPartRect } = await import(/* @vite-ignore */ path);
    const part = o.editor.index.room(id).parts[0];
    o.editor.dispatch(setPartRect(o.editor.doc, o.editor.activeSheetId, id, part.id, { ...part, width: 7 * 32 }));
  }, id);
  const width = 640;
  const height = 360;
  const right = page.viewportSize()!.width;
  const clip = { x: right - width, y: 0, width, height };
  await place(page, HALL.x + 29 / 4, HALL.y + 14 / 4, clip.x + 175, clip.y + height / 2 + 20, 2.1);
  await shot(page, 'outside', clip);
});

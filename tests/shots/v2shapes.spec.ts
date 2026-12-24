import { test, type Page } from '@playwright/test';
import { mapToPage, openApp } from '../support/app';
import { canvasBox, load, place, select, type Scene } from './scene';

/** Pictures for the "reshaping ground" slides. Run with `npm run shots -- tests/shots/v2shapes.spec.ts`. */

const OUT = 'public/whats-new/v2-shapes';
const T = 8;
const HALL = { x: 24, y: 16 };

const scene = (shapes: [number, number][][]): Scene => ({
  rooms: [
    {
      name: 'Great Hall',
      color: '#5ad1ff',
      parts: [[24, 16, 9, 5]],
      terrain: {
        blocks: [[[0, 17, 36, 3]], [[0, 0, 9, 3]], [[3, 13, 6, 2]]],
        platforms: [[27, 9, 6]],
        shapes: [[[9, 0], [14, 0], [9, 3]], ...shapes],
      },
    },
    { name: 'Bell Tower', color: '#7cf29c', parts: [[20, 14, 4, 9]] },
    { name: 'Vault', color: '#5ad1ff', parts: [[33, 15, 6, 6]] },
  ],
});

const settle = (page: Page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
const at = (page: Page, col: number, row: number) => mapToPage(page, HALL.x * 32 + col * T, HALL.y * 32 + row * T);

async function openHall(page: Page, shapes: [number, number][][]) {
  await openApp(page, { minimap: false });
  const ids = await load(page, scene(shapes));
  await select(page, [ids.rooms['Great Hall']!]);
  await page.getByTestId('canvas').focus();
  await page.keyboard.press('Enter');
  await settle(page);
}

async function click(page: Page, col: number, row: number) {
  const p = await at(page, col, row);
  await page.mouse.click(p.x, p.y);
}

/** A 16:9 picture of the canvas round a tile. */
async function frame(page: Page, col: number, row: number, zoom: number, width = 800) {
  const c = await canvasBox(page);
  const height = (width * 9) / 16;
  const clip = { x: c.x + (c.width - width) / 2, y: c.y + 90, width, height };
  await place(page, HALL.x + col / 4, HALL.y + row / 4, clip.x + width / 2, clip.y + height / 2, zoom);
  await settle(page);
  return clip;
}

test('points', async ({ page }) => {
  await openHall(page, [[[13, 17], [23, 9], [23, 17]]]);
  const clip = await frame(page, 18, 12, 3.6);
  await click(page, 21, 15);
  const top = await at(page, 23, 9);
  await page.mouse.move(top.x, top.y);
  await settle(page);
  await page.screenshot({ path: `${OUT}/points.png`, clip });
});

test('hill', async ({ page }) => {
  await openHall(page, [[[11, 17], [13, 13], [16, 11], [20, 9], [23, 10], [25, 14], [29, 17]]]);
  const clip = await frame(page, 19, 12, 3.6);
  await click(page, 20, 15);
  await click(page, 20, 9);
  await page.keyboard.down('Shift');
  await click(page, 23, 10);
  await page.keyboard.up('Shift');
  await page.mouse.move(5, 5);
  await settle(page);
  await page.screenshot({ path: `${OUT}/hill.png`, clip });
});

test('block', async ({ page }) => {
  await openHall(page, []);
  const [width, height] = [640, 360];
  const clip = { x: page.viewportSize()!.width - width, y: 0, width, height };
  await place(page, HALL.x + 6 / 4, HALL.y + 13.5 / 4, clip.x + 175, clip.y + height / 2, 3.4);
  await settle(page);
  await click(page, 6, 14);
  await page.getByTestId('block-points').click();
  const a = await at(page, 3, 13);
  const b = await at(page, 4, 12);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 4 });
  await page.mouse.up();
  await page.mouse.move(5, 5);
  await settle(page);
  await page.screenshot({ path: `${OUT}/block.png`, clip });
});

import { test, type Page } from '@playwright/test';
import { mapToPage, openApp } from '../support/app';
import { canvasBox, load, place, select, type Scene } from './scene';

/** Pictures for the "drawing freehand" slides. Run with `npm run shots -- tests/shots/v2step3.spec.ts`. */

const OUT = 'public/whats-new/v2-step-3';
const T = 8;
const CAVE = { x: 24, y: 16 };

type Terrain = NonNullable<Scene['rooms'][number]['terrain']>;
const ROCK: Terrain['shapes'] = [
  [[0, 0], [36, 0], [36, 4.6], [31, 3, 1], [25, 5, 1], [18, 2.5, 1], [10, 4, 1], [4, 7, 1], [0, 6]],
];
const FLOOR: NonNullable<Terrain['shapes']>[number] = [[0, 20], [0, 13], [4, 13.4, 1], [8, 16.6, 1], [14, 17, 1], [19, 14.5, 1], [23, 12.6, 1], [28, 14, 1], [32, 17, 1], [36, 16.5], [36, 20]];

const scene = (terrain: Terrain): Scene => ({
  rooms: [
    { name: 'Hollow', color: '#7cf29c', parts: [[24, 16, 9, 5]], terrain },
    { name: 'Bell Tower', color: '#5ad1ff', parts: [[20, 14, 4, 9]] },
    { name: 'Vault', color: '#5ad1ff', parts: [[33, 15, 6, 6]] },
  ],
});

const settle = (page: Page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
const at = (page: Page, col: number, row: number) => mapToPage(page, CAVE.x * 32 + col * T, CAVE.y * 32 + row * T);

async function openCave(page: Page, terrain: Terrain) {
  await openApp(page, { minimap: false });
  const ids = await load(page, scene(terrain));
  await select(page, [ids.rooms.Hollow!]);
  await page.getByTestId('canvas').focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Shift+G');
  await settle(page);
}

/** A 16:9 picture of the canvas round a tile; `top` leaves out what lies over the canvas. */
async function frame(page: Page, col: number, row: number, zoom: number, width = 800, top = 90) {
  const c = await canvasBox(page);
  const height = (width * 9) / 16;
  const clip = { x: c.x + (c.width - width) / 2, y: c.y + top, width, height };
  await place(page, CAVE.x + col / 4, CAVE.y + row / 4, clip.x + width / 2, clip.y + height / 2, zoom);
  await settle(page);
  return clip;
}

/** Drags through some tiles along a smooth line, and keeps the button down. */
async function stroke(page: Page, path: [number, number][]) {
  const p = (i: number) => path[Math.max(0, Math.min(path.length - 1, i))]!;
  for (let i = 0; i + 1 < path.length; i++) {
    for (let k = 0; k <= 10; k++) {
      const t = k / 10;
      const mix = (d: 0 | 1) => 0.5 * (2 * p(i)[d] + (p(i + 1)[d] - p(i - 1)[d]) * t + (2 * p(i - 1)[d] - 5 * p(i)[d] + 4 * p(i + 1)[d] - p(i + 2)[d]) * t * t + (3 * p(i)[d] - p(i - 1)[d] - 3 * p(i + 1)[d] + p(i + 2)[d]) * t ** 3);
      const q = await at(page, mix(0), mix(1));
      await page.mouse.move(q.x, q.y);
      if (i === 0 && k === 0) await page.mouse.down();
    }
  }
}

test('draw', async ({ page }) => {
  await openCave(page, { shapes: ROCK! });
  const clip = await frame(page, 18, 10.5, 2.7);
  await page.keyboard.press('b');
  await stroke(page, [[-1, 21], [-1, 13], [4, 13.4], [8, 16.4], [13, 17], [18, 14.8], [22, 12.6], [27, 13.4], [31, 16.4]]);
  await settle(page);
  await page.screenshot({ path: `${OUT}/draw.png`, clip });
});

test('toggle', async ({ page }) => {
  await openCave(page, { shapes: [...ROCK!, FLOOR], platforms: [[10.3, 11.4, 6.2], [26.4, 8.3, 5]] });
  const c = await canvasBox(page);
  const [width, height] = [640, 360];
  const clip = { x: c.x, y: c.y, width, height };
  await place(page, CAVE.x, CAVE.y, clip.x + 40, clip.y + 66, 1.95);
  await settle(page);
  await page.mouse.move(5, 5);
  await page.screenshot({ path: `${OUT}/toggle.png`, clip });
});

test('round', async ({ page }) => {
  await openCave(page, { shapes: [[[0, 20], [0, 17], [36, 17], [36, 20]], [[8, 14], [8, 10], [20, 10], [24, 11, 1], [22, 13.5, 1], [16, 14]]] });
  const clip = await frame(page, 16, 12.5, 3.8);
  const body = await at(page, 14, 12);
  await page.mouse.click(body.x, body.y);
  const p = await at(page, 24, 11);
  await page.mouse.click(p.x, p.y);
  await page.mouse.move(5, 5);
  await settle(page);
  await page.screenshot({ path: `${OUT}/round.png`, clip });
});

test('erase', async ({ page }) => {
  await openCave(page, { blocks: [[[0, 9, 36, 11]]], slopes: [[14, 3, 12, 6, 'se']], shapes: [] });
  const clip = await frame(page, 18, 10.5, 2.7);
  await page.keyboard.press('e');
  await page.evaluate(() => ((window as any).__omnia.editor.eraserSize = 4));
  await stroke(page, [[-3, 14], [5, 14.6], [11, 16], [16, 14], [20, 10], [23, 7]]);
  await settle(page);
  await page.screenshot({ path: `${OUT}/erase.png`, clip });
});

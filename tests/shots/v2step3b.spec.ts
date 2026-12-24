import { test, type Page } from '@playwright/test';
import { openApp } from '../support/app';
import { canvasBox, load, place, shot, type Scene } from './scene';

/** Pictures for the "levels on the map" slides. Run with `npm run shots -- tests/shots/v2step3b.spec.ts`. */

const OUT = 'public/whats-new/v2-step-3b';
const [GREEN, BLUE, ORANGE] = ['#7cf29c', '#5ad1ff', '#ffa45c'];

const world: Scene = {
  rooms: [
    {
      name: 'Lantern Rest',
      color: GREEN,
      parts: [[0, 2, 8, 5]],
      terrain: { blocks: [[[0, 17, 32, 3]], [[0, 0, 12, 2]]], slopes: [[18, 12, 9, 5, 'se']], shapes: [[[27, 12], [32, 12], [32, 17], [27, 17]]], platforms: [[6, 11, 6], [13, 7, 5]] },
    },
    {
      name: 'Fern Shaft',
      color: GREEN,
      parts: [[8, 0, 4, 12]],
      terrain: { blocks: [[[0, 45, 16, 3]], [[0, 20, 4, 2]]], platforms: [[6, 12, 5], [11, 20, 5], [5, 27, 6], [9, 33, 5], [0, 40, 5], [11, 40, 5]] },
    },
    {
      name: 'Tide Hall',
      color: BLUE,
      parts: [[12, 0, 11, 6]],
      terrain: {
        shapes: [
          [[0, 24], [0, 20], [6, 20.4, 1], [12, 22, 1], [20, 21.4, 1], [27, 17, 1], [34, 15.6, 1], [44, 16], [44, 24]],
          [[10, 0], [38, 0], [34, 3, 1], [27, 4.6, 1], [21, 2.6, 1], [15, 4, 1]],
        ],
        platforms: [[7, 13, 6], [17, 10, 6]],
      },
    },
    {
      name: 'Sunken Way',
      color: BLUE,
      parts: [[12, 6, 11, 6]],
      terrain: { shapes: [[[0, 24], [0, 16], [6, 16.6, 1], [15, 20.6, 1], [27, 20.6, 1], [37, 16.8, 1], [44, 16], [44, 24]], [[0, 0], [44, 0], [44, 3], [36, 6, 1], [28, 3.4, 1], [18, 5, 1], [8, 3, 1], [0, 4]]] },
    },
    { name: 'Vault', color: BLUE, parts: [[23, 0, 5, 5]] },
    {
      name: 'Ember Stair',
      color: ORANGE,
      parts: [[23, 5, 7, 7]],
      terrain: { blocks: [[[0, 20, 28, 8]], [[20, 8, 8, 2]]], slopes: [[7, 15, 8, 5, 'se']], shapes: [[[15, 15], [21, 15], [21, 20], [15, 20]]], platforms: [[3, 11, 5], [12, 7, 5]] },
    },
    { name: 'Root Cellar', color: GREEN, parts: [[1, 7, 7, 5]], terrain: { shapes: [[[0, 20], [0, 15], [7, 15.6, 1], [14, 16.6, 1], [21, 13.6, 1], [28, 12], [28, 20]]], platforms: [[5, 7, 6]] } },
  ],
  doors: [
    { room: 'Lantern Rest', side: 'e', offset: 2 },
    { room: 'Fern Shaft', side: 'e', offset: 4 },
    { room: 'Fern Shaft', side: 'e', offset: 9 },
    { room: 'Tide Hall', side: 'e', offset: 3, type: 'locked' },
    { room: 'Sunken Way', side: 'e', offset: 3 },
    { room: 'Root Cellar', side: 'e', offset: 2 },
  ],
};

async function open(page: Page) {
  await openApp(page, { minimap: false });
  await load(page, world);
  await page.evaluate(() => (window as any).__omnia.editor.setSelection([]));
  const c = await canvasBox(page);
  const [width, height] = [Math.min(800, c.width), (Math.min(800, c.width) * 9) / 16];
  const clip = { x: c.x + (c.width - width) / 2, y: c.y + 60, width, height };
  await place(page, 15, 6, clip.x + width / 2, clip.y + height / 2, width / (32.5 * 32));
  return clip;
}

test('map', async ({ page }) => {
  const clip = await open(page);
  await shot(page, OUT, 'map', clip);
});

test('plain', async ({ page }) => {
  const clip = await open(page);
  await page.getByTestId('canvas').focus();
  await page.keyboard.press('Shift+L');
  await shot(page, OUT, 'plain', clip);
});

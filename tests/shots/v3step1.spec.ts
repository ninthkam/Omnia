import { test, type Page } from '@playwright/test';
import { canvasBox, place, type Scene } from './scene';
import { openRoomLevel, until } from '../support/play';

/** Pictures for the play mode slides. Run with `npm run shots -- tests/shots/v3step1.spec.ts`. */

const OUT = process.env.OMNIA_LOOK ?? 'public/whats-new/v3-step-1';
const WIDTH = 960;
const HEIGHT = 540;

const SCENE: Scene = {
  rooms: [
    {
      name: 'Moss Hollow',
      color: '#7cf29c',
      parts: [[10, 10, 16, 6]],
      terrain: {
        blocks: [[[0, 20, 14, 4]], [[38, 20, 26, 4]]],
        shapes: [
          [[13, 24], [13, 20], [17, 19.4, 1], [21, 17.6, 1], [25, 15], [25, 24]],
          [[0, 0], [30, 0], [26, 3, 1], [19, 2.4, 1], [12, 5, 1], [5, 3.4, 1], [0, 7]],
          [[30, 24], [30, 17.5, 1], [32, 16.4, 1], [35, 17, 1], [38, 20], [38, 24]],
          [[48, 20], [54, 14], [64, 14], [64, 20]],
        ],
        surfaces: [['kill', 25, 22, 5, 2]],
        platforms: [[30, 11, 5], [38, 9, 5], [45, 12, 4]],
        items: [['collectible', 32.5, 10], ['save', 59, 13.5], ['currency', 40.5, 8]],
        figures: [[8, 20]],
      },
    },
  ],
  doors: [
    { room: 'Moss Hollow', side: 'w', offset: 4, width: 1 },
    { room: 'Moss Hollow', side: 'e', offset: 2, width: 1.5 },
  ],
};

async function open(page: Page) {
  await page.setViewportSize({ width: WIDTH, height: HEIGHT + 37 });
  await openRoomLevel(page, SCENE, 'Moss Hollow');
}

test('play button', async ({ page }) => {
  await open(page);
  await page.setViewportSize({ width: 1240, height: 720 });
  const c = await canvasBox(page);
  await place(page, 9.6, 8.6, c.x, c.y, 1.7);
  await page.getByTestId('level-play').hover();
  await page.screenshot({ path: `${OUT}/button.png`, clip: { x: c.x, y: c.y, width: 860, height: 484 } });
});

test('jump', async ({ page }) => {
  await open(page);
  await page.keyboard.press('Enter');
  await until(page, 'c.grounded');
  await page.keyboard.down('Shift');
  await page.keyboard.down('ArrowRight');
  await until(page, 'c.x > 22.5');
  await page.keyboard.down('Space');
  await until(page, 'c.x > 28', true);
  await page.screenshot({ path: `${OUT}/jump.png` });
});

test('anywhere', async ({ page }) => {
  await open(page);
  await page.keyboard.press('Enter');
  await until(page, 'c.grounded');
  // Up on the ledge at the far end.
  await page.evaluate(() => (window as any).__omnia.view.play.session.place({ x: 50, y: 16 }));
  await page.keyboard.down('ArrowRight');
  await until(page, 'c.x > 52', true);
  await page.screenshot({ path: `${OUT}/anywhere.png` });
});

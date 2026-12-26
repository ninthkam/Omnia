import { test } from '@playwright/test';
import { type Scene } from './scene';
import { openRoomLevel, until } from '../support/play';

/** Pictures for the wall and air moves. Run with `npm run shots -- tests/shots/v3step3a.spec.ts`. */

const OUT = process.env.OMNIA_LOOK ?? 'public/whats-new/v3-step-3a';

const SCENE: Scene = {
  requirements: [{ name: 'Dash', color: '#5ef0e0', kind: 'ability' }, { name: 'Glider', color: '#b48cff', kind: 'ability' }],
  rooms: [
    {
      name: 'Windy Shaft',
      color: '#5ad1ff',
      parts: [[10, 10, 16, 8]],
      terrain: {
        blocks: [[[0, 28, 64, 4]], [[16, 8, 6, 20]], [[32, 13, 7, 15]]],
        shapes: [
          [[0, 0], [11, 0], [11, 21], [9, 23, 1], [6, 22, 1], [4, 14, 1], [0, 12]],
          [[44, 0], [64, 0], [64, 9], [58, 7, 1], [51, 4, 1]],
        ],
        surfaces: [['kill', 22, 26, 10, 2]],
        platforms: [[45, 21, 5]],
        items: [['currency', 13.5, 7], ['save', 36.5, 12.5], ['collectible', 57, 27.5]],
        figures: [[3, 28]],
      },
    },
  ],
};

const place = (x: number, y: number) => (window as any).__omnia.view.play.session.place({ x, y });

test('walls', async ({ page }) => {
  await page.setViewportSize({ width: 1120, height: 667 });
  await openRoomLevel(page, SCENE, 'Windy Shaft');
  await page.keyboard.press('Enter');
  await page.evaluate(`(${place})(15.5, 13)`);
  await page.keyboard.down('ArrowRight');
  await until(page, "c.pose === 'slide' && c.y > 16", true);
  await page.screenshot({ path: `${OUT}/walls.png`, clip: { x: 0, y: 37, width: 1120, height: 630 } });
});

test('dash', async ({ page }) => {
  await page.setViewportSize({ width: 1120, height: 630 });
  await openRoomLevel(page, SCENE, 'Windy Shaft', { characterInPlay: true });
  await page.keyboard.press('Enter');
  await page.getByTestId('ability-doubleJump').check();
  await page.getByTestId('ability-dash').check();
  await page.getByTestId('ability-run').scrollIntoViewIfNeeded();
  await page.getByTestId('ability-glide').scrollIntoViewIfNeeded();
  await page.evaluate(`(${place})(20.5, 8)`);
  await page.keyboard.down('Shift');
  await page.keyboard.down('ArrowRight');
  await until(page, 'c.x > 23.2');
  await page.keyboard.down('x');
  await until(page, 'c.dash > 0 && c.x > 25', true);
  await page.screenshot({ path: `${OUT}/dash.png` });
});

test('glide', async ({ page }) => {
  await page.setViewportSize({ width: 1120, height: 667 });
  await openRoomLevel(page, SCENE, 'Windy Shaft');
  await page.evaluate(() => (window as any).__omnia.prefs.set({ characterInPlay: true }));
  await page.keyboard.press('Enter');
  await page.getByTestId('ability-glide').check();
  await page.keyboard.press('k');
  await page.evaluate(`(${place})(41, 13)`);
  await page.keyboard.down('ArrowRight');
  await page.waitForTimeout(150);
  await page.keyboard.down('Space');
  await until(page, "c.pose === 'glide' && c.x > 46", true);
  await page.screenshot({ path: `${OUT}/glide.png`, clip: { x: 0, y: 37, width: 1120, height: 630 } });
});

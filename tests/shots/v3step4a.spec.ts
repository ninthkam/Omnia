import { test } from '@playwright/test';
import { type Scene } from './scene';
import { openRoomLevel, until } from '../support/play';

/** Pictures for swimming and air. Run with `npm run shots -- tests/shots/v3step4a.spec.ts`. */

const OUT = process.env.OMNIA_LOOK ?? 'public/whats-new/v3-step-4a';

const SCENE: Scene = {
  requirements: [{ name: 'Swimming Fins', color: '#5ad1ff', kind: 'ability' }],
  rooms: [
    {
      name: 'Sunken Hall',
      color: '#b48cff',
      parts: [[10, 10, 12, 6]],
      terrain: {
        blocks: [[[0, 21, 48, 3]], [[0, 9, 13, 12]], [[37, 9, 11, 12]]],
        shapes: [[[21, 0], [21.5, 8, 1], [23, 14, 1], [26, 15, 1], [28, 9, 1], [29, 0]], [[13, 21], [13, 17, 1], [16, 18.5, 1], [19, 21]]],
        surfaces: [['water', 13, 10, 24, 11]],
        items: [['collectible', 32, 18.5], ['save', 43, 8.5]],
        figures: [[4, 9]],
      },
    },
  ],
};

const place = (x: number, y: number) => (window as any).__omnia.view.play.session.place({ x, y });

test('swim', async ({ page }) => {
  await page.setViewportSize({ width: 1120, height: 667 });
  await openRoomLevel(page, SCENE, 'Sunken Hall');
  await page.keyboard.press('Enter');
  await page.evaluate(`(${place})(16, 14)`);
  await page.keyboard.down('ArrowRight');
  await page.keyboard.down('ArrowDown');
  await until(page, "c.pose === 'swim' && c.x > 19.6", true);
  await page.screenshot({ path: `${OUT}/swim.png`, clip: { x: 0, y: 37, width: 1120, height: 630 } });
});

test('surface', async ({ page }) => {
  await page.setViewportSize({ width: 1120, height: 667 });
  await openRoomLevel(page, SCENE, 'Sunken Hall');
  await page.keyboard.press('Enter');
  await page.evaluate(`(${place})(33, 13)`);
  await until(page, '!c.under && c.y < 11.6');
  await page.keyboard.down('ArrowRight');
  await page.keyboard.down('Space');
  await until(page, 'c.y < 8.9 && c.x > 35', true);
  await page.screenshot({ path: `${OUT}/surface.png`, clip: { x: 0, y: 37, width: 1120, height: 630 } });
});

test('settings', async ({ page }) => {
  await page.setViewportSize({ width: 1120, height: 630 });
  await openRoomLevel(page, SCENE, 'Sunken Hall', { characterInPlay: true });
  await page.keyboard.press('Enter');
  await page.getByTestId('ability-swim').scrollIntoViewIfNeeded();
  await page.getByTestId('character-panel').evaluate((e) => { e.scrollTop += 240; });
  await page.evaluate(`(${place})(26, 18)`);
  await page.evaluate(() => { (window as any).__omnia.view.play.session.character.stamina = 0.7; });
  await page.keyboard.down('ArrowRight');
  await until(page, "c.pose === 'swim' && c.x > 29", true);
  await page.screenshot({ path: `${OUT}/settings.png` });
});

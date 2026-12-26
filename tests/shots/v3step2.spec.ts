import { test } from '@playwright/test';
import { type Scene } from './scene';
import { openRoomLevel, until } from '../support/play';

/** Pictures for the character panel slides. Run with `npm run shots -- tests/shots/v3step2.spec.ts`. */

const OUT = process.env.OMNIA_LOOK ?? 'public/whats-new/v3-step-2';

const SCENE: Scene = {
  requirements: [{ name: 'Jump Boots', color: '#b48cff', kind: 'ability' }, { name: 'Dash', color: '#7cf29c', kind: 'ability' }],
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

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1120, height: 630 });
  await openRoomLevel(page, SCENE, 'Moss Hollow', { characterInPlay: true });
  await page.keyboard.press('Enter');
  await until(page, 'c.grounded');
});

test('panel', async ({ page }) => {
  await page.keyboard.down('Shift');
  await page.keyboard.down('ArrowRight');
  await until(page, 'c.x > 22.5');
  await page.keyboard.down('Space');
  await until(page, 'c.x > 28', true);
  await page.screenshot({ path: `${OUT}/panel.png` });
});

test('abilities', async ({ page }) => {
  await page.getByTestId('ability-jump-link').selectOption({ label: 'Jump Boots' });
  await page.getByTestId('player-has').getByRole('checkbox').first().uncheck();
  await page.getByTestId('character-fallDamage').scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${OUT}/abilities.png` });
});

test('fall', async ({ page }) => {
  await page.getByTestId('character-fallDamage').check();
  await page.getByTestId('character-deadlyFall').scrollIntoViewIfNeeded();
  await page.evaluate(() => (window as any).__omnia.view.play.session.place({ x: 10, y: 7.5 }));
  await until(page, 's.character.health < 1', true);
  await page.screenshot({ path: `${OUT}/fall.png` });
});

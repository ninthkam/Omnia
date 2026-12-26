import { test, type Page } from '@playwright/test';
import { type Scene } from './scene';
import { openRoomLevel, until } from '../support/play';

/** Pictures for breakable, crumbling and bumper ground. Run with `npm run shots -- tests/shots/v3step5a.spec.ts`. */

const OUT = process.env.OMNIA_LOOK ?? 'public/whats-new/v3-step-5a';

const SCENE: Scene = {
  rooms: [
    {
      name: 'Old Quarry',
      color: '#ffb35c',
      parts: [[10, 10, 16, 5]],
      terrain: {
        blocks: [[[0, 16, 26, 4]], [[44, 16, 20, 4]], [[0, 0, 26, 7]], [[56, 10, 8, 6]]],
        surfaces: [['breakable', 13, 7, 3, 9], ['kill', 26, 18.5, 18, 1.5], ['bumper', 48, 15, 5, 1]],
        platforms: [[27, 14, 3, 'crumbling'], [31.5, 13, 3, 'crumbling'], [36, 13, 3, 'crumbling'], [40.5, 14, 3, 'crumbling']],
        items: [['key', 19, 14.8], ['collectible', 60, 9]],
        figures: [[4, 16]],
      },
    },
  ],
};

const place = (page: Page, x: number, y: number) => page.evaluate(([x, y]) => (window as any).__omnia.view.play.session.place({ x, y }), [x, y] as const);
const open = async (page: Page) => {
  await page.setViewportSize({ width: 1120, height: 667 });
  await openRoomLevel(page, SCENE, 'Old Quarry', { characterInPlay: true });
  await page.keyboard.press('Enter');
};
const clip = { x: 0, y: 37, width: 1120, height: 630 };

test('break', async ({ page }) => {
  await open(page);
  await page.getByTestId('ability-dash').check();
  await page.getByTestId('character-close').click();
  await place(page, 11, 16);
  await until(page, 'c.grounded');
  await page.keyboard.down('ArrowRight');
  await page.keyboard.down('x');
  await until(page, 's.setup.world.changed.size > 0 && c.x > 15', true);
  await page.screenshot({ path: `${OUT}/break.png`, clip });
});

test('crumble', async ({ page }) => {
  await open(page);
  await page.getByTestId('character-close').click();
  await place(page, 28, 13);
  await page.keyboard.down('ArrowRight');
  await until(page, 'c.grounded && c.x > 28.6');
  for (const [x, from] of [[31.5, 13], [36, 13]] as const) {
    await page.keyboard.down('Space');
    await until(page, `c.x > ${x}`);
    await page.keyboard.up('Space');
    await until(page, `c.grounded && c.y <= ${from + 0.01}`);
  }
  await until(page, '[...s.setup.world.changed].filter((p) => p.gone && p.age < 0.4).length > 0', true);
  await page.screenshot({ path: `${OUT}/crumble.png`, clip });
});

test('bumper', async ({ page }) => {
  await open(page);
  await page.getByTestId('character-panel').evaluate((e) => { e.scrollTop = document.querySelector<HTMLElement>('[data-testid=character-weight]')!.offsetTop - 330; });
  await place(page, 50.5, 12);
  await until(page, 'c.vy < 0 && c.y < 11', true);
  await page.screenshot({ path: `${OUT}/bumper.png`, clip });
});

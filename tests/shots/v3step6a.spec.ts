import { test, type Page } from '@playwright/test';
import { type Scene } from './scene';
import { openRoomLevel, until } from '../support/play';

/** Pictures for mines, patrol drones and wind. Run with `npm run shots -- tests/shots/v3step6a.spec.ts`. */

const OUT = process.env.OMNIA_LOOK ?? 'public/whats-new/v3-step-6a';

const SCENE: Scene = {
  rooms: [
    {
      name: 'Gale Shaft',
      color: '#7ddf8e',
      parts: [[10, 10, 16, 5]],
      terrain: {
        blocks: [[[0, 16, 26, 4]], [[32, 16, 32, 4]], [[44, 8, 8, 8]]],
        mines: [[10.5, 15.5], [15.5, 15.5, true], [19.5, 15.5, true]],
        drones: [{ path: [[26, 9], [31, 9], [31, 13], [26, 13]], loop: true }, { path: [[54, 12.5], [62, 12.5]] }],
        wind: [[36, 2, 7, 14, 'n', 18], [52, 14, 12, 2, 'w', 12]],
        items: [['hazard', 47.5, 7.4]],
        figures: [[5, 16]],
      },
    },
  ],
};

const place = (page: Page, x: number, y: number) => page.evaluate(([x, y]) => (window as any).__omnia.view.play.session.place({ x, y }), [x, y] as const);
const open = async (page: Page) => {
  await page.setViewportSize({ width: 1120, height: 667 });
  await openRoomLevel(page, SCENE, 'Gale Shaft');
};
const clip = { x: 0, y: 37, width: 1120, height: 630 };

test('draw', async ({ page }) => {
  await open(page);
  await page.keyboard.press('o');
  await page.keyboard.press('2');
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${OUT}/draw.png`, clip: { x: 0, y: 0, width: 1120, height: 630 } });
});

test('mines', async ({ page }) => {
  await open(page);
  await page.keyboard.press('Enter');
  await place(page, 15.5, 16);
  await until(page, 'c.grounded && s.setup.world.hazards.mines.some((m) => m.touched)');
  await page.keyboard.down('ArrowRight');
  await until(page, 'c.x > 17.6', true);
  await page.screenshot({ path: `${OUT}/mines.png`, clip });
});

test('wind', async ({ page }) => {
  await open(page);
  await page.keyboard.press('Enter');
  await place(page, 39.5, 15);
  await until(page, 'c.y < 9 && !c.grounded', true);
  await page.screenshot({ path: `${OUT}/wind.png`, clip });
});

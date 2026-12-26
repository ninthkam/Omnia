import { test, type Page } from '@playwright/test';
import { type Scene } from './scene';
import { openRoomLevel, until } from '../support/play';

/** Pictures for crushers, chase drones and rocket turrets. Run with `npm run shots -- tests/shots/v3step6b.spec.ts`. */

const OUT = process.env.OMNIA_LOOK ?? 'public/whats-new/v3-step-6b';

const SCENE: Scene = {
  rooms: [
    {
      name: 'Sentry Hall',
      color: '#b18cff',
      parts: [[10, 10, 16, 5]],
      terrain: {
        blocks: [[[0, 16, 64, 4]], [[0, 0, 22, 4]], [[30, 10, 3, 6]], [[50, 11, 4, 5]]],
        shapes: [[[36, 16], [46, 16], [44, 13.4, 1], [40, 12.6, 1]]],
        crushers: [[12, 5, 's'], [20, 5, 's']],
        chasers: [[26.5, 7.5]],
        turrets: [[52, 10.5]],
        figures: [[4, 16]],
      },
    },
  ],
};

const place = (page: Page, x: number, y: number) => page.evaluate(([x, y]) => (window as any).__omnia.view.play.session.place({ x, y }), [x, y] as const);
const open = async (page: Page) => {
  await page.setViewportSize({ width: 1120, height: 667 });
  await openRoomLevel(page, SCENE, 'Sentry Hall');
};
const clip = { x: 0, y: 37, width: 1120, height: 630 };

test('draw', async ({ page }) => {
  await open(page);
  await page.keyboard.press('o');
  await page.keyboard.press('4');
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${OUT}/draw.png`, clip: { x: 0, y: 0, width: 1120, height: 630 } });
});

test('crusher', async ({ page }) => {
  await open(page);
  await page.keyboard.press('Enter');
  await place(page, 9.5, 16);
  await page.keyboard.down('Shift');
  await page.keyboard.down('ArrowRight');
  await until(page, 's.deaths === 0 && c.x > 13.6 && s.setup.world.hunters.crushers[0].block.y > 10', true);
  await page.screenshot({ path: `${OUT}/crusher.png`, clip });
});

test('turret', async ({ page }) => {
  await open(page);
  await page.keyboard.press('Enter');
  await place(page, 42, 12);
  await until(page, 's.setup.world.hunters.turrets[0].rocket && s.setup.world.hunters.turrets[0].rocket.age > 0.4', true);
  await page.screenshot({ path: `${OUT}/turret.png`, clip });
});

test('chase', async ({ page }) => {
  await open(page);
  await page.keyboard.press('Enter');
  await place(page, 24, 16);
  await page.keyboard.down('ArrowLeft');
  await until(page, 's.setup.world.hunters.chasers[0].y > 10', true);
  await page.screenshot({ path: `${OUT}/chase.png`, clip });
});

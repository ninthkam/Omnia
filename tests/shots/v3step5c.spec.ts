import { test, type Page } from '@playwright/test';
import { type Scene } from './scene';
import { openRoomLevel, until } from '../support/play';

/** Pictures for levers, pressure plates, areas and what they set off. Run with `npm run shots -- tests/shots/v3step5c.spec.ts`. */

const OUT = process.env.OMNIA_LOOK ?? 'public/whats-new/v3-step-5c';

const SCENE: Scene = {
  rooms: [
    {
      name: 'Pump House',
      color: '#7ddf8e',
      parts: [[10, 10, 16, 5]],
      terrain: {
        blocks: [[[0, 16, 12, 4]], [[26, 16, 38, 4]]],
        surfaces: [['kill', 12, 18.5, 14, 1.5]],
        moving: [{ mover: [[15, 15], [23, 11]], size: [4, 0] }, { roller: [[31, 14.5], [52, 14.5]], size: 3 }],
        triggers: [['lever', 8, 15], ['plate', 56, 15.75], ['area', 35, 8, 4, 8]],
        wires: [['trigger:0', 'mover:0'], ['trigger:1', 'door:0'], ['trigger:2', 'roller:0']],
        figures: [[4, 16]],
      },
    },
    { name: 'Garden', color: '#5ad1ff', parts: [[26, 10, 8, 5]] },
  ],
  doors: [{ room: 'Pump House', side: 'e', offset: 3 }],
};

const place = (page: Page, x: number, y: number) => page.evaluate(([x, y]) => (window as any).__omnia.view.play.session.place({ x, y }), [x, y] as const);
const open = async (page: Page) => {
  await page.setViewportSize({ width: 1120, height: 667 });
  await openRoomLevel(page, SCENE, 'Pump House');
  await page.keyboard.press('Enter');
};
const clip = { x: 0, y: 37, width: 1120, height: 630 };

test('lever', async ({ page }) => {
  await open(page);
  await place(page, 7.3, 16);
  await until(page, 'c.grounded && s.ticks > 30', true);
  await page.screenshot({ path: `${OUT}/lever.png`, clip });
});

test('plate', async ({ page }) => {
  await open(page);
  await place(page, 57, 16);
  await until(page, 's.setup.world.signals.triggers[1].on && s.ticks > 40', true);
  await page.screenshot({ path: `${OUT}/plate.png`, clip });
});

test('area', async ({ page }) => {
  await open(page);
  await place(page, 33.6, 16);
  await page.keyboard.down('Shift');
  await page.keyboard.down('ArrowRight');
  await until(page, 'c.x > 43.2', true);
  await page.screenshot({ path: `${OUT}/area.png`, clip });
});

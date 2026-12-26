import { test, type Page } from '@playwright/test';
import { type Scene } from './scene';
import { openRoomLevel, until } from '../support/play';

/** Pictures for movers, rolling objects, trap doors and launch pads. Run with `npm run shots -- tests/shots/v3step5b.spec.ts`. */

const OUT = process.env.OMNIA_LOOK ?? 'public/whats-new/v3-step-5b';

const SCENE: Scene = {
  rooms: [
    {
      name: 'Lift Works',
      color: '#5ad1ff',
      parts: [[10, 10, 16, 5]],
      terrain: {
        blocks: [[[0, 16, 6, 4]], [[26, 16, 18, 4]], [[48, 16, 16, 4]]],
        surfaces: [['kill', 6, 18.5, 20, 1.5], ['kill', 44, 19, 4, 1]],
        moving: [{ mover: [[8, 14], [20, 9]], size: [4, 0] }, { mover: [[24, 12], [24, 6]], size: [2, 2] }, { roller: [[53, 14.5], [30, 14.5]], size: 3 }, { trapDoor: [44, 16, 4] }],
        figures: [[4, 16]],
      },
    },
    {
      name: 'Launch Hall',
      color: '#b48cff',
      parts: [[30, 10, 8, 5]],
      terrain: { blocks: [[[0, 16, 32, 4]], [[21, 7, 11, 9]]], moving: [{ launchPad: [7, 16], aim: [16, -9] }], figures: [[4, 16]] },
    },
  ],
};

const place = (page: Page, x: number, y: number) => page.evaluate(([x, y]) => (window as any).__omnia.view.play.session.place({ x, y }), [x, y] as const);
const open = async (page: Page, room: string) => {
  await page.setViewportSize({ width: 1120, height: 667 });
  await openRoomLevel(page, SCENE, room);
  await page.keyboard.press('Enter');
};
const clip = { x: 0, y: 37, width: 1120, height: 630 };

test('ride', async ({ page }) => {
  await open(page, 'Lift Works');
  await place(page, 8.5, 14);
  await until(page, 'c.ride && c.x > 14.5', true);
  await page.screenshot({ path: `${OUT}/ride.png`, clip });
});

test('danger', async ({ page }) => {
  await open(page, 'Lift Works');
  await place(page, 45.6, 15.99);
  await until(page, 'c.y > 17.6', true);
  await page.screenshot({ path: `${OUT}/danger.png`, clip });
});

test('launch', async ({ page }) => {
  await open(page, 'Launch Hall');
  await page.keyboard.down('ArrowRight');
  await until(page, 'c.thrown > 0 && c.x > 13.5', true);
  await page.screenshot({ path: `${OUT}/launch.png`, clip });
});

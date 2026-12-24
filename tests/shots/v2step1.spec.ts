import { test, type Page } from '@playwright/test';
import { openApp } from '../support/app';
import { canvasBox, load, place, select, shot as shotTo, type Scene } from './scene';

/** Pictures for the v2 step 1 "What's new" slides. Run with `npm run shots -- tests/shots/v2step1.spec.ts`. */

const OUT = 'public/whats-new/v2-step-1';
const shot = (page: Page, name: string, clip: Parameters<typeof shotTo>[3]) => shotTo(page, OUT, name, clip);

const SCENE: Scene = {
  requirements: [
    { name: 'Red Key', color: '#ff6b9e', kind: 'key' },
    { name: 'Dash', color: '#5ef0e0', kind: 'ability' },
  ],
  rooms: [
    { name: 'Bell Tower', color: '#7cf29c', parts: [[20, 14, 4, 9]] },
    { name: 'Great Hall', color: '#5ad1ff', parts: [[24, 16, 9, 5]] },
    { name: 'Well', color: '#7cf29c', parts: [[26, 21, 4, 6]] },
    { name: 'Vault', color: '#5ad1ff', parts: [[33, 15, 6, 6]] },
  ],
  doors: [
    { room: 'Great Hall', side: 'w', offset: 3 },
    { room: 'Great Hall', side: 'e', offset: 3, type: 'locked', requirement: 'Red Key' },
    { room: 'Great Hall', side: 's', offset: 3, type: 'breakable' },
  ],
  icons: [
    { kind: 'enemy', at: [28.5, 19.5] },
    { kind: 'save', at: [25.5, 19.5] },
  ],
};

test.describe.configure({ mode: 'serial' });

test.beforeEach(async ({ page }) => {
  await openApp(page, { minimap: false });
});

const settle = (page: Page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

async function openHall(page: Page) {
  const ids = await load(page, SCENE);
  await select(page, [ids.rooms['Great Hall']!]);
  await page.getByTestId('canvas').focus();
  await page.keyboard.press('Enter');
  await settle(page);
}

/** The largest 16:9 area of the canvas, with its top-left corner. */
async function wide(page: Page) {
  const c = await canvasBox(page);
  const width = Math.min(c.width, (c.height * 16) / 9);
  return { x: c.x, y: c.y, width, height: (width * 9) / 16 };
}

test('level', async ({ page }) => {
  await openHall(page);
  const clip = await wide(page);
  await place(page, 28.5, 18.6, clip.x + clip.width / 2, clip.y + clip.height / 2, 2.35);
  await shot(page, 'level', clip);
});

test('open', async ({ page }) => {
  const ids = await load(page, SCENE);
  await select(page, [ids.rooms['Great Hall']!]);
  await page.getByTestId('open-level').scrollIntoViewIfNeeded();
  const b = (await page.getByTestId('open-level').boundingBox())!;
  const width = 640;
  const height = 360;
  const right = page.viewportSize()!.width;
  const clip = { x: right - width, y: Math.min(b.y - height * 0.62, page.viewportSize()!.height - height), width, height };
  await place(page, 29.5, 19.5, clip.x + 175, clip.y + height / 2, 0.62);
  await shot(page, 'open', clip);
});

test('doors', async ({ page }) => {
  await openHall(page);
  const c = await canvasBox(page);
  const clip = { x: c.x + 200, y: c.y + 120, width: 640, height: 360 };
  await place(page, 30.4, 19.9, clip.x + clip.width / 2, clip.y + clip.height / 2, 2.15);
  await shot(page, 'doors', clip);
});

test('tiles', async ({ page }) => {
  await openHall(page);
  const width = 640;
  const height = 360;
  const clip = { x: page.viewportSize()!.width - width, y: 0, width, height };
  await place(page, 28.2, 18.4, clip.x + 175, clip.y + height / 2, 1.9);
  await shot(page, 'tiles', clip);
});

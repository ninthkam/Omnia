import { test, type Page } from '@playwright/test';
import { openApp } from '../support/app';
import { canvasBox, H, load, place, select, shot as shotTo, W, type Scene } from './scene';

/** Pictures for the step 5 "What's new" slides. Run with `npm run shots -- tests/shots/step5.spec.ts`. */

const OUT = 'public/whats-new/step-5';
const shot = (page: Page, name: string, clip: Parameters<typeof shotTo>[3], keepPointer = false) => shotTo(page, OUT, name, clip, keepPointer);

const REQS: Scene['requirements'] = [
  { name: 'Red Key', color: '#ff6b9e', kind: 'key' },
  { name: 'Dash', color: '#5ef0e0', kind: 'ability' },
];

/** Canvas and inspector, 16:9. */
async function rightClip(page: Page) {
  const insp = (await page.locator('.inspector').boundingBox())!;
  const width = 800;
  return { x: insp.x + insp.width - width, y: 0, width, height: 450 };
}

test.describe.configure({ mode: 'serial' });

test.beforeEach(async ({ page }) => {
  await openApp(page, { minimap: false });
});

test('placing', async ({ page }) => {
  await load(page, {
    rooms: [
      { name: 'Hall', parts: [[1, 1, 7, 5]] },
      { name: 'Crypt', parts: [[8, 2, 6, 4]] },
    ],
    doors: [{ room: 'Hall', side: 's', offset: 3 }],
  });
  await page.keyboard.press('d');
  await page.keyboard.press('2');
  const c = await canvasBox(page);
  const clip = { x: c.x + c.width / 2 - W / 2, y: c.y, width: W, height: H };
  const zoom = 1.6;
  await place(page, 0, -0.2, clip.x + 10, clip.y + 40, zoom);
  // Hover the shared wall between Hall and Crypt.
  const at = { x: clip.x + 10 + 8 * 32 * zoom, y: clip.y + 40 + (0.2 + 3.6) * 32 * zoom };
  await page.mouse.move(at.x, at.y);
  await shot(page, 'placing', clip, true);
});

test('types', async ({ page }) => {
  await load(page, {
    requirements: REQS,
    rooms: [{ name: 'Gallery', parts: [[1, 1, 14, 5]] }],
    doors: [
      { room: 'Gallery', side: 'n', offset: 1, type: 'open' },
      { room: 'Gallery', side: 'n', offset: 5, type: 'locked', requirement: 'Red Key' },
      { room: 'Gallery', side: 'n', offset: 9, type: 'breakable' },
      { room: 'Gallery', side: 's', offset: 2, type: 'oneWay', direction: 'out' },
      { room: 'Gallery', side: 's', offset: 7, type: 'secret' },
      { room: 'Gallery', side: 's', offset: 11, type: 'gate', requirement: 'Dash' },
    ],
  });
  const c = await canvasBox(page);
  const clip = { x: c.x + 40, y: c.y + 40, width: W, height: H };
  await place(page, 0.5, -0.8, clip.x, clip.y, 1.3);
  await shot(page, 'types', clip);
});

test('requirements', async ({ page }) => {
  const { doors } = await load(page, {
    requirements: REQS,
    rooms: [
      { name: 'Hall', parts: [[1, 2, 7, 5]] },
      { name: 'Vault', parts: [[8, 3, 5, 3]] },
    ],
    doors: [{ room: 'Hall', side: 'e', offset: 2, type: 'locked', requirement: 'Red Key' }],
  });
  await select(page, [doors[0]!]);
  const clip = await rightClip(page);
  await place(page, 0, 0, clip.x + 20, 60, 1.25);
  await shot(page, 'requirements', clip);
});

test('connections', async ({ page }) => {
  const { rooms } = await load(page, {
    requirements: REQS,
    regions: [{ name: 'Sunken Vale', color: '#5ad1ff' }],
    rooms: [
      { name: 'Gate', parts: [[1, 2, 4, 3]], region: 'Sunken Vale' },
      { name: 'Pool', parts: [[5, 1, 5, 4]], region: 'Sunken Vale' },
      { name: 'Crypt', parts: [[5, 5, 4, 3]], region: 'Sunken Vale' },
      { name: 'Shaft', parts: [[10, 1, 2, 7]], region: 'Sunken Vale' },
    ],
    doors: [
      { room: 'Gate', side: 'e', offset: 1 },
      { room: 'Pool', side: 's', offset: 1, type: 'locked', requirement: 'Red Key' },
      { room: 'Pool', side: 'e', offset: 1, type: 'gate', requirement: 'Dash' },
      { room: 'Pool', side: 'n', offset: 2, type: 'secret' },
      { room: 'Gate', side: 'w', offset: 1, type: 'breakable' },
    ],
  });
  await select(page, [rooms['Pool']!]);
  await page.locator('[data-testid="room-row"][data-name="Pool"] .chev').click();
  const clip = { x: 48, y: 0, width: 1392, height: 783 };
  const c = await canvasBox(page);
  await place(page, 0.3, 0.3, c.x + 20, c.y + 40, 1.25);
  await shot(page, 'connections', clip);
});

import { test, type Page } from '@playwright/test';
import { openApp } from '../support/app';
import { canvasBox, H, load, place, select, shot as shotTo, W, type Scene } from './scene';

/** Pictures for the step 6 "What's new" slides. Run with `npm run shots -- tests/shots/step6.spec.ts`. */

const OUT = 'public/whats-new/step-6';
const shot = (page: Page, name: string, clip: Parameters<typeof shotTo>[3], keepPointer = false) => shotTo(page, OUT, name, clip, keepPointer);

const REQS: Scene['requirements'] = [
  { name: 'Red Key', color: '#ff6b9e', kind: 'key' },
  { name: 'Dash', color: '#5ef0e0', kind: 'ability' },
];

test.describe.configure({ mode: 'serial' });

test.beforeEach(async ({ page }) => {
  await openApp(page, { minimap: false });
});

test('icons', async ({ page }) => {
  await load(page, {
    rooms: [
      { name: 'Gate', parts: [[1, 2, 5, 4]], color: '#7cf29c' },
      { name: 'Spore Hall', parts: [[6, 1, 7, 5]], color: '#7cf29c' },
      { name: 'Den', parts: [[13, 2, 5, 5]], color: '#7cf29c' },
    ],
    doors: [
      { room: 'Gate', side: 'e', offset: 1 },
      { room: 'Spore Hall', side: 'e', offset: 2 },
    ],
    icons: [
      { kind: 'save', at: [2.5, 4.5] },
      { kind: 'shop', at: [4.5, 4.5], label: 'Trader' },
      { kind: 'enemy', at: [7.5, 2.5] },
      { kind: 'enemy', at: [8.5, 4.5] },
      { kind: 'hazard', at: [11.5, 4.5] },
      { kind: 'boss', at: [15.5, 3], size: 1.5, color: '#ff8fab', label: 'Spore Mother' },
    ],
  });
  await page.keyboard.press('i');
  await page.getByTestId('icon-kind-enemy').click();
  const c = await canvasBox(page);
  const clip = { x: c.x + c.width / 2 - W / 2, y: c.y, width: W, height: H };
  await place(page, 0.4, -0.8, clip.x + 10, clip.y + 60, 1.1);
  // Hover where the next enemy would go.
  await page.mouse.move(clip.x + 10 + (11.5 - 0.4) * 32 * 1.1, clip.y + 60 + (0.8 + 2.5) * 32 * 1.1);
  await shot(page, 'icons', clip, true);
});

test('text', async ({ page }) => {
  const { notes } = await load(page, {
    rooms: [
      { name: 'Pool', parts: [[1, 2, 7, 5]] },
      { name: 'Crypt', parts: [[8, 3, 7, 5]] },
    ],
    doors: [{ room: 'Pool', side: 'e', offset: 2 }],
    notes: [
      { at: [1, 0.2], text: 'The Drowned Steps', size: 0.75 },
      { kind: 'sticky', at: [8.4, 3.3], text: 'Boss arena? Needs a long run-up.', w: 4.6, h: 1.9 },
    ],
    icons: [{ kind: 'enemy', at: [2.5, 5.5] }],
  });
  await select(page, [notes[1]!]);
  const c = await canvasBox(page);
  const clip = { x: c.x + c.width / 2 - W / 2, y: c.y, width: W, height: H };
  await place(page, 0, -0.6, clip.x + 50, clip.y + 30, 1.15);
  await shot(page, 'text', clip);
});

test('tethers', async ({ page }) => {
  const { icons } = await load(page, {
    requirements: REQS,
    rooms: [
      { name: 'Hall', parts: [[1, 4, 5, 4]] },
      { name: 'Vault', parts: [[6, 5, 3, 3]] },
      { name: 'Cistern', parts: [[8, 0, 4, 4]] },
      { name: 'Ledge', parts: [[1, 0, 5, 3]] },
    ],
    doors: [
      { room: 'Hall', side: 'e', offset: 1, type: 'locked', requirement: 'Red Key' },
      { room: 'Hall', side: 'n', offset: 1, type: 'gate', requirement: 'Dash' },
    ],
    icons: [
      { kind: 'key', at: [10, 0.75], label: 'Red Key', gives: 'Red Key' },
      { kind: 'upgrade', at: [5, 0.9], label: 'Dash', gives: 'Dash' },
      { kind: 'enemy', at: [3.5, 6.5] },
    ],
  });
  await select(page, [icons[0]!]);
  const insp = (await page.locator('.inspector').boundingBox())!;
  const clip = { x: insp.x + insp.width - 800, y: 0, width: 800, height: 450 };
  await place(page, 0, -0.5, clip.x + 20, 40, 1.15);
  await shot(page, 'tethers', clip);
});

test('outliner', async ({ page }) => {
  const { rooms } = await load(page, {
    requirements: [...REQS!, { name: 'Lantern', color: '#ffd166', kind: 'ability' }],
    regions: [{ name: 'Sunken Vale', color: '#5ad1ff' }],
    rooms: [
      { name: 'Hall', parts: [[1, 2, 6, 4]], region: 'Sunken Vale' },
      { name: 'Crypt', parts: [[7, 3, 5, 3]], region: 'Sunken Vale' },
    ],
    doors: [
      { room: 'Hall', side: 'e', offset: 1, type: 'locked', requirement: 'Red Key' },
      { room: 'Crypt', side: 's', offset: 1, type: 'gate', requirement: 'Lantern' },
    ],
    icons: [
      { kind: 'boss', at: [3.5, 3.5], label: 'Hollow Warden' },
      { kind: 'key', at: [10.5, 3.7], gives: 'Red Key' },
      { kind: 'save', at: [15.5, 3.5] },
    ],
    notes: [{ at: [1, 0.5], text: 'Sunken Vale entrance' }],
  });
  await select(page, [rooms['Hall']!]);
  await page.locator('[data-testid="room-row"][data-name="Hall"] .chev').click();
  const c = await canvasBox(page);
  await place(page, 0.3, 0, c.x + 20, c.y + 40, 1.25);
  await shot(page, 'outliner', { x: 48, y: 0, width: 1392, height: 783 });
});

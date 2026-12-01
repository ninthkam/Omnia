import { test, type Page } from '@playwright/test';
import { openApp } from '../support/app';
import { canvasBox, H, load, place, select, shot as shotTo, W, type Scene } from './scene';

/** Pictures for the step 4 "What's new" slides. Run with `npm run shots`. */

const OUT = 'public/whats-new/step-4';
const shot = (page: Page, name: string, clip: Parameters<typeof shotTo>[3], keepPointer = false) => shotTo(page, OUT, name, clip, keepPointer);

/** Panel plus part of the map, 16:9. */
const PANEL_CLIP = { x: 48, y: 0, width: 880, height: 495 };

const WORLD: Scene = {
  regions: [
    { name: 'Sunken Vale', color: '#5ad1ff' },
    { name: 'Ember Forge', color: '#ffa45c' },
    { name: 'Glass Spire', color: '#c39bff' },
    { name: 'Upper Spire', color: null, parent: 'Glass Spire' },
  ],
  rooms: [
    { name: 'Gate', parts: [[1, 2, 4, 3]], region: 'Sunken Vale' },
    { name: 'Pool', parts: [[5, 1, 5, 4]], region: 'Sunken Vale', tags: ['save'] },
    { name: 'Drift', parts: [[2, 5, 3, 4], [5, 7, 4, 2]], region: 'Sunken Vale' },
    { name: 'Bellows', parts: [[13, 1, 6, 3]], region: 'Ember Forge' },
    { name: 'Anvil', parts: [[19, 1, 4, 5]], region: 'Ember Forge', tags: ['boss'] },
    { name: 'Slag Pit', parts: [[14, 4, 5, 4]], region: 'Ember Forge' },
    { name: 'Foyer', parts: [[6, 12, 5, 3]], region: 'Glass Spire' },
    { name: 'Stair', parts: [[11, 10, 2, 7]], region: 'Glass Spire' },
    { name: 'Prism', parts: [[13, 10, 6, 3]], region: 'Upper Spire', tags: ['boss', 'save'] },
    { name: 'Peak', parts: [[19, 9, 4, 4], [15, 13, 4, 3]], region: 'Upper Spire' },
  ],
};

/** Fits the scene (24 × 18 cells) into the map part of PANEL_CLIP. */
async function placeBesidePanel(page: Page): Promise<void> {
  const c = await canvasBox(page);
  await place(page, -0.5, -0.5, c.x + 30, c.y + 40, (PANEL_CLIP.x + PANEL_CLIP.width - c.x - 60) / (24 * 32));
}

test.describe.configure({ mode: 'serial' });

test.beforeEach(async ({ page }) => {
  await openApp(page, { minimap: false });
});

test('layers', async ({ page }) => {
  await load(page, {
    ...WORLD,
    layers: [{ name: 'Old layout', opacity: 0.35 }],
    rooms: [
      ...WORLD.rooms,
      { name: 'Old hall', parts: [[0, 10, 4, 3]], layer: 'Old layout', color: '#e8f27c' },
      { name: 'Old shaft', parts: [[1, 13, 2, 4]], layer: 'Old layout', color: '#e8f27c' },
    ],
  });
  await page.locator('[data-testid="layer-row"][data-layer="Old layout"]').click();
  await page.locator('[data-testid="layer-row"][data-layer="Icons"]').getByTestId('layer-visible').click();
  await page.locator('[data-testid="layer-row"][data-layer="Reference"]').getByTestId('layer-lock').click();
  await placeBesidePanel(page);
  await shot(page, 'layers', PANEL_CLIP);
});

test('outliner', async ({ page }) => {
  const { rooms } = await load(page, WORLD);
  await select(page, [rooms['Pool']!]);
  await placeBesidePanel(page);
  await shot(page, 'outliner', PANEL_CLIP);
});

test('search', async ({ page }) => {
  await load(page, WORLD);
  await page.getByTestId('outliner-search').fill('#boss');
  await page.getByTestId('outliner-select-matches').click();
  await placeBesidePanel(page);
  await shot(page, 'search', PANEL_CLIP);
});

test('overlaps', async ({ page }) => {
  await load(page, {
    regions: [{ name: 'Sunken Vale', color: '#5ad1ff' }],
    rooms: [
      { name: 'Gate', parts: [[2, 3, 6, 4]], region: 'Sunken Vale' },
      { name: 'Pool', parts: [[6, 5, 6, 4]], region: 'Sunken Vale' },
      { name: 'Drift', parts: [[14, 2, 4, 6]], region: 'Sunken Vale' },
      { name: 'Ledge', parts: [[16, 6, 5, 3]], region: 'Sunken Vale' },
    ],
  });
  await page.getByTestId('overlap-row').first().click();
  await placeBesidePanel(page);
  await shot(page, 'overlaps', PANEL_CLIP);
});

test('selection box', async ({ page }) => {
  await load(page, WORLD);
  const c = await canvasBox(page);
  const clip = { x: c.x + 40, y: c.y + 40, width: W, height: H };
  await place(page, 0, 0, clip.x, clip.y, 0.85);
  // Drag from empty space across part of the map, and capture mid-drag.
  await page.mouse.move(clip.x + 8 * 32 * 0.85 + 10, clip.y + 6);
  await page.mouse.down();
  await page.mouse.move(clip.x + 20 * 32 * 0.85, clip.y + 11 * 32 * 0.85, { steps: 8 });
  await shot(page, 'marquee', clip, true);
  await page.mouse.up();
});

test('guides', async ({ page }) => {
  await load(page, {
    rooms: [
      { name: 'Hall', parts: [[1, 2, 6, 4]] },
      { name: 'Tower', parts: [[12, 1, 3, 8]] },
      { name: 'Cellar', parts: [[3, 9, 7, 2]] },
      { name: 'Shrine', parts: [[7, 3, 3, 2]] },
    ],
  });
  await page.keyboard.press('Shift+g'); // guide mode: snap to rooms
  const c = await canvasBox(page);
  const clip = { x: c.x + 40, y: c.y + 40, width: W, height: H };
  const zoom = 1.25;
  await place(page, 0, 0, clip.x, clip.y, zoom);
  const at = (cx: number, cy: number) => ({ x: clip.x + cx * 32 * zoom, y: clip.y + cy * 32 * zoom });
  // Grab Shrine and drag it so its top lines up with Hall's and it sits between Hall and Tower.
  const grab = at(8, 4);
  await page.mouse.move(grab.x, grab.y);
  await page.mouse.down();
  const to = at(8.4 + 0.5, 3.1);
  await page.mouse.move(to.x, to.y, { steps: 10 });
  await shot(page, 'guides', clip, true);
  await page.mouse.up();
});

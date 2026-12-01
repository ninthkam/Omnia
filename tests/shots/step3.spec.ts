import { test } from '@playwright/test';
import { openApp } from '../support/app';
import { canvasBox, H, load, place, select, shot as shotTo, W } from './scene';

/** Pictures for the step 3 "What's new" slides. Run with `npm run shots`. */

const OUT = 'public/whats-new/step-3';
const shot = (page: Parameters<typeof shotTo>[0], name: string, clip: Parameters<typeof shotTo>[3]) => shotTo(page, OUT, name, clip);

test.describe.configure({ mode: 'serial' });

test.beforeEach(async ({ page }) => {
  await openApp(page, { minimap: false });
});

test('parts', async ({ page }) => {
  const { rooms } = await load(page, {
    rooms: [
      { name: 'Crystal Hall', parts: [[2, 1, 9, 3], [2, 4, 3, 4], [8, 4, 3, 2]] },
      { name: 'Antechamber', parts: [[12, 2, 3, 3]] },
    ],
  });
  await select(page, [rooms['Crystal Hall']!]);
  const c = await canvasBox(page);
  const clip = { x: c.x + 40, y: c.y + 40, width: W, height: H };
  await place(page, 0, 0, clip.x, clip.y, 1.25);
  await shot(page, 'parts', clip);
});

test('merge', async ({ page }) => {
  const { rooms } = await load(page, {
    rooms: [
      { name: 'Shaft', parts: [[3, 0, 3, 8]] },
      { name: 'Ledge', parts: [[6, 4, 6, 3]] },
      { name: 'Cellar', parts: [[12, 5, 3, 3]] },
    ],
  });
  await select(page, [rooms['Shaft']!, rooms['Ledge']!]);
  const c = await canvasBox(page);
  const clip = { x: c.x + 40, y: c.y + 40, width: W, height: H };
  await place(page, 0, -0.5, clip.x, clip.y, 1.25);
  await shot(page, 'merge', clip);
});

test('edit parts', async ({ page }) => {
  const { rooms } = await load(page, {
    rooms: [
      { name: 'Crystal Hall', parts: [[2, 1, 9, 3], [2, 4, 3, 4], [8, 4, 3, 2]] },
      { name: 'Antechamber', parts: [[12, 2, 3, 3]] },
      { name: 'Well', parts: [[6, 6, 2, 2]] },
    ],
  });
  const partId = await page.evaluate((id) => (window as any).__omnia.editor.doc.sheets[0].rooms.find((r: any) => r.id === id).parts[2].id, rooms['Crystal Hall']!);
  await page.evaluate(([room, part]) => (window as any).__omnia.editor.enterParts(room, [part]), [rooms['Crystal Hall']!, partId]);
  const c = await canvasBox(page);
  const clip = { x: c.x + 40, y: c.y + 40, width: W, height: H };
  await place(page, 0, 0, clip.x, clip.y, 1.25);
  await shot(page, 'edit-parts', clip);
});

test('regions', async ({ page }) => {
  await load(page, {
    regions: [
      { name: 'Sunken Vale', color: '#5ad1ff' },
      { name: 'Ember Forge', color: '#ffa45c' },
      { name: 'Glass Spire', color: '#c39bff' },
      { name: 'Lower Spire', color: null, parent: 'Glass Spire' },
      { name: 'Upper Spire', color: null, parent: 'Glass Spire' },
    ],
    rooms: [
      { name: 'Gate', parts: [[1, 2, 4, 3]], region: 'Sunken Vale' },
      { name: 'Pool', parts: [[5, 1, 5, 4]], region: 'Sunken Vale' },
      { name: 'Drift', parts: [[2, 5, 3, 4], [5, 7, 4, 2]], region: 'Sunken Vale' },
      { name: 'Bellows', parts: [[13, 1, 6, 3]], region: 'Ember Forge' },
      { name: 'Anvil', parts: [[19, 1, 4, 5]], region: 'Ember Forge' },
      { name: 'Slag Pit', parts: [[14, 4, 5, 4]], region: 'Ember Forge' },
      { name: 'Foyer', parts: [[6, 12, 5, 3]], region: 'Lower Spire' },
      { name: 'Stair', parts: [[11, 10, 2, 7]], region: 'Lower Spire' },
      { name: 'Prism', parts: [[13, 10, 6, 3]], region: 'Upper Spire' },
      { name: 'Peak', parts: [[19, 9, 4, 4], [15, 13, 4, 3]], region: 'Upper Spire' },
    ],
  });
  await page.getByTestId('region-row').filter({ hasText: 'Glass Spire' }).click();
  const c = await canvasBox(page);
  const clip = { x: 48, y: 0, width: 880, height: 495 };
  // Fit the scene into the canvas part of the picture.
  await place(page, -0.5, -0.5, c.x + 30, c.y + 40, (clip.x + clip.width - c.x - 60) / (24 * 32));
  await shot(page, 'regions', clip);
});

test('details', async ({ page }) => {
  const { rooms } = await load(page, {
    regions: [{ name: 'Glass Spire', color: '#c39bff' }],
    rooms: [
      {
        name: 'Prism Hall',
        parts: [[1, 1, 7, 3], [5, 4, 3, 3]],
        region: 'Glass Spire',
        tags: ['boss', 'save point'],
        notes: 'Light puzzle. Mirrors open the north exit.',
      },
      { name: 'Stair', parts: [[8, 2, 2, 6]], region: 'Glass Spire' },
    ],
  });
  await select(page, [rooms['Prism Hall']!]);
  const insp = await page.locator('.inspector').boundingBox();
  const width = 800;
  const clip = { x: insp!.x + insp!.width - width, y: 0, width, height: 450 };
  await place(page, 0, 0, clip.x + 30, 120, 1.25);
  await shot(page, 'details', clip);
});

test('groups', async ({ page }) => {
  const { rooms } = await load(page, {
    groups: ['Arena'],
    rooms: [
      { name: 'Arena', parts: [[3, 2, 7, 4]], group: 'Arena' },
      { name: 'West Gate', parts: [[1, 3, 2, 2]], group: 'Arena' },
      { name: 'Vault', parts: [[5, 6, 3, 2]], group: 'Arena' },
      { name: 'Tunnel', parts: [[11, 3, 4, 2]] },
    ],
  });
  await select(page, [rooms['Arena']!, rooms['West Gate']!, rooms['Vault']!]);
  const c = await canvasBox(page);
  const clip = { x: c.x + 40, y: c.y + 40, width: W, height: H };
  await place(page, 0, 0, clip.x, clip.y, 1.25);
  await shot(page, 'groups', clip);
});

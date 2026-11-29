import { test, type Page } from '@playwright/test';
import { openApp } from '../support/app';

/**
 * Makes the pictures for the "What's new" popup (public/whats-new/).
 * Run with `npm run shots`. Not part of the normal test run.
 *
 * Each scene is built straight into the document (in cells), then the camera
 * is placed and part of the window is captured.
 */

interface SceneRoom {
  name: string;
  parts: [number, number, number, number][];
  region?: string;
  group?: string;
  color?: string;
  tags?: string[];
  notes?: string;
}
interface Scene {
  regions?: { name: string; color: string | null; parent?: string }[];
  groups?: string[];
  rooms: SceneRoom[];
}

const OUT = 'public/whats-new/step-3';
const W = 640;
const H = 360;

/** Loads a scene; returns room ids by name and region ids by name. */
async function load(page: Page, scene: Scene): Promise<{ rooms: Record<string, string>; regions: Record<string, string> }> {
  return page.evaluate((scene) => {
    const o = (window as any).__omnia;
    const cell = 32;
    const id = () => crypto.randomUUID();
    const doc = o.editor.doc;
    const sheet = doc.sheets[0];
    const layerId = sheet.layers.find((l: any) => l.name === 'Rooms').id;
    const regionIds: Record<string, string> = {};
    for (const r of scene.regions ?? []) regionIds[r.name] = id();
    const groupIds: Record<string, string> = {};
    for (const g of scene.groups ?? []) groupIds[g] = id();
    const roomIds: Record<string, string> = {};
    const rooms = scene.rooms.map((r) => {
      roomIds[r.name] = id();
      return {
        id: roomIds[r.name],
        name: r.name,
        layerId,
        regionId: r.region ? regionIds[r.region] : null,
        groupId: r.group ? groupIds[r.group] : null,
        color: r.color ?? null,
        tags: r.tags ?? [],
        notes: r.notes ?? '',
        parts: r.parts.map(([x, y, w, h]) => ({ id: id(), type: 'rect', x: x * cell, y: y * cell, width: w * cell, height: h * cell })),
      };
    });
    const regions = (scene.regions ?? []).map((r) => ({
      id: regionIds[r.name],
      name: r.name,
      parentId: r.parent ? regionIds[r.parent] : null,
      color: r.color,
    }));
    const groups = (scene.groups ?? []).map((g) => ({ id: groupIds[g], name: g }));
    // Scenes sit away from the origin so the screen frame stays out of the picture.
    o.editor.replaceDocument({ ...doc, sheets: [{ ...sheet, screenFrame: { ...sheet.screenFrame, x: -4000, y: -4000 }, rooms, regions, groups }] });
    return { rooms: roomIds, regions: regionIds };
  }, scene);
}

/** Puts map cell (cx, cy) at page point (px, py) with the given zoom. */
async function place(page: Page, cx: number, cy: number, px: number, py: number, zoom: number): Promise<void> {
  await page.evaluate(
    ([cx, cy, px, py, zoom]) => {
      const v = (window as any).__omnia.view;
      const r = v.canvas.getBoundingClientRect();
      v.setCamera({ x: cx * 32 - (px - r.left) / zoom, y: cy * 32 - (py - r.top) / zoom, zoom });
    },
    [cx, cy, px, py, zoom],
  );
}

async function canvasBox(page: Page) {
  return page.getByTestId('canvas').boundingBox().then((b) => b!);
}

async function shot(page: Page, name: string, clip: { x: number; y: number; width: number; height: number }): Promise<void> {
  await page.mouse.move(1, 1);
  // Let a couple of frames draw.
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await page.screenshot({ path: `${OUT}/${name}.png`, clip });
}

const select = (page: Page, ids: string[]) => page.evaluate((ids) => (window as any).__omnia.editor.setSelection(ids), ids);

test.describe.configure({ mode: 'serial' });

test.beforeEach(async ({ page }) => {
  await openApp(page);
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

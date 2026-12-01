import { test, type Page } from '@playwright/test';
import { openApp } from '../support/app';
import { canvasBox, H, load, place, shot as shotTo, W, type Scene } from './scene';

/**
 * Pictures for the Tour of Omnia slides that have none in What's new (the
 * map, grid, screen frame, drawing and moving rooms). Run with
 * `npm run shots -- tests/shots/tour.spec.ts`.
 */

const OUT = 'public/tour';
const shot = (page: Page, name: string, clip: Parameters<typeof shotTo>[3], keepPointer = false) => shotTo(page, OUT, name, clip, keepPointer);

test.describe.configure({ mode: 'serial' });

test.beforeEach(async ({ page }) => {
  await openApp(page, { minimap: false });
});

const settings = async (page: Page, fn: string, ...args: unknown[]) =>
  page.evaluate(
    async ([fn, args]) => {
      const o = (window as any).__omnia;
      const path = '/src/commands/settings.ts';
      const mod = await import(/* @vite-ignore */ path);
      o.editor.dispatch(mod[fn as string](o.editor.doc, ...(args as unknown[]).map((a) => (a === '$sheet' ? o.editor.activeSheetId : a))));
    },
    [fn, args] as const,
  );

const GREEN = '#7cf29c';
const BLUE = '#5ad1ff';
const ORANGE = '#ffa45c';

/** A wider world: rows of rooms in three colours. */
function world(): Scene {
  const colors = [GREEN, BLUE, ORANGE];
  const rooms: Scene['rooms'] = [];
  for (let gy = 0; gy < 4; gy++) {
    for (let gx = 0; gx < 7; gx++) {
      const w = 4 + ((gx * 7 + gy * 3) % 4);
      const h = 2 + ((gx * 5 + gy) % 3);
      rooms.push({ name: `Room ${gy * 7 + gx + 1}`, parts: [[gx * 9, gy * 7, w, h], [gx * 9 + 1, gy * 7 + h, 3, 2]], color: colors[(gx + gy * 2) % 3]! });
    }
  }
  return { rooms };
}

test('map', async ({ page }) => {
  await load(page, world());
  await page.evaluate(() => (window as any).__omnia.prefs.set({ minimap: true }));
  const c = await canvasBox(page);
  const clip = { x: c.x + c.width - W, y: c.y + c.height - H, width: W, height: H };
  await place(page, 24, 12, clip.x + W / 2 - 60, clip.y + H / 2, 0.62);
  await shot(page, 'map', clip);
});

test('grid', async ({ page }) => {
  await load(page, world());
  await settings(page, 'setGrid', { style: 'dots' });
  const c = await canvasBox(page);
  const grid = (await page.getByRole('heading', { name: 'Grid', exact: true }).boundingBox())!;
  const insp = (await page.locator('.inspector').boundingBox())!;
  const clip = { x: insp.x + insp.width - W, y: grid.y - 14, width: W, height: H };
  await place(page, 3, 2, c.x + c.width - 330, clip.y + 40, 1.2);
  await shot(page, 'grid', clip);
  await settings(page, 'setGrid', { style: 'lines' });
});

test('frame', async ({ page }) => {
  await load(page, {
    rooms: [
      { name: 'Gate Hall', parts: [[2, 3, 10, 5]], color: GREEN },
      { name: 'Root Tunnel', parts: [[12, 5, 9, 3]], color: GREEN },
      { name: 'Cistern', parts: [[21, 2, 6, 9]], color: BLUE },
    ],
  });
  await settings(page, 'setScale', { gamePixelsPerCell: 16 });
  await settings(page, 'setScreenFrame', '$sheet', { x: 4 * 32, y: 1 * 32, visible: true });
  const c = await canvasBox(page);
  const clip = { x: c.x + c.width / 2 - W / 2, y: c.y + 30, width: W, height: H };
  await place(page, 13, 5.8, clip.x + W / 2, clip.y + H / 2, 0.92);
  await shot(page, 'frame', clip);
});

test('draw', async ({ page }) => {
  await load(page, {
    rooms: [
      { name: 'Gate Hall', parts: [[1, 2, 6, 4]], color: GREEN },
      { name: 'Root Tunnel', parts: [[7, 3, 5, 2]], color: GREEN },
    ],
  });
  const c = await canvasBox(page);
  const clip = { x: c.x + c.width / 2 - W / 2, y: c.y + 30, width: W, height: H };
  const zoom = 1.25;
  await place(page, 0, 0, clip.x, clip.y, zoom);
  const at = (cx: number, cy: number) => ({ x: clip.x + cx * 32 * zoom, y: clip.y + cy * 32 * zoom });
  await page.keyboard.press('r');
  const a = at(12.2, 1.2);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  const b = at(15.8, 6.8);
  await page.mouse.move(b.x, b.y, { steps: 10 });
  await shot(page, 'draw', clip, true);
  await page.mouse.up();
});

test('move', async ({ page }) => {
  const { rooms } = await load(page, {
    rooms: [
      { name: 'Gate Hall', parts: [[1, 2, 6, 4]], color: GREEN },
      { name: 'Spire', parts: [[11, 1, 3, 7]], color: BLUE },
      { name: 'Cellar', parts: [[2, 9, 7, 2]], color: ORANGE },
    ],
  });
  await page.evaluate((id) => (window as any).__omnia.editor.setSelection([id]), rooms['Cellar']!);
  const c = await canvasBox(page);
  const clip = { x: c.x + c.width / 2 - W / 2, y: c.y + 30, width: W, height: H };
  const zoom = 1.25;
  await place(page, -0.5, 0.8, clip.x, clip.y, zoom);
  const at = (cx: number, cy: number) => ({ x: clip.x + (cx + 0.5) * 32 * zoom, y: clip.y + (cy - 0.8) * 32 * zoom });
  // Drag Cellar up and right, so it lines up with Gate Hall's bottom and Spire's left.
  const grab = at(5, 10);
  await page.mouse.move(grab.x, grab.y);
  await page.mouse.down();
  const to = at(7, 8);
  await page.mouse.move(to.x, to.y, { steps: 10 });
  await shot(page, 'move', clip, true);
  await page.mouse.up();
});

test('start', async ({ page }) => {
  await page.evaluate(async () => {
    const o = (window as any).__omnia;
    const path = '/src/samples/sampleWorld.ts';
    const { createSampleWorld } = await import(/* @vite-ignore */ path);
    o.editor.replaceDocument(createSampleWorld());
  });
  await page.getByTestId('file-menu').click();
  await page.getByTestId('file-main-menu').click();
  await page.getByTestId('start-continue').focus();
  await page.waitForTimeout(900);
  const vp = page.viewportSize()!;
  const width = 800;
  const height = 450;
  await shot(page, 'start', { x: vp.width / 2 - width / 2, y: 0, width, height });
});

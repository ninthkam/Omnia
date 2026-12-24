import { expect, test, type Page } from '@playwright/test';
import { drawRoom, hook, mapToPage, openApp, wheel } from '../support/app';
import { load, type Scene } from '../shots/scene';

const C = 32;

/** A hall with four kinds of opening, a neighbour on each side, and an enemy in it. */
const SCENE: Scene = {
  requirements: [{ name: 'Red Key', color: '#ff6b9e', kind: 'key' }],
  rooms: [
    { name: 'Hall', parts: [[10, 10, 8, 4]] },
    { name: 'Cave', parts: [[18, 10, 5, 4]] },
    { name: 'Loft', parts: [[10, 6, 8, 4]] },
  ],
  doors: [
    { room: 'Hall', side: 'e', offset: 1 },
    { room: 'Hall', side: 'n', offset: 2, type: 'locked', requirement: 'Red Key' },
    { room: 'Hall', side: 'w', offset: 1 },
  ],
  icons: [{ kind: 'enemy', at: [16, 12] }],
};

const levelRoom = (page: Page) => hook(page, (o) => (o.editor as any).levelRoomId) as Promise<string | null>;
const camera = (page: Page) => hook(page, (o) => ({ ...o.view.camera }));
const docText = (page: Page) => hook(page, (o) => JSON.stringify(o.editor.doc)) as Promise<string>;
const frames = (page: Page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

async function openHall(page: Page) {
  const errors = await openApp(page);
  const ids = await load(page, SCENE);
  await hook(page, (o) => (o.view as any).fitToContent());
  await page.evaluate((id) => (window as any).__omnia.editor.setSelection([id]), ids.rooms.Hall!);
  await page.getByTestId('canvas').focus();
  return { errors, ids };
}

/** Colour at a map point on the canvas, as [r, g, b]. */
async function pixel(page: Page, cx: number, cy: number): Promise<number[]> {
  await page.mouse.move(1, 1);
  await frames(page);
  return page.evaluate(
    ([x, y]) => {
      const v = (window as any).__omnia.view;
      const k = v.canvas.width / v.canvas.getBoundingClientRect().width;
      const px = Math.round((x! - v.camera.x) * v.camera.zoom * k);
      const py = Math.round((y! - v.camera.y) * v.camera.zoom * k);
      return [...v.canvas.getContext('2d').getImageData(px, py, 1, 1).data].slice(0, 3);
    },
    [cx * C, cy * C],
  );
}
const brightness = (p: number[]) => p.reduce((a, b) => a + b, 0);

test('Enter opens the selected room as a level and Esc returns to the same view of the map', async ({ page }) => {
  const { errors, ids } = await openHall(page);
  const before = await camera(page);
  const doc = await docText(page);
  await page.keyboard.press('Enter');
  expect(await levelRoom(page)).toBe(ids.rooms.Hall);
  await expect(page.getByTestId('level-name')).toHaveText('Hall');
  await expect(page.getByTestId('level-size')).toHaveText('32 × 16 tiles');
  await expect(page.getByTestId('context')).toContainText('Level of Hall');
  for (const id of ['sheet-tabs', 'minimap', 'outliner-search', 'tool-room', 'toggle-left']) await expect(page.getByTestId(id), id).toHaveCount(0);

  // The room is fitted to the (now larger) canvas.
  await frames(page);
  const box = (await page.getByTestId('canvas').boundingBox())!;
  const a = await mapToPage(page, 10 * C, 10 * C);
  const b = await mapToPage(page, 18 * C, 14 * C);
  expect((a.x + b.x) / 2).toBeCloseTo(box.x + box.width / 2, 0);
  expect((a.y + b.y) / 2).toBeCloseTo(box.y + box.height / 2, 0);
  expect(b.x - a.x).toBeGreaterThan(box.width * 0.5);

  await wheel(page, { deltaX: 40, deltaY: 25 });
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('level-bar')).toHaveCount(0);
  await expect(page.getByTestId('sheet-tabs')).toBeVisible();
  expect(await camera(page)).toEqual(before);
  expect(await hook(page, (o) => [...o.editor.selection])).toEqual([ids.rooms.Hall]);
  expect(await docText(page)).toBe(doc);
  expect(errors).toEqual([]);
});

test('the Open level and Back buttons do the same; double-click still edits parts', async ({ page }) => {
  await openHall(page);
  await page.getByTestId('open-level').click();
  await expect(page.getByTestId('level-bar')).toBeVisible();
  await page.getByTestId('level-back').click();
  await expect(page.getByTestId('level-bar')).toHaveCount(0);
  const p = await mapToPage(page, 12 * C, 12.5 * C);
  await page.mouse.dblclick(p.x, p.y);
  await expect(page.getByTestId('context')).toContainText('Editing parts of Hall');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('level-name')).toHaveText('Hall');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('context')).toContainText('Editing parts of Hall');
});

test('Enter on a focused button presses it instead of opening a level', async ({ page }) => {
  await openHall(page);
  await page.getByTestId('minimap-toggle').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('minimap')).toHaveCount(0);
  expect(await levelRoom(page)).toBeNull();
});

test('doors are gaps in the wall, and the inspector lists where they lead', async ({ page }) => {
  await openHall(page);
  await page.keyboard.press('Enter');
  await frames(page);
  // The right wall, solid at the bottom and open at the door; the left exit is open too.
  expect(brightness(await pixel(page, 18, 13.5))).toBeGreaterThan(350);
  expect(brightness(await pixel(page, 18, 11.5))).toBeLessThan(150);
  expect(brightness(await pixel(page, 10, 11.5))).toBeLessThan(150);
  // The locked door fills its gap in the key's colour.
  const [r, g] = await pixel(page, 12.15, 10);
  expect(r! - g!).toBeGreaterThan(80);
  const rows = page.getByTestId('level-openings').locator('li');
  await expect(rows).toHaveText(['to CaveOpen', 'to LoftLocked · Red Key', 'ExitOpen']);
});

test('map shortcuts, clipboard and drawing do nothing inside a level', async ({ page }) => {
  const { errors } = await openHall(page);
  await page.keyboard.press('Enter');
  await frames(page);
  const doc = await docText(page);
  const cam = await camera(page);
  for (const k of ['Delete', 'ArrowLeft', 'Shift+ArrowDown', 'ControlOrMeta+d', 'ControlOrMeta+x', 'ControlOrMeta+c', 'ControlOrMeta+v', 'ControlOrMeta+a', 'ControlOrMeta+g', 'ControlOrMeta+Shift+p', 'ControlOrMeta+Shift+e', 'r', 'd', 'm']) await page.keyboard.press(k);
  await page.mouse.move(400, 300);
  await page.mouse.down();
  await page.mouse.move(520, 380, { steps: 4 });
  await page.mouse.up();
  expect(await docText(page)).toBe(doc);
  expect(await camera(page)).toEqual(cam);
  expect(await levelRoom(page)).not.toBeNull();
  await expect(page.getByTestId('export')).toHaveCount(0);
  await page.getByTestId('file-menu').click();
  await expect(page.getByTestId('file-export')).toBeDisabled();
  expect(errors).toEqual([]);
});

test('tiles per cell re-grids levels, can be undone inside one, and is in Map settings', async ({ page }) => {
  await openHall(page);
  await page.keyboard.press('Enter');
  await frames(page);
  await page.getByTestId('level-tiles').fill('2');
  await page.getByTestId('level-tiles').press('Enter');
  await expect(page.getByTestId('level-size')).toHaveText('16 × 8 tiles');
  await page.getByTestId('canvas').focus();
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.getByTestId('level-size')).toHaveText('32 × 16 tiles');
  // The pointer is counted in tiles from the room's corner, snapped to whole tiles.
  await frames(page);
  const p = await mapToPage(page, 10 * C + 3 * 8 + 1, 10 * C + 2 * 8 - 1);
  await page.mouse.move(p.x, p.y);
  await expect(page.getByTestId('pointer')).toHaveText('3, 2 tiles');
  await expect(page.getByTestId('snap')).toHaveText('Snap: tile');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('scale-tiles')).toHaveValue('4');
});

test('undoing a map edit from inside a level returns to the map to show it', async ({ page }) => {
  await openHall(page);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('level-bar')).toBeVisible();
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.getByTestId('level-bar')).toHaveCount(0);
  await expect(page.getByTestId('notice')).toContainText('Back on the map');
});

test('a reload opens on the map, with the world as it was', async ({ page }) => {
  await openApp(page);
  await drawRoom(page, 2, 2, 8, 6);
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('level-bar')).toBeVisible();
  await page.evaluate(() => (window as any).__omnia.autosaver.flush());
  await page.reload();
  await page.waitForFunction(() => (window as any).__omnia?.view);
  expect(await levelRoom(page)).toBeNull();
  expect(await hook(page, (o) => o.editor.doc.sheets[0].rooms.length)).toBe(1);
});

test('Enter on the start menu continues the world and goes no further, even with a room selected', async ({ page }) => {
  await openHall(page);
  await page.getByTestId('file-menu').click();
  await page.getByTestId('file-main-menu').click();
  await expect(page.getByTestId('start-menu').locator('button').first()).toBeFocused();
  await page.keyboard.down('Enter');
  await expect(page.getByTestId('start-menu')).toHaveCount(0);
  await page.keyboard.down('Enter'); // still held: the key repeats
  await page.keyboard.up('Enter');
  await frames(page);
  expect(await hook(page, (o) => o.editor.selection.size)).toBe(1);
  expect(await levelRoom(page)).toBeNull();
  expect(await hook(page, (o) => (o.editor as any).notice)).toBeNull();
});

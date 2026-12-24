import { expect, test, type Page } from '@playwright/test';
import { drag, mapToPage, openApp } from '../support/app';
import { givePhoto } from '../support/pictures';
import { load, type Scene } from '../shots/scene';

const C = 32;
const T = 8;
type Terrain = NonNullable<Scene['rooms'][number]['terrain']>;
const settle = (page: Page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
const editor = <R>(page: Page, fn: (e: any) => R): Promise<R> => page.evaluate(`(${fn})(window.__omnia.editor)`) as Promise<R>;

/** A hall of 48 × 24 tiles at (10, 10), opened as a level. */
async function openHall(page: Page, terrain: Terrain = {}) {
  const errors = await openApp(page, { minimap: false });
  const ids = await load(page, { rooms: [{ name: 'Hall', parts: [[10, 10, 12, 6]], color: '#5ad1ff', terrain }] });
  await page.evaluate((id) => (window as any).__omnia.editor.setSelection([id]), ids.rooms.Hall!);
  await enter(page);
  return errors;
}
async function enter(page: Page) {
  await page.getByTestId('canvas').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('level-bar')).toBeVisible();
  await settle(page);
}
const at = (page: Page, col: number, row: number) => mapToPage(page, 10 * C + col * T, 10 * C + row * T);
const drawn = (page: Page): Promise<any[]> => editor(page, (e) => e.doc.sheets[0].rooms[0].level?.elements ?? []);

/** Saves everything in the level as a preset called `name`. */
async function saveAll(page: Page, name: string) {
  await page.getByTestId('canvas').focus();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('ControlOrMeta+Shift+p');
  await expect(page.getByTestId('preset-name-input')).toBeFocused();
  await page.keyboard.type(name);
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('preset-card').last()).toHaveAttribute('data-name', name);
  await settle(page);
}
async function cardAt(page: Page, n = 0) {
  const box = (await page.getByTestId('preset-card').nth(n).boundingBox())!;
  return { x: box.x + 40, y: box.y + 40 };
}

test('pieces are saved, named and dragged back in, on the tiles and as one undo step', async ({ page }) => {
  const errors = await openHall(page, { blocks: [[[4, 20, 6, 2]]], platforms: [[5, 16, 4]] });
  await saveAll(page, 'Step up');
  expect(await editor(page, (e) => [e.doc.presets.length, e.doc.levelPresets.length])).toEqual([0, 1]);
  await expect(page.getByTestId('presets-toggle')).toHaveText('Presets (1)');
  const depth = await editor(page, (e) => e.undoDepth);
  // 6 × 6 tiles, held by the middle, with the Ground tool on.
  await page.keyboard.press('b');
  await drag(page, await cardAt(page), await at(page, 23.2, 11.1), 12);
  const all = await drawn(page);
  expect(all).toHaveLength(4);
  expect(all[2].rects[0]).toMatchObject({ x: 20 * T, y: 12 * T });
  expect(all[3]).toMatchObject({ type: 'platform', x: 21 * T, y: 8 * T });
  expect(await editor(page, (e) => e.undoDepth)).toBe(depth + 1);
  expect(await editor(page, (e) => [...e.elementSelection])).toEqual([all[2].id, all[3].id]);
  expect(await page.evaluate(() => (window as any).__omnia.view.toolId)).toBe('select');
  // Past the edge of the room, it stays inside.
  await drag(page, await cardAt(page), await at(page, 47.5, 23.5), 12);
  expect((await drawn(page))[4].rects[0]).toMatchObject({ x: 42 * T, y: 22 * T });
  await page.keyboard.press('ControlOrMeta+z');
  expect(await drawn(page)).toHaveLength(4);
  expect(errors).toEqual([]);
});

test('Esc, or letting go off the level, places nothing', async ({ page }) => {
  await openHall(page, { blocks: [[[4, 20, 6, 2]]] });
  await saveAll(page, 'Slab');
  const card = await cardAt(page);
  const drop = await at(page, 20, 10);
  await page.mouse.move(card.x, card.y);
  await page.mouse.down();
  await page.mouse.move(drop.x, drop.y, { steps: 6 });
  expect(await editor(page, (e) => e.hasPreview)).toBe(true);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(page.getByTestId('level-bar')).toBeVisible();
  await drag(page, card, { x: card.x + 200, y: card.y }, 6);
  expect(await editor(page, (e) => e.hasPreview)).toBe(false);
  expect(await drawn(page)).toHaveLength(1);
});

test('the drawer lists pieces in a level and rooms on the map', async ({ page }) => {
  await openHall(page, { blocks: [[[4, 20, 6, 2]]] });
  await saveAll(page, 'Slab');
  const picture = await page.getByTestId('preset-card').locator('img').getAttribute('src');
  // Something is drawn on the card.
  expect(
    await page.evaluate(async (src) => {
      const b = await createImageBitmap(await (await fetch(src!)).blob());
      const c = new OffscreenCanvas(b.width, b.height);
      const x = c.getContext('2d')!;
      x.drawImage(b, 0, 0);
      const d = x.getImageData(0, 0, b.width, b.height).data;
      return new Set(Array.from({ length: d.length / 4 }, (_, i) => `${d[i * 4]},${d[i * 4 + 1]},${d[i * 4 + 2]}`)).size > 1;
    }, picture),
  ).toBe(true);
  await page.getByTestId('level-back').click();
  await expect(page.getByTestId('presets-drawer')).toBeVisible();
  await expect(page.getByTestId('preset-card')).toHaveCount(0);
  await page.getByTestId('canvas').focus();
  await page.keyboard.press('ControlOrMeta+Shift+p');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('preset-card')).toHaveCount(1);
  await expect(page.getByTestId('preset-card')).toHaveAttribute('data-name', 'Hall');
  await enter(page);
  await expect(page.getByTestId('preset-card')).toHaveAttribute('data-name', 'Slab');
  await page.getByTestId('presets-toggle').click();
  await expect(page.getByTestId('presets-drawer')).toBeHidden();
});

test('adding a photo while drawing brings the Select tool, and picking another tool is done with it', async ({ page }) => {
  await openHall(page);
  await page.keyboard.press('b');
  const tool = () => page.evaluate(() => (window as any).__omnia.view.toolId);
  expect(await tool()).toBe('block');
  await givePhoto(page);
  await expect(page.getByTestId('photo-row')).toHaveCount(1);
  expect(await tool()).toBe('select');
  // Its middle moves with the pointer: nothing is drawn.
  await drag(page, await at(page, 20, 10), await at(page, 24, 12));
  const all = await drawn(page);
  expect(all).toHaveLength(1);
  expect(all[0].x).toBeGreaterThan(0);
  await page.getByTestId('canvas').focus();
  await page.keyboard.press('b');
  expect(await tool()).toBe('block');
  expect(await editor(page, (e) => e.elementSelection.size)).toBe(0);
});

test('a photo that arrives while ground is being drawn waits for the end of the stroke', async ({ page }) => {
  await openHall(page);
  await page.keyboard.press('b');
  const [a, b] = [await at(page, 4, 4), await at(page, 9, 7)];
  await page.mouse.move(a.x + 2, a.y + 2);
  await page.mouse.down();
  await page.mouse.move(b.x + 2, b.y + 2, { steps: 4 });
  await givePhoto(page);
  await expect(page.getByTestId('photo-row')).toHaveCount(1);
  expect(await page.evaluate(() => (window as any).__omnia.view.toolId)).toBe('block');
  await page.mouse.move(b.x + 4, b.y + 4);
  await page.mouse.up();
  expect((await drawn(page)).map((e) => e.type).sort()).toEqual(['block', 'trace']);
  await expect.poll(() => page.evaluate(() => (window as any).__omnia.view.toolId)).toBe('select');
});

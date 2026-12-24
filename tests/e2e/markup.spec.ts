import { expect, test, type Page } from '@playwright/test';
import { drag, hook, mapToPage, openApp } from '../support/app';
import { load, type Scene } from '../shots/scene';

const C = 32;
const T = 8;
type Terrain = NonNullable<Scene['rooms'][number]['terrain']>;
const settle = (page: Page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

/** A hall of 32 × 16 tiles at (10, 10), opened as a level. */
async function openHall(page: Page, terrain: Terrain = {}) {
  const errors = await openApp(page, { minimap: false });
  const ids = await load(page, { rooms: [{ name: 'Hall', parts: [[10, 10, 8, 4]], color: '#5ad1ff', terrain }] });
  await page.evaluate((id) => (window as any).__omnia.editor.setSelection([id]), ids.rooms.Hall!);
  await page.getByTestId('canvas').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('level-bar')).toBeVisible();
  await settle(page);
  return errors;
}

const at = (page: Page, col: number, row: number) => mapToPage(page, 10 * C + col * T, 10 * C + row * T);
const elements = (page: Page): Promise<any[]> => page.evaluate(() => (window as any).__omnia.editor.doc.sheets[0].rooms[0].level?.elements ?? []);
const depth = (page: Page) => hook(page, (o) => o.editor.undoDepth);
const tool = (page: Page) => page.evaluate(() => (window as any).__omnia.view.toolId);
const tiles = (p: any): [number, number] => [Math.round((p.x / T) * 10) / 10, Math.round((p.y / T) * 10) / 10];
async function click(page: Page, col: number, row: number) {
  const p = await at(page, col, row);
  await page.mouse.click(p.x, p.y);
}
async function dragTiles(page: Page, a: [number, number], b: [number, number]) {
  await drag(page, await at(page, ...a), await at(page, ...b));
}
/** One stroke through several places. */
async function stroke(page: Page, places: [number, number][]) {
  const [first, ...rest] = places;
  let p = await at(page, ...first!);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  for (const q of rest) {
    p = await at(page, ...q);
    await page.mouse.move(p.x, p.y, { steps: 12 });
  }
  await page.mouse.up();
}

test('J draws a jump on the tile lines, and its points change it', async ({ page }) => {
  const errors = await openHall(page);
  await page.keyboard.press('j');
  await expect(page.getByTestId('markup-toolbar')).toContainText('take-off');
  await dragTiles(page, [4.2, 11.9], [10.1, 12.2]);
  let [arc] = await elements(page);
  expect([tiles(arc.from), tiles(arc.top), tiles(arc.to)]).toEqual([[4, 12], [7, 10], [10, 12]]);
  await expect(page.getByTestId('arc-size')).toHaveText('6 across, 2 up');
  // A click alone draws nothing.
  await click(page, 20, 5);
  expect(await depth(page)).toBe(1);
  await page.keyboard.press('v');
  await dragTiles(page, [7, 10], [7.6, 7.1]);
  await dragTiles(page, [10, 12], [14.1, 9.9]);
  [arc] = await elements(page);
  expect(tiles(arc.from)).toEqual([4, 12]);
  expect(tiles(arc.to)).toEqual([14, 10]);
  // The top keeps its share of the way across, and its height over the higher end.
  expect(tiles(arc.top)).toEqual([9.8, 5]);
  expect(await depth(page)).toBe(3);
  await page.keyboard.press('f');
  expect(tiles((await elements(page))[0].from)).toEqual([14, 10]);
  for (let i = 0; i < 4; i++) await page.keyboard.press('ControlOrMeta+z');
  expect(await elements(page)).toEqual([]);
  expect(errors).toEqual([]);
});

test('R draws a route in one stroke, of the kind picked with 1 to 3', async ({ page }) => {
  const errors = await openHall(page);
  await page.keyboard.press('r');
  await expect(page.getByTestId('route-intended')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('2');
  await stroke(page, [[2, 12], [10, 12], [16, 6], [30, 6]]);
  const [route] = await elements(page);
  expect(route).toMatchObject({ type: 'route', kind: 'secret', beats: [] });
  expect(tiles(route.points[0])).toEqual([2, 12]);
  expect(tiles(route.points.at(-1))).toEqual([30, 6]);
  expect(route.points.length).toBeLessThan(9);
  await expect(page.getByTestId('terrain-selected')).toHaveText('1 route');
  // A route may leave the room, and only one that is all outside is flagged.
  await stroke(page, [[28, 10], [38, 10]]);
  await expect(page.getByTestId('level-outside')).toBeHidden();
  await stroke(page, [[34, 12], [40, 12]]);
  await expect(page.getByTestId('level-outside')).toContainText('1 piece is');
  expect(await depth(page)).toBe(3);
  expect(errors).toEqual([]);
});

test('beats are added with a click, number themselves, slide and are deleted', async ({ page }) => {
  await openHall(page, { routes: [{ points: [[4, 8], [28, 8]] }] });
  await page.keyboard.press('r');
  await click(page, 20, 8);
  await click(page, 8, 8);
  await expect(page.getByTestId('beat-list').locator('li')).toHaveCount(2);
  await page.getByTestId('beat-text-1').fill('Meet the boss');
  await page.keyboard.press('Enter');
  let [route] = await elements(page);
  expect(route.beats.map((b: any) => b.text)).toEqual(['', 'Meet the boss']);
  // Slide the first past the second: it becomes number 2. Works with the Route tool and with Select.
  await dragTiles(page, [8, 8], [25, 9]);
  await expect(page.getByTestId('beat-text-2')).toHaveValue('Meet the boss');
  await page.getByTestId('canvas').focus();
  await page.keyboard.press('v');
  await dragTiles(page, [25, 8], [12, 7]);
  await expect(page.getByTestId('beat-text-1')).toHaveValue('Meet the boss');
  // F turns the route round, and the numbers with it.
  await page.getByTestId('canvas').focus();
  await page.keyboard.press('f');
  await expect(page.getByTestId('beat-text-2')).toHaveValue('Meet the boss');
  await click(page, 12, 8);
  await page.keyboard.press('Delete');
  [route] = await elements(page);
  expect(route.beats.map((b: any) => b.text)).toEqual(['']);
  expect(await depth(page)).toBe(7);
  // With no beat selected, Delete takes the route.
  await page.keyboard.press('Delete');
  expect(await elements(page)).toEqual([]);
});

test('points of a route are moved freely, added, rounded and deleted', async ({ page }) => {
  await openHall(page, { routes: [{ points: [[4, 8], [16, 8], [28, 8]], beats: [[1.5]] }] });
  await click(page, 7, 8);
  await dragTiles(page, [16, 8], [16.3, 4.4]);
  let [route] = await elements(page);
  expect(tiles(route.points[1])).toEqual([16.3, 4.4]);
  await page.getByTestId('route-round').click();
  await dragTiles(page, [4, 8], [3.3, 9.3]);
  const dot = await page.evaluate(async () => {
    const path = '/src/geometry/pointHandles.ts';
    const { edgeDots } = await import(/* @vite-ignore */ path);
    const { editor, view } = (window as any).__omnia;
    return edgeDots(editor.selectedPointed, view.camera.zoom)[0];
  });
  await click(page, dot.x / T, dot.y / T);
  [route] = await elements(page);
  expect(route.points).toHaveLength(4);
  expect(route.beats[0].at).toBeCloseTo(2.5, 1);
  await page.keyboard.press('Delete');
  expect((await elements(page))[0].points).toHaveLength(3);
  await page.getByTestId('route-name').fill('Way back');
  await page.keyboard.press('Enter');
  await page.getByTestId('route-kind-return').click();
  expect((await elements(page))[0]).toMatchObject({ name: 'Way back', kind: 'return' });
});

test('T makes a callout to type in, which can be an idea', async ({ page }) => {
  const errors = await openHall(page);
  await page.keyboard.press('t');
  await dragTiles(page, [6, 12], [12, 8]);
  const box = page.getByTestId('text-overlay');
  await expect(box).toBeFocused();
  // Nothing is recorded until there is text.
  expect(await depth(page)).toBe(0);
  await page.keyboard.type('Rest here');
  await page.keyboard.press('Shift+Enter');
  await page.keyboard.type('before the boss');
  await page.keyboard.press('Enter');
  await expect(box).toBeHidden();
  let [callout] = await elements(page);
  expect(callout).toMatchObject({ type: 'callout', text: 'Rest here\nbefore the boss' });
  expect([tiles(callout), tiles(callout.to)]).toEqual([[6, 12], [12, 8]]);
  expect(await depth(page)).toBe(1);
  expect(await tool(page)).toBe('select');
  await page.getByTestId('callout-idea').check();
  expect((await elements(page))[0].idea).toBe(true);
  // Move the spot, then the text.
  await dragTiles(page, [6, 12], [5.4, 11.2]);
  await dragTiles(page, [12, 8], [14, 7]);
  [callout] = await elements(page);
  expect([tiles(callout), tiles(callout.to)]).toEqual([[5.4, 11.2], [14, 7]]);
  const p = await at(page, 16, 7);
  await page.mouse.dblclick(p.x, p.y);
  await expect(box).toBeFocused();
  await page.keyboard.type('Save point');
  await page.keyboard.press('Escape');
  expect((await elements(page))[0].text).toBe('Save point');
  // A new one with no text is not kept.
  await page.keyboard.press('t');
  await click(page, 24, 12);
  await expect(box).toBeFocused();
  await page.keyboard.press('Escape');
  expect(await elements(page)).toHaveLength(1);
  // One that is left while typing is kept, in the level it was for.
  await page.keyboard.press('t');
  await click(page, 24, 12);
  await expect(box).toBeFocused();
  await page.keyboard.type('Kept');
  await page.getByTestId('level-back').click();
  await expect(page.getByTestId('level-bar')).toBeHidden();
  expect((await elements(page)).map((e) => e.text)).toEqual(['Save point', 'Kept']);
  expect(errors).toEqual([]);
});

test('H hides markup so it cannot be picked, and its tools show it again', async ({ page }) => {
  await openHall(page, { blocks: [[[0, 6, 32, 10]]], routes: [{ points: [[4, 8], [28, 8]] }], callouts: [[6, 12, 12, 11, 'Hello']] });
  await click(page, 10, 8);
  await expect(page.getByTestId('terrain-selected')).toHaveText('1 route');
  await page.keyboard.press('h');
  await expect(page.getByTestId('markup-toggle')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByTestId('terrain-selected')).toBeHidden();
  await click(page, 10, 8);
  await expect(page.getByTestId('terrain-selected')).toHaveText('1 block');
  await page.keyboard.press('ControlOrMeta+a');
  await expect(page.getByTestId('terrain-selected')).toHaveText('1 block');
  // It is remembered on this computer, and is not an edit.
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('omnia.prefs.v1')!).showMarkup)).toBe(false);
  expect(await depth(page)).toBe(0);
  await page.keyboard.press('j');
  await expect(page.getByTestId('markup-toggle')).toHaveAttribute('aria-pressed', 'true');
});

test('on the map R and T are still Room and Text, and markup stays in its level', async ({ page }) => {
  await openHall(page, { routes: [{ points: [[4, 8], [28, 8]] }] });
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('level-bar')).toBeHidden();
  await expect(page.getByTestId('markup-toggle')).toBeHidden();
  await page.keyboard.press('r');
  expect(await tool(page)).toBe('room');
  await page.keyboard.press('t');
  expect(await tool(page)).toBe('text');
  await page.keyboard.press('v');
  await page.keyboard.press('h');
  await page.keyboard.press('j');
  expect(await tool(page)).toBe('select');
});

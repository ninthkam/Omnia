import { expect, test, type Page } from '@playwright/test';
import { drag, hook, mapToPage, openApp } from '../support/app';
import { load, place, type Scene } from '../shots/scene';

const C = 32;
const T = 8;
const settle = (page: Page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

/** A hall of 32 × 16 tiles at (10, 10), opened as a level. */
async function openHall(page: Page, scene: Partial<Scene> & { terrain?: Scene['rooms'][number]['terrain'] } = {}) {
  const errors = await openApp(page, { minimap: false });
  const { terrain, ...rest } = scene;
  const ids = await load(page, { ...rest, rooms: [{ name: 'Hall', parts: [[10, 10, 8, 4]], color: '#5ad1ff', terrain }] });
  await page.evaluate((id) => (window as any).__omnia.editor.setSelection([id]), ids.rooms.Hall!);
  await page.getByTestId('canvas').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('level-bar')).toBeVisible();
  await settle(page);
  return { errors, ids };
}

const at = (page: Page, col: number, row: number) => mapToPage(page, 10 * C + col * T, 10 * C + row * T);
const elements = (page: Page): Promise<any[]> => page.evaluate(() => (window as any).__omnia.editor.doc.sheets[0].rooms[0].level?.elements ?? []);
const icons = (page: Page): Promise<any[]> => page.evaluate(() => (window as any).__omnia.editor.doc.sheets[0].icons);
const depth = (page: Page) => hook(page, (o) => o.editor.undoDepth);
async function click(page: Page, col: number, row: number) {
  const p = await at(page, col, row);
  await page.mouse.click(p.x, p.y);
}
async function dragTiles(page: Page, a: [number, number], b: [number, number]) {
  await drag(page, await at(page, ...a), await at(page, ...b));
}

test('1 to 6 and the bar pick what the Ground tool draws, on tiles and by hand', async ({ page }) => {
  const { errors } = await openHall(page);
  await page.keyboard.press('b');
  await expect(page.getByTestId('ground-solid')).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('2');
  await expect(page.getByTestId('ground-kill')).toHaveAttribute('aria-checked', 'true');
  await dragTiles(page, [2.5, 12.5], [6.5, 13.5]);
  expect(await elements(page)).toMatchObject([{ type: 'block', surface: 'kill' }]);
  await page.getByTestId('ground-water').click();
  await page.keyboard.press('Shift+G');
  const ring: [number, number][] = [[14, 6], [20, 6], [20, 11], [14, 11], [14, 6.4]];
  const first = await at(page, ...ring[0]!);
  await page.mouse.move(first.x, first.y);
  await page.mouse.down();
  for (const q of ring.slice(1)) {
    const p = await at(page, ...q);
    await page.mouse.move(p.x, p.y, { steps: 8 });
  }
  await page.mouse.up();
  expect((await elements(page))[1]).toMatchObject({ type: 'shape', surface: 'water' });
  await page.keyboard.press('1');
  expect(await depth(page)).toBe(2);
  // On the map the same keys are still door types.
  await page.keyboard.press('v');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('level-bar')).toBeHidden();
  await page.keyboard.press('d');
  await page.keyboard.press('2');
  expect(await page.evaluate(() => (window as any).__omnia.editor.doorType)).not.toBe('open');
  expect(errors).toEqual([]);
});

test('thin platforms can be solid, breakable or crumbling, and nothing else', async ({ page }) => {
  await openHall(page);
  await page.keyboard.press('p');
  await expect(page.getByTestId('ground-toolbar').getByRole('radio')).toHaveCount(3);
  await page.keyboard.press('5');
  await dragTiles(page, [4.5, 6.2], [9.5, 6.2]);
  expect(await elements(page)).toMatchObject([{ type: 'platform', surface: 'crumbling' }]);
  await page.keyboard.press('3');
  await expect(page.getByText('A thin platform can’t be water')).toBeVisible();
  await dragTiles(page, [12.5, 6.2], [16.5, 6.2]);
  expect((await elements(page))[1]).toMatchObject({ surface: 'crumbling' });
});

test('a selected piece changes type by key or inspector, and water gets a current', async ({ page }) => {
  await openHall(page, { terrain: { blocks: [[[4, 8, 10, 6]]] } });
  await click(page, 8, 11);
  await page.keyboard.press('3');
  expect(await elements(page)).toMatchObject([{ surface: 'water' }]);
  await page.getByTestId('flow-e').click();
  expect(await elements(page)).toMatchObject([{ surface: 'water', flow: 'e' }]);
  await page.getByTestId('surface-bumper').click();
  expect((await elements(page))[0]).toMatchObject({ surface: 'bumper' });
  expect((await elements(page))[0].flow).toBeUndefined();
  await expect(page.getByTestId('water-flow')).toBeHidden();
  expect(await depth(page)).toBe(3);
  await page.getByTestId('canvas').focus();
  for (let i = 0; i < 3; i++) await page.keyboard.press('ControlOrMeta+z');
  expect((await elements(page))[0].surface).toBeUndefined();
});

test('the Item tool: pick, place, name, give an ability, and show it on the map', async ({ page }) => {
  const { errors } = await openHall(page, { requirements: [{ name: 'Dash', color: '#5ef0e0', kind: 'ability' }] });
  await page.keyboard.press('i');
  await page.getByTestId('item-kind-upgrade').click();
  await click(page, 10.2, 7.8);
  expect(await elements(page)).toMatchObject([{ type: 'item', kind: 'upgrade', x: 10.5 * T, y: 7.5 * T, size: T }]);
  expect(await icons(page)).toEqual([]);
  await page.getByTestId('level-item-label').fill('Shrine');
  await page.getByTestId('level-item-label').press('Enter');
  await expect(page.getByTestId('level-item-on-map')).not.toBeChecked();
  await page.getByTestId('level-item-on-map').click();
  expect(await elements(page)).toEqual([]);
  expect(await icons(page)).toMatchObject([{ kind: 'upgrade', label: 'Shrine', x: 10 * C + 10.5 * T, size: C }]);
  // Still selected, and still an item here.
  await expect(page.getByTestId('level-item-on-map')).toBeChecked();
  await page.getByTestId('level-item-on-map').click();
  expect(await icons(page)).toEqual([]);
  expect(await elements(page)).toMatchObject([{ type: 'item', label: 'Shrine' }]);
  expect(await depth(page)).toBe(4);
  expect(errors).toEqual([]);
});

test('a map icon has its own place in the level; Delete there takes it off the map, and undo restores it', async ({ page }) => {
  const { ids } = await openHall(page, { icons: [{ kind: 'boss', at: [12, 11], label: 'Hornet' }] });
  const [before] = await icons(page);
  await dragTiles(page, [8, 4], [20, 10]);
  const [after] = await icons(page);
  expect(after).toMatchObject({ x: before.x, y: before.y, size: before.size, inLevel: { size: T } });
  // It fills the tile it was dropped on.
  expect([after.inLevel.x - 10 * C, after.inLevel.y - 10 * C]).toEqual([20.5 * T, 10.5 * T]);
  expect(await depth(page)).toBeGreaterThan(0);
  await page.keyboard.press('Delete');
  expect(await icons(page)).toEqual([]);
  await expect(page.getByText('Its icon is gone from the map too')).toBeVisible();
  await page.keyboard.press('ControlOrMeta+z');
  expect(await icons(page)).toEqual([after]);
  await expect(page.getByTestId('level-bar')).toBeVisible();
  // Moving it on the map leaves the level alone.
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('level-bar')).toBeHidden();
  await page.evaluate((id) => (window as any).__omnia.editor.setSelection([id]), ids.icons[0]!);
  await page.getByTestId('canvas').focus();
  await page.keyboard.press('ArrowRight');
  const [moved] = await icons(page);
  expect(moved.x).toBeGreaterThan(after.x);
  expect(moved.inLevel).toEqual(after.inLevel);
});

test('the round eraser leaves items, figures and map icons alone', async ({ page }) => {
  await openHall(page, { icons: [{ kind: 'boss', at: [12, 11] }], terrain: { blocks: [[[4, 2, 12, 6]]], items: [['collectible', 10, 5]], figures: [[12, 6]] } });
  await page.keyboard.press('e');
  await page.keyboard.press('Shift+G');
  await dragTiles(page, [6, 4], [14, 5]);
  expect(await icons(page)).toHaveLength(1);
  expect((await elements(page)).filter((e) => e.type === 'item' || e.type === 'figure')).toHaveLength(2);
  expect(await depth(page)).toBeGreaterThan(0);
});

test('player figures stand on the tile, and their height is one setting for the world', async ({ page }) => {
  await openHall(page, { terrain: { blocks: [[[0, 12, 32, 4]]] } });
  await page.keyboard.press('c');
  await click(page, 6.3, 11.4);
  await click(page, 12.3, 11.4);
  expect((await elements(page)).slice(1)).toMatchObject([
    { type: 'figure', x: 6.5 * T, y: 12 * T },
    { type: 'figure', x: 12.5 * T, y: 12 * T },
  ]);
  const height = () => page.evaluate(() => (window as any).__omnia.editor.levelIndex.elementsIn({ x: 0, y: 0, width: 80, height: 95 }).filter((e: any) => e.type === 'figure').map((e: any) => (window as any).__omnia.editor.levelIndex.boundsOf(e.id).height / 8));
  expect(await height()).toEqual([2]);
  await page.getByTestId('level-player').fill('3');
  await page.getByTestId('level-player').press('Enter');
  expect(await height()).toEqual([3]);
});

test('surfaces and items show on the world map, in their own colours', async ({ page }) => {
  await openHall(page, { terrain: { surfaces: [['kill', 0, 12, 8, 4], ['bumper', 16, 12, 8, 4]], items: [['collectible', 12.5, 4.5]] } });
  await page.keyboard.press('Escape');
  await page.evaluate(() => (window as any).__omnia.editor.setSelection([]));
  await place(page, 14, 12, 640, 400, 1.5);
  await settle(page);
  const colour = (col: number, row: number) =>
    page.evaluate(
      ([x, y]) => {
        const { view } = (window as any).__omnia;
        const c = view.canvas as HTMLCanvasElement;
        const k = c.width / c.getBoundingClientRect().width;
        return [...c.getContext('2d')!.getImageData(Math.round((x! - view.camera.x) * view.camera.zoom * k), Math.round((y! - view.camera.y) * view.camera.zoom * k), 1, 1).data.slice(0, 3)];
      },
      [10 * C + col * T, 10 * C + row * T],
    );
  const [kill, bumper, air, item] = [await colour(3.4, 14.5), await colour(18.4, 14.5), await colour(18.4, 4.5), await colour(12.5, 4.5)];
  expect(kill[0]).toBeGreaterThan(kill[2]! + 40);
  expect(Math.min(bumper[0]!, bumper[2]!)).toBeGreaterThan(bumper[1]! + 40);
  expect(item[0]).toBeGreaterThan(air[0]! + 100);
});

test('the bar of ground types stays off the panel beside it in a narrow window', async ({ page }) => {
  await openHall(page, {});
  await page.getByTestId('canvas').focus();
  await page.keyboard.press('b');
  await page.evaluate(() => (window as any).__omnia.prefs.set({ rightPanel: true }));
  for (const width of [1600, 1200, 1000]) {
    await page.setViewportSize({ width, height: 720 });
    const canvas = (await page.getByTestId('canvas').boundingBox())!;
    const bar = (await page.getByTestId('ground-toolbar').boundingBox())!;
    expect(bar.x + bar.width, `${width}`).toBeLessThanOrEqual(canvas.x + canvas.width);
    await expect(page.getByTestId('ground-climbable')).toBeInViewport({ ratio: 1 });
  }
  await page.getByTestId('ground-climbable').click();
  expect(await page.evaluate(() => (window as any).__omnia.editor.ground)).toBe('climbable');
});

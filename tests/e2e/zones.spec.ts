import { expect, test, type Page } from '@playwright/test';
import { drag, hook, mapToPage, openApp } from '../support/app';
import { load, type Scene } from '../shots/scene';

const C = 32;
const T = 8;
type Terrain = NonNullable<Scene['rooms'][number]['terrain']>;
const settle = (page: Page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

/** A hall of 48 × 28 tiles at (10, 10), larger than one screen, opened as a level. */
async function openHall(page: Page, terrain: Terrain = {}, parts: [number, number, number, number] = [10, 10, 12, 7]) {
  const errors = await openApp(page, { minimap: false });
  const ids = await load(page, { rooms: [{ name: 'Hall', parts: [parts], color: '#5ad1ff', terrain }] });
  await page.evaluate((id) => (window as any).__omnia.editor.setSelection([id]), ids.rooms.Hall!);
  await page.getByTestId('canvas').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('level-bar')).toBeVisible();
  await settle(page);
  return errors;
}

const at = (page: Page, col: number, row: number) => mapToPage(page, 10 * C + col * T, 10 * C + row * T);
const elements = (page: Page): Promise<any[]> => page.evaluate(() => (window as any).__omnia.editor.doc.sheets[0].rooms[0].level?.elements ?? []);
const boxes = async (page: Page) => (await elements(page)).filter((e) => e.type === 'zone').map((e) => [e.kind, e.x / T, e.y / T, e.width / T, e.height / T]);
const selection = (page: Page): Promise<string[]> => page.evaluate(() => [...(window as any).__omnia.editor.elementSelection]);
const depth = (page: Page) => hook(page, (o) => o.editor.undoDepth);
const tool = (page: Page) => page.evaluate(() => (window as any).__omnia.view.toolId);
async function click(page: Page, col: number, row: number) {
  const p = await at(page, col, row);
  await page.mouse.click(p.x, p.y);
}
async function dragTiles(page: Page, a: [number, number], b: [number, number]) {
  await drag(page, await at(page, ...a), await at(page, ...b));
}

test('Z draws zones: a drag makes a box, a click exactly one screen inside the room', async ({ page }) => {
  const errors = await openHall(page);
  await page.keyboard.press('z');
  expect(await tool(page)).toBe('camera');
  await expect(page.getByTestId('camera-toolbar')).toBeVisible();
  const was = await depth(page);
  await dragTiles(page, [2.5, 6.5], [11.5, 11.5]);
  await page.keyboard.press('2');
  await expect(page.getByTestId('zone-fixed')).toHaveAttribute('aria-pressed', 'true');
  await click(page, 46.5, 25.5);
  expect(await boxes(page)).toEqual([
    ['follow', 2, 6, 10, 6],
    ['fixed', 16, 10, 32, 18],
  ]);
  expect(await depth(page)).toBe(was + 2);
  await expect(page.getByTestId('zone-kind')).toBeVisible();
  await page.keyboard.press('ControlOrMeta+z');
  expect(await boxes(page)).toHaveLength(1);
  expect(errors).toEqual([]);
});

test('in a room smaller than a screen, a click puts the zone round the middle of the room', async ({ page }) => {
  await openHall(page, {}, [10, 10, 6, 4]);
  await page.keyboard.press('z');
  await click(page, 3.5, 3.5);
  expect(await boxes(page)).toEqual([['follow', -4, -1, 32, 18]]);
  await expect(page.getByTestId('level-outside')).toHaveCount(0);
});

test('a zone is selected by its edge or tag, not its inside, and its handles resize it', async ({ page }) => {
  await openHall(page, { zones: [['follow', 4, 4, 36, 20, 'Hall']] });
  const id = (await elements(page))[0].id;
  await click(page, 20, 12);
  expect(await selection(page)).toEqual([]);
  await click(page, 5, 4.6);
  expect(await selection(page)).toEqual([id]);
  await click(page, 20.5, 12.5);
  expect(await selection(page)).toEqual([]);
  await click(page, 4, 9);
  expect(await selection(page)).toEqual([id]);
  await dragTiles(page, [40, 24], [44, 26]);
  expect(await boxes(page)).toEqual([['follow', 4, 4, 40, 22]]);
  // By its edge, away from the handles.
  await dragTiles(page, [4, 9], [6, 10]);
  expect(await boxes(page)).toEqual([['follow', 6, 5, 40, 22]]);
  // With the Camera tool a click on the edge selects instead of placing.
  await page.keyboard.press('Escape');
  await page.keyboard.press('z');
  await click(page, 6, 10);
  expect(await boxes(page)).toHaveLength(1);
  expect(await selection(page)).toEqual([id]);
});

test('the inspector sets kind and name, and warns about a follow zone smaller than a screen', async ({ page }) => {
  await openHall(page, { zones: [['follow', 4, 4, 20, 12]] });
  await click(page, 4, 9);
  await expect(page.getByTestId('zone-small')).toBeVisible();
  await page.getByTestId('zone-name').fill('Lift');
  await page.getByTestId('zone-name').press('Enter');
  expect((await elements(page))[0].name).toBe('Lift');
  await page.getByTestId('canvas').focus();
  await page.keyboard.press('2');
  await expect(page.getByTestId('zone-small')).toHaveCount(0);
  await page.keyboard.press('1');
  await expect(page.getByTestId('zone-small')).toBeVisible();
  // A smaller camera fits.
  await page.evaluate(() => (window as any).__omnia.editor.setElementSelection([]));
  await page.getByTestId('level-camera-w').fill('16');
  await page.getByTestId('level-camera-w').press('Enter');
  await page.getByTestId('level-camera-h').fill('9');
  await page.getByTestId('level-camera-h').press('Enter');
  await click(page, 4, 9);
  await expect(page.getByTestId('zone-kind')).toBeVisible();
  await expect(page.getByTestId('zone-small')).toHaveCount(0);
});

test('H hides zones, and the Camera tool shows them again', async ({ page }) => {
  await openHall(page, { zones: [['fixed', 4, 4, 20, 12]] });
  await page.keyboard.press('h');
  await click(page, 4, 9);
  expect(await selection(page)).toEqual([]);
  await page.keyboard.press('z');
  await page.keyboard.press('v');
  await click(page, 4, 9);
  expect(await selection(page)).toHaveLength(1);
});

test('Escape stops a zone being drawn, and the map draws a room with zones without errors', async ({ page }) => {
  const errors = await openHall(page, { zones: [['fixed', 4, 4, 20, 12]] });
  await page.keyboard.press('z');
  const [a, b] = [await at(page, 28, 4), await at(page, 40, 12)];
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 5 });
  await page.keyboard.press('Escape');
  await page.mouse.up();
  expect(await boxes(page)).toHaveLength(1);
  for (let i = 0; i < 3; i++) await page.keyboard.press('Escape');
  await expect(page.getByTestId('level-bar')).toBeHidden();
  await settle(page);
  expect(errors).toEqual([]);
});

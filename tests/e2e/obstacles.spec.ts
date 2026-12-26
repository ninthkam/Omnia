import { expect, test, type Page } from '@playwright/test';
import type { Scene } from '../shots/scene';
import { drag, hook, mapToPage } from '../support/app';
import { character, openRoomLevel, until } from '../support/play';

const C = 32;
const T = 8;
type Terrain = NonNullable<Scene['rooms'][number]['terrain']>;

/** A hall of 64 x 20 tiles with this in it, opened as a level. */
const open = (page: Page, terrain: Terrain = {}) => openRoomLevel(page, { rooms: [{ name: 'Hall', color: '#7ddf8e', parts: [[10, 10, 16, 5]], terrain }] }, 'Hall');
const at = (page: Page, col: number, row: number) => mapToPage(page, 10 * C + col * T, 10 * C + row * T);
const elements = (page: Page): Promise<any[]> => page.evaluate(() => (window as any).__omnia.editor.doc.sheets[0].rooms[0].level?.elements ?? []);
const world = (page: Page) => page.evaluate(() => JSON.stringify((window as any).__omnia.editor.doc));
const place = (page: Page, x: number, y: number) => page.evaluate(([x, y]) => (window as any).__omnia.view.play.session.place({ x, y }), [x, y] as const);
const select = (page: Page, type: string) =>
  page.evaluate((type) => { const { editor } = (window as any).__omnia; editor.setElementSelection(editor.levelContents.filter((e: any) => e.type === type).map((e: any) => e.id)); }, type);
async function click(page: Page, col: number, row: number) {
  const p = await at(page, col, row);
  await page.mouse.click(p.x, p.y);
}
const dragTiles = async (page: Page, a: [number, number], b: [number, number]) => drag(page, await at(page, ...a), await at(page, ...b));

const FLOOR: Terrain = { blocks: [[[0, 16, 64, 4]]], figures: [[4, 16]] };

test('O and 1 to 3 draw a mine, a drone and wind, one undo step each', async ({ page }) => {
  const errors = await open(page);
  await page.keyboard.press('o');
  await expect(page.getByTestId('obstacle-mine')).toHaveAttribute('aria-pressed', 'true');
  await click(page, 6.3, 5.6);
  await page.getByTestId('mine-draws-toggle').click();
  await click(page, 9.5, 5.5);
  await page.keyboard.press('2');
  await dragTiles(page, [12.5, 4.5], [20.4, 4.6]);
  await page.keyboard.press('3');
  await expect(page.getByTestId('obstacle-wind')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('wind-draws-n').click();
  await dragTiles(page, [30.2, 2.2], [35.8, 11.7]);
  // A click is not a box of wind.
  await click(page, 50, 5);
  expect(await hook(page, (o) => o.editor.undoDepth)).toBe(4);
  const [mine, toggle, drone, wind] = await elements(page);
  expect(mine).toMatchObject({ type: 'mine', x: 6.5 * T, y: 5.5 * T, size: T });
  expect(mine.toggle).toBeUndefined();
  expect(toggle).toMatchObject({ type: 'mine', toggle: true });
  expect(drone).toMatchObject({ type: 'drone', size: T, path: [{ x: 12.5 * T, y: 4.5 * T }, { x: 20.5 * T, y: 4.5 * T }] });
  expect(wind).toMatchObject({ type: 'wind', x: 30 * T, y: 2 * T, width: 6 * T, height: 10 * T, way: 'n' });
  for (let i = 0; i < 4; i++) await page.keyboard.press('ControlOrMeta+z');
  expect(await elements(page)).toEqual([]);
  expect(errors).toEqual([]);
});

test('they are changed in the inspector, moved, copied and resized', async ({ page }) => {
  await open(page, { mines: [[6.5, 6.5]], drones: [{ path: [[12.5, 4.5], [20.5, 4.5]] }], wind: [[30, 2, 6, 10, 'n']] });
  const of = async (type: string) => (await elements(page)).filter((e) => e.type === type);
  await select(page, 'mine');
  await page.getByTestId('mine-kind-toggle').click();
  await page.getByTestId('mine-size').fill('2');
  await page.keyboard.press('Enter');
  expect(await of('mine')).toMatchObject([{ toggle: true, size: 2 * T, x: 6.5 * T }]);
  await select(page, 'wind');
  await expect(page.getByTestId('wind-speed')).toHaveValue('10');
  await page.getByTestId('wind-speed').fill('18');
  await page.keyboard.press('Enter');
  await page.getByTestId('wind-way-e').click();
  expect(await of('wind')).toMatchObject([{ way: 'e', speed: 18 }]);
  await page.getByTestId('canvas').focus();
  await page.keyboard.press('f');
  expect(await of('wind')).toMatchObject([{ way: 'w', speed: 18 }]);
  // By its right edge.
  await dragTiles(page, [36, 7], [40, 7]);
  expect(await of('wind')).toMatchObject([{ x: 30 * T, width: 10 * T }]);
  await select(page, 'drone');
  await expect(page.getByTestId('moving-speed')).toHaveValue('5');
  await dragTiles(page, [16.5, 4.5], [16.5, 6.5]);
  expect((await of('drone'))[0].path.length).toBeGreaterThanOrEqual(2);
  await select(page, 'mine');
  await page.getByTestId('canvas').focus();
  await page.keyboard.press('ControlOrMeta+d');
  expect(await of('mine')).toHaveLength(2);
});

test('mines and Hazard icons kill, a toggle mine arms behind the character, and the world never changes', async ({ page }) => {
  const errors = await open(page, { ...FLOOR, mines: [[20.5, 15.5], [30.5, 15.5, true]], items: [['hazard', 45.5, 15.5], ['enemy', 52.5, 15.5]] });
  const before = await world(page);
  await page.keyboard.press('Enter');
  await place(page, 16, 16);
  await page.keyboard.down('ArrowRight');
  await until(page, 's.deaths === 1');
  await page.keyboard.up('ArrowRight');
  await place(page, 28, 16);
  await page.keyboard.down('ArrowRight');
  await until(page, 'c.x > 33 && s.setup.world.hazards.mines.some((m) => m.armed)');
  await page.keyboard.up('ArrowRight');
  expect((await character(page))!.deaths).toBe(1);
  await page.keyboard.down('ArrowLeft');
  await until(page, 's.deaths === 2 && !s.setup.world.hazards.mines.some((m) => m.armed)');
  await page.keyboard.up('ArrowLeft');
  await place(page, 42, 16);
  await page.keyboard.down('ArrowRight');
  await until(page, 's.deaths === 3');
  await page.keyboard.up('ArrowRight');
  await place(page, 49, 16);
  await page.keyboard.down('ArrowRight');
  await until(page, 'c.x > 56');
  await page.keyboard.up('ArrowRight');
  expect((await character(page))!.deaths).toBe(3);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('level-bar')).toBeVisible();
  expect(await world(page)).toBe(before);
  expect(errors).toEqual([]);
});

test('a drone flies its path and kills, and wind lifts the character onto a ledge', async ({ page }) => {
  await open(page, { ...FLOOR, blocks: [[[0, 16, 64, 4]], [[36, 6, 10, 10]]], drones: [{ path: [[20.5, 15.2], [12.5, 15.2]] }], wind: [[28, 1, 8, 15, 'n', 20]] });
  await page.keyboard.press('Enter');
  await place(page, 12, 16);
  await until(page, 's.deaths === 1');
  await place(page, 32, 15.9);
  await until(page, 'c.y < 5');
  await page.keyboard.down('ArrowRight');
  await until(page, 'c.grounded && c.y < 6.1 && c.x > 36');
  await page.keyboard.up('ArrowRight');
});

test('a wire can lead to wind, which waits for its lever', async ({ page }) => {
  await open(page, { ...FLOOR, triggers: [['lever', 6, 14, 2, 2]], wind: [[8, 2, 8, 14, 'n', 20]] });
  await page.keyboard.press('w');
  await dragTiles(page, [7, 15], [12, 8]);
  const list = await elements(page);
  const [t, g, w] = ['trigger', 'wind', 'wire'].map((type) => list.find((e) => e.type === type));
  expect(w).toMatchObject({ from: t.id, to: g.id });
  await page.getByTestId('canvas').focus();
  await page.keyboard.press('Enter');
  await place(page, 10, 16);
  await until(page, 's.ticks > 60 && c.grounded');
  await place(page, 7, 16);
  await until(page, 'c.grounded');
  await page.keyboard.press('e', { delay: 60 });
  await until(page, 's.setup.world.hazards.gusts[0].on');
  await page.keyboard.down('ArrowRight');
  await until(page, 'c.y < 10');
  await page.keyboard.up('ArrowRight');
});

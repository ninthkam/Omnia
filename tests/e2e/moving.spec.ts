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
  return { errors, ids };
}

const at = (page: Page, col: number, row: number) => mapToPage(page, 10 * C + col * T, 10 * C + row * T);
const elements = (page: Page): Promise<any[]> => page.evaluate(() => (window as any).__omnia.editor.doc.sheets[0].rooms[0].level?.elements ?? []);
const depth = (page: Page) => hook(page, (o) => o.editor.undoDepth);
/** The stops of a thing, in tiles. */
const stops = (e: any): [number, number][] => e.path.map((p: any) => [p.x / T, p.y / T]);
async function click(page: Page, col: number, row: number) {
  const p = await at(page, col, row);
  await page.mouse.click(p.x, p.y);
}
async function dragTiles(page: Page, a: [number, number], b: [number, number]) {
  await drag(page, await at(page, ...a), await at(page, ...b));
}

test('M and 1 to 4 draw each kind, one undo step each', async ({ page }) => {
  const { errors } = await openHall(page);
  await page.keyboard.press('m');
  await expect(page.getByTestId('moving-mover')).toHaveAttribute('aria-pressed', 'true');
  await dragTiles(page, [4.5, 10.1], [4.5, 4.1]);
  await page.keyboard.press('2');
  await expect(page.getByTestId('moving-roller')).toHaveAttribute('aria-pressed', 'true');
  await dragTiles(page, [10, 4], [15.1, 6.9]);
  await page.keyboard.press('3');
  await dragTiles(page, [20.8, 12.1], [18.2, 12.1]);
  await page.getByTestId('moving-launchPad').click();
  await dragTiles(page, [26, 14.1], [29, 6.1]);
  expect(await depth(page)).toBe(4);
  const [mover, roller, trap, pad] = await elements(page);
  expect(mover).toMatchObject({ type: 'mover', width: 24, height: 0 });
  expect(stops(mover)).toEqual([[4.5, 10], [4.5, 4]]);
  expect(roller).toMatchObject({ type: 'roller', size: 16 });
  expect(stops(roller)).toEqual([[10, 4], [15, 7]]);
  // Drawn from its hinge, which was on the right.
  expect(trap).toMatchObject({ type: 'trapDoor', x: 18 * T, y: 12 * T, width: 3 * T, hinge: 'right' });
  expect(pad).toMatchObject({ type: 'launchPad', x: 25 * T, y: 14 * T, width: 16, aim: { x: 24, y: -64 } });
  for (let i = 0; i < 4; i++) await page.keyboard.press('ControlOrMeta+z');
  expect(await elements(page)).toEqual([]);
  expect(errors).toEqual([]);
});

test('a click places one on its own, and a mover can be a block', async ({ page }) => {
  await openHall(page);
  await page.keyboard.press('m');
  await page.getByTestId('mover-draws-block').click();
  await click(page, 6, 6);
  await page.keyboard.press('4');
  await expect(page.getByTestId('mover-draws')).toBeHidden();
  await click(page, 16, 12.1);
  const [block, pad] = await elements(page);
  expect(block).toMatchObject({ type: 'mover', width: 16, height: 16, path: [{ x: 6 * T, y: 6 * T }] });
  expect(pad).toMatchObject({ type: 'launchPad', y: 12 * T, aim: { x: 0, y: -32 } });
  // M is still the minimap on the map.
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('level-bar')).toBeHidden();
  await page.keyboard.press('m');
  await expect(page.getByTestId('moving-toolbar')).toBeHidden();
  expect(await page.evaluate(() => (window as any).__omnia.view.toolId)).toBe('select');
});

test('stops are dragged, added from the dots and deleted', async ({ page }) => {
  await openHall(page, { moving: [{ mover: [[5.5, 10], [15.5, 10]] }] });
  // Its own box, off the middle.
  await click(page, 4.5, 10.1);
  await expect(page.getByTestId('terrain-selected')).toHaveText('1 mover');
  await dragTiles(page, [15.5, 10], [17.6, 6.2]);
  expect(stops((await elements(page))[0])).toEqual([[5.5, 10], [17.5, 6]]);
  // The dot in the middle of the leg.
  await dragTiles(page, [11.5, 8], [11.5, 3.1]);
  expect(stops((await elements(page))[0])).toEqual([[5.5, 10], [11.5, 3], [17.5, 6]]);
  await expect(page.getByTestId('stops-delete')).toBeVisible();
  // The dot past the end carries it on.
  const dot = await page.evaluate(() => {
    const { view, editor } = (window as any).__omnia;
    const e = editor.selectedPointed;
    const [a, b] = e.path.slice(-2);
    const long = Math.hypot(b.x - a.x, b.y - a.y);
    const [x, y] = [(b.x - a.x) / long, (b.y - a.y) / long];
    const far = Math.min(e.width / 2 / x, 1 / y) + 26 / view.camera.zoom;
    return [(b.x + x * far) / 8, (b.y + y * far) / 8];
  });
  await dragTiles(page, dot as [number, number], [24.5, 12]);
  expect(stops((await elements(page))[0])).toHaveLength(4);
  expect(stops((await elements(page))[0])[3]).toEqual([24.5, 12]);
  await page.keyboard.press('Delete');
  expect(stops((await elements(page))[0])).toHaveLength(3);
  expect(await depth(page)).toBe(4);
  // By its box, all of it moves.
  await page.keyboard.press('Escape');
  await dragTiles(page, [4.4, 10.1], [6.4, 11.1]);
  expect(stops((await elements(page))[0])).toEqual([[7.5, 11], [13.5, 4], [19.5, 7]]);
});

test('the inspector changes a mover, a trap door and a ball', async ({ page }) => {
  await openHall(page, { moving: [{ mover: [[5.5, 10], [12.5, 10], [12.5, 5]] }, { trapDoor: [20, 12, 2] }, { roller: [[26, 6]] }] });
  await click(page, 4.5, 10.1);
  await page.getByTestId('mover-goes-loop').click();
  await page.getByTestId('mover-body-block').click();
  await page.getByTestId('moving-width').fill('4');
  await page.getByTestId('moving-width').press('Enter');
  const mover = (await elements(page))[0];
  expect(mover).toMatchObject({ loop: true, height: T, width: 4 * T });
  // Its top left corner stayed where it was.
  expect(stops(mover)[0]).toEqual([6, 10.5]);
  await page.getByTestId('mover-goes-back').click();
  expect((await elements(page))[0].loop).toBeUndefined();
  await click(page, 21, 12.1);
  await page.getByTestId('trap-hinge-right').click();
  expect((await elements(page))[1]).toMatchObject({ hinge: 'right' });
  await page.getByTestId('canvas').focus();
  await page.keyboard.press('f');
  expect((await elements(page))[1]).toMatchObject({ hinge: 'left' });
  await click(page, 26, 6);
  await page.getByTestId('moving-width').fill('4');
  await page.getByTestId('moving-width').press('Enter');
  expect((await elements(page))[2]).toMatchObject({ size: 32, path: [{ x: 26 * T, y: 6 * T }] });
  expect(await depth(page)).toBe(7);
});

test('handles resize along the floor, and an arrow is aimed by its end', async ({ page }) => {
  await openHall(page, { moving: [{ trapDoor: [6, 12, 2] }, { launchPad: [20, 14], aim: [0, -6] }] });
  await click(page, 7, 12.1);
  await dragTiles(page, [8, 12], [11.2, 9]);
  expect((await elements(page))[0]).toMatchObject({ x: 6 * T, y: 12 * T, width: 5 * T });
  await click(page, 20.6, 13.8);
  await dragTiles(page, [20, 8], [25.1, 4.9]);
  expect((await elements(page))[1]).toMatchObject({ aim: { x: 5 * T, y: -9 * T } });
  await page.keyboard.press('f');
  expect((await elements(page))[1]).toMatchObject({ aim: { x: -5 * T, y: -9 * T } });
  // The arrow cannot be deleted by itself.
  await click(page, 15, 5);
  await page.keyboard.press('Delete');
  await expect(page.getByText('A launch pad needs its arrow')).toBeVisible();
  expect(await elements(page)).toHaveLength(2);
});

test('freehand puts things anywhere, and a path outside the room is flagged', async ({ page }) => {
  await openHall(page, { moving: [{ mover: [[4.5, 4], [40, 4]] }] });
  await expect(page.getByTestId('level-outside')).toContainText('1 piece is');
  await page.keyboard.press('m');
  await page.keyboard.press('Shift+G');
  await dragTiles(page, [8.3, 9.4], [14.7, 11.2]);
  const [a, b] = stops((await elements(page))[1]);
  expect(a![0]).toBeCloseTo(8.3, 0);
  expect(Number.isInteger(a![0] - 1.5)).toBe(false);
  expect(b![1]).toBeCloseTo(11.2, 0);
});

test('the map shows them as outlines where they start', async ({ page }) => {
  await openHall(page, { moving: [{ mover: [[5.5, 10], [15.5, 10]] }, { roller: [[20, 6], [26, 8]] }] });
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('level-bar')).toBeHidden();
  await settle(page);
  // The mover's line, at the place it starts.
  const yellow = await page.evaluate(async () => {
    const { view } = (window as any).__omnia;
    const { x, y, zoom } = { ...view.camera };
    view.setCamera({ x, y, zoom });
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const canvas = view.canvas as HTMLCanvasElement;
    const dpr = canvas.width / canvas.getBoundingClientRect().width;
    const px = (mx: number, my: number, h: number) => canvas.getContext('2d')!.getImageData(Math.round((mx - x) * zoom * dpr), Math.round((my - y) * zoom * dpr) - h, 1, h * 2).data;
    const has = (d: Uint8ClampedArray) => { for (let i = 0; i < d.length; i += 4) if (d[i]! > 140 && d[i + 1]! > 120 && d[i + 2]! < 110) return true; return false; };
    return [has(px(320 + 44, 320 + 80, 4)), has(px(320 + 120, 320 + 80, 4))];
  });
  expect(yellow).toEqual([true, false]);
});

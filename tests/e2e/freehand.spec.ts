import { expect, test, type Page } from '@playwright/test';
import { drag, hook, mapToPage, openApp } from '../support/app';
import { load, type Scene } from '../shots/scene';

const C = 32;
const T = 8;

/** A hall of 32 × 16 tiles at (10, 10), opened as a level. */
async function openHall(page: Page, terrain?: Scene['rooms'][number]['terrain']) {
  const errors = await openApp(page);
  const ids = await load(page, { rooms: [{ name: 'Hall', parts: [[10, 10, 8, 4]], terrain }] });
  await page.evaluate((id) => (window as any).__omnia.editor.setSelection([id]), ids.rooms.Hall!);
  await page.getByTestId('canvas').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('level-bar')).toBeVisible();
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  return errors;
}

/** A place in the hall, in tiles. */
const at = (page: Page, col: number, row: number) => mapToPage(page, 10 * C + col * T, 10 * C + row * T);

/** The level's contents with positions in tiles. */
const drawn = (page: Page): Promise<any[]> =>
  page.evaluate(() => {
    const n = (v: number) => Math.round((v / 8) * 100) / 100;
    const ring = (r: any[]) => r.map((p) => ({ x: n(p.x), y: n(p.y), smooth: !!p.smooth }));
    return ((window as any).__omnia.editor.doc.sheets[0].rooms[0].level?.elements ?? []).map((e: any) => ({
      type: e.type,
      ...(e.points && { points: ring(e.points), holes: (e.holes ?? []).map(ring) }),
      ...(e.rects && { rects: e.rects.map((r: any) => [n(r.x), n(r.y), n(r.width), n(r.height)]) }),
      ...(e.type === 'platform' && { x: n(e.x), y: n(e.y), width: n(e.width) }),
    }));
  });
const depth = (page: Page) => hook(page, (o) => o.editor.undoDepth);

/** Presses at the first place and moves through the others. */
async function stroke(page: Page, path: [number, number][], steps = 6) {
  const [first, ...rest] = path;
  const a = await at(page, ...first!);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  for (const q of rest) {
    const p = await at(page, ...q);
    await page.mouse.move(p.x, p.y, { steps });
  }
}
const circle = (cx: number, cy: number, r: number, n = 24): [number, number][] =>
  Array.from({ length: n + 1 }, (_, i) => [cx + r * Math.cos((i / n) * 2 * Math.PI), cy + r * Math.sin((i / n) * 2 * Math.PI)]);

test('the toggle: buttons and Shift+G switch how you draw, without an edit and without touching the map setting', async ({ page }) => {
  const errors = await openHall(page, { blocks: [[[0, 14, 32, 2]]] });
  const mode = () => hook(page, (o) => o.editor.doc.settings.grid.mode);
  const before = [await mode(), await depth(page), await drawn(page)];
  await expect(page.getByTestId('snap')).toHaveText('Snap: tile');
  await page.getByTestId('draw-mode').getByText('Freehand').click();
  await expect(page.getByTestId('snap')).toHaveText('Freehand');
  await expect(page.getByTestId('level-draw-mode').getByText('Freehand')).toHaveClass(/on/);
  await page.keyboard.press('Shift+G');
  await expect(page.getByTestId('snap')).toHaveText('Snap: tile');
  await page.keyboard.down('ControlOrMeta');
  await expect(page.getByTestId('snap')).toContainText('Freehand');
  await page.keyboard.up('ControlOrMeta');
  expect([await mode(), await depth(page), await drawn(page)]).toEqual(before);
  expect(errors).toEqual([]);
});

test('the bar follows a key pressed the moment the level opens', async ({ page }) => {
  await openApp(page);
  const ids = await load(page, { rooms: [{ name: 'Hall', parts: [[10, 10, 8, 4]] }] });
  await page.evaluate((id) => (window as any).__omnia.editor.setSelection([id]), ids.rooms.Hall!);
  await page.getByTestId('canvas').focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Shift+G');
  await expect(page.getByTestId('snap')).toHaveText('Freehand');
  await expect(page.getByTestId('draw-mode').getByText('Freehand')).toHaveClass(/on/);
});

test('ground by hand: a circle becomes a few rounded points, trimmed to the room, in one undo step', async ({ page }) => {
  const errors = await openHall(page);
  await page.keyboard.press('b');
  await page.keyboard.press('Shift+G');
  await stroke(page, circle(10, 8, 4));
  // Nothing is added until the pointer is let go.
  expect(await drawn(page)).toEqual([]);
  await page.mouse.up();
  const [disc] = await drawn(page);
  expect(disc.points.length).toBeLessThanOrEqual(8);
  expect(disc.points.every((p: any) => p.smooth)).toBe(true);
  expect(await depth(page)).toBe(1);
  await expect(page.getByTestId('terrain-selected')).toHaveText('1 shape');
  // Half over the floor of the room: only the inside is kept, and nothing is flagged.
  await stroke(page, circle(22, 16, 4));
  await page.mouse.up();
  const half = (await drawn(page))[1];
  expect(Math.max(...half.points.map((p: any) => p.y))).toBe(16);
  await expect(page.getByTestId('level-outside')).toHaveCount(0);
  // Wholly outside, and a plain click: nothing is added, and it says why.
  await stroke(page, circle(-6, 8, 2));
  await page.mouse.up();
  await expect(page.getByTestId('notice')).toContainText('outside the room');
  const p = await at(page, 16, 3);
  await page.mouse.click(p.x, p.y);
  await expect(page.getByTestId('notice')).toContainText('Draw round');
  // Esc abandons a stroke.
  await stroke(page, circle(10, 8, 2));
  await page.keyboard.press('Escape');
  await page.mouse.up();
  expect(await depth(page)).toBe(2);
  await page.keyboard.press('ControlOrMeta+z');
  await page.keyboard.press('ControlOrMeta+z');
  expect(await drawn(page)).toEqual([]);
  expect(errors).toEqual([]);
});

test('Freehand lets slopes, platforms, moves and resizes off the tiles; Mod swaps for one drag', async ({ page }) => {
  const errors = await openHall(page);
  const whole = (...v: number[]) => v.every((n) => Number.isInteger(n));
  await page.keyboard.press('Shift+G');
  await page.keyboard.press('s');
  await drag(page, await at(page, 2.4, 10.3), await at(page, 8.6, 5.4));
  await page.keyboard.press('p');
  await drag(page, await at(page, 12.3, 6.4), await at(page, 18.6, 7));
  let list = await drawn(page);
  expect(list[0].points.some((p: any) => whole(p.x, p.y))).toBe(false);
  expect(whole(list[1].x) || whole(list[1].y)).toBe(false);
  expect(list[1].width).toBeCloseTo(6.3, 0);
  await page.keyboard.down('ControlOrMeta');
  await drag(page, await at(page, 12.3, 10.4), await at(page, 18.6, 11));
  await page.keyboard.up('ControlOrMeta');
  list = await drawn(page);
  expect(list[2]).toEqual({ type: 'platform', x: 12, y: 10, width: 7 });
  await page.keyboard.press('v');
  await drag(page, await at(page, 15, 10.1), await at(page, 16.4, 12.6));
  list = await drawn(page);
  expect(whole(list[2].x) || whole(list[2].y)).toBe(false);
  // With Tiles on, moving it again brings it back to a tile line.
  await page.keyboard.press('Shift+G');
  await drag(page, await at(page, 16.4, 12.6), await at(page, 18, 13.2));
  list = await drawn(page);
  expect(whole(list[2].x, list[2].y)).toBe(true);
  expect(errors).toEqual([]);
});

test('the round eraser cuts blocks and slopes, leaves holes, and has a size; Shift cuts a box', async ({ page }) => {
  const errors = await openHall(page, { blocks: [[[0, 8, 12, 8]]], slopes: [[14, 8, 8, 8, 'se']], platforms: [[24, 6, 6]] });
  await page.keyboard.press('Shift+G');
  await page.keyboard.press('e');
  await expect(page.getByTestId('eraser-toolbar')).toContainText('2 tiles');
  const dab = await at(page, 6, 12);
  await page.mouse.click(dab.x, dab.y);
  let list = await drawn(page);
  expect(list[0].type).toBe('shape');
  expect(list[0].holes).toHaveLength(1);
  const xs = list[0].holes[0].map((p: any) => p.x);
  expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(2, 0);
  await page.getByTestId('eraser-size').fill('4');
  await expect(page.getByTestId('eraser-toolbar')).toContainText('4 tiles');
  // Down through the slope and along the platform.
  await stroke(page, [[19, 6], [19, 17]]);
  await page.mouse.up();
  await stroke(page, [[27, 6], [27.2, 6]]);
  await page.mouse.up();
  list = await drawn(page);
  expect(list.map((e) => e.type)).toEqual(['shape', 'shape', 'shape', 'platform', 'platform']);
  expect(await depth(page)).toBe(3);
  // A box cut, off the tiles.
  await page.keyboard.down('Shift');
  await drag(page, await at(page, -1, 7), await at(page, 3.4, 17));
  await page.keyboard.up('Shift');
  const left = Math.min(...(await drawn(page))[0].points.map((p: any) => p.x));
  expect(left).toBeGreaterThan(3);
  expect(left).toBeLessThan(4);
  for (let i = 0; i < 4; i++) await page.keyboard.press('ControlOrMeta+z');
  expect((await drawn(page))[0]).toEqual({ type: 'block', rects: [[0, 8, 12, 8]] });
  expect(errors).toEqual([]);
});

test('points turn rounded and sharp by double-click and from the inspector, and survive a reload', async ({ page }) => {
  const errors = await openHall(page, { shapes: [[[4, 14], [6, 6], [14, 6], [16, 14]]] });
  const body = await at(page, 10, 10);
  await page.mouse.click(body.x, body.y);
  const p = await at(page, 6, 6);
  await page.mouse.dblclick(p.x, p.y);
  const smooth = async () => (await drawn(page))[0].points.map((q: any) => q.smooth);
  expect(await smooth()).toEqual([false, true, false, false]);
  await expect(page.getByTestId('points-round')).toBeDisabled();
  expect(await depth(page)).toBe(1);
  await page.waitForTimeout(450); // so the next press is not part of the same double-click
  await page.mouse.dblclick(p.x, p.y);
  expect(await smooth()).toEqual([false, false, false, false]);
  await page.keyboard.press('Escape'); // let go of the point
  await page.getByTestId('points-round').click();
  expect(await smooth()).toEqual([true, true, true, true]);
  await page.waitForTimeout(1300); // autosave
  await page.reload();
  await page.waitForFunction(() => !!(window as any).__omnia?.editor);
  await expect.poll(smooth).toEqual([true, true, true, true]);
  expect(errors).toEqual([]);
});

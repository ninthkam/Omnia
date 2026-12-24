import { expect, test, type Page } from '@playwright/test';
import { drag, hook, mapToPage, openApp } from '../support/app';
import { load, type Scene } from '../shots/scene';

const C = 32;
const T = 8;

/** Two rooms side by side: a hall of 32 × 16 tiles at (10, 10) and a cave of 20 × 16. */
const scene = (terrain?: Scene['rooms'][number]['terrain']): Scene => ({
  rooms: [
    { name: 'Hall', parts: [[10, 10, 8, 4]], terrain },
    { name: 'Cave', parts: [[18, 10, 5, 4]] },
  ],
});

async function openHall(page: Page, terrain?: Scene['rooms'][number]['terrain']) {
  const errors = await openApp(page);
  const ids = await load(page, scene(terrain));
  await openLevel(page, ids.rooms.Hall!);
  return { errors, ids: ids.rooms };
}

async function openLevel(page: Page, id: string) {
  await page.evaluate((id) => (window as any).__omnia.editor.setSelection([id]), id);
  await page.getByTestId('canvas').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('level-bar')).toBeVisible();
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}

/** Middle of a tile, and a crossing of tile lines, in the hall. */
const tile = (page: Page, col: number, row: number) => mapToPage(page, 10 * C + (col + 0.5) * T, 10 * C + (row + 0.5) * T);
const corner = (page: Page, col: number, row: number) => mapToPage(page, 10 * C + col * T + 1, 10 * C + row * T + 1);

/** What is drawn in a room, in tiles, without ids. */
const drawn = (page: Page, room = 0): Promise<unknown[]> =>
  page.evaluate((room) => {
    const level = (window as any).__omnia.editor.doc.sheets[0].rooms[room].level;
    const n = (v: number) => Math.round((v / 8) * 1000) / 1000;
    // Right-angled slopes read as their box and solid corner; other shapes as their points.
    const shape = (e: any) => {
      const xs = e.points.map((p: any) => n(p.x));
      const ys = e.points.map((p: any) => n(p.y));
      const [x, y, w, h] = [Math.min(...xs), Math.min(...ys), Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)];
      const corner = e.points.findIndex((_: any, i: number) => xs.filter((v: number) => v === xs[i]).length === 2 && ys.filter((v: number) => v === ys[i]).length === 2);
      if (e.points.length !== 3 || corner < 0) return ['shape', ...e.points.map((p: any) => [n(p.x), n(p.y)])];
      return ['slope', x, y, w, h, (ys[corner] === y ? 'n' : 's') + (xs[corner] === x ? 'w' : 'e')];
    };
    return (level?.elements ?? []).map((e: any) =>
      e.type === 'block' ? ['block', ...e.rects.map((r: any) => [n(r.x), n(r.y), n(r.width), n(r.height)])] : e.type === 'shape' ? shape(e) : [e.type, n(e.x), n(e.y), n(e.width)],
    );
  }, room);
const depth = (page: Page) => hook(page, (o) => o.editor.undoDepth);

test('blocks: a click is one tile, a drag a box trimmed to the room, Shift+drag paints; each is one undo step', async ({ page }) => {
  const { errors } = await openHall(page);
  await page.keyboard.press('b');
  await expect(page.getByTestId('tool-block')).toHaveAttribute('aria-pressed', 'true');
  const at = await tile(page, 3, 2);
  await page.mouse.click(at.x, at.y);
  expect(await drawn(page)).toEqual([['block', [3, 2, 1, 1]]]);
  await drag(page, await tile(page, 0, 14), await tile(page, 36, 20));
  expect((await drawn(page))[1]).toEqual(['block', [0, 14, 32, 2]]);
  await expect(page.getByTestId('selected')).toHaveText('1 piece selected');
  await page.keyboard.down('Shift');
  const p = await tile(page, 10, 5);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  for (const [c, r] of [[13, 5], [13, 8]] as const) {
    const q = await tile(page, c, r);
    await page.mouse.move(q.x, q.y, { steps: 6 });
  }
  await page.mouse.up();
  await page.keyboard.up('Shift');
  expect((await drawn(page))[2]).toEqual(['block', [10, 5, 4, 1], [13, 6, 1, 3]]);
  expect(await depth(page)).toBe(3);
  await page.keyboard.press('ControlOrMeta+z');
  expect(await drawn(page)).toHaveLength(2);
  expect(errors).toEqual([]);
});

test('Esc abandons a stroke, then puts the tool down, clears the selection and leaves', async ({ page }) => {
  await openHall(page, { blocks: [[[0, 14, 8, 2]]] });
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('b');
  const [a, b] = [await tile(page, 3, 2), await tile(page, 9, 6)];
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 3 });
  await page.keyboard.press('Escape');
  await page.mouse.up();
  expect(await drawn(page)).toHaveLength(1);
  expect(await depth(page)).toBe(0);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('tool-select')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('selected')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('selected')).toHaveCount(0);
  await expect(page.getByTestId('level-bar')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('level-bar')).toHaveCount(0);
});

test('slopes: drawn from bottom to top at any size; F flips while drawing and when selected', async ({ page }) => {
  await openHall(page);
  await page.keyboard.press('s');
  await expect(page.getByTestId('slope-floor')).toHaveAttribute('aria-checked', 'true');
  await drag(page, await corner(page, 4, 14), await corner(page, 11, 10));
  await drag(page, await corner(page, 20, 14), await corner(page, 16, 12));
  expect(await drawn(page)).toEqual([['slope', 4, 10, 7, 4, 'se'], ['slope', 16, 12, 4, 2, 'sw']]);
  const [a, b] = [await corner(page, 22, 5), await corner(page, 26, 0)];
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 3 });
  await page.keyboard.press('f');
  await page.mouse.up();
  expect((await drawn(page))[2]).toEqual(['slope', 22, 0, 4, 5, 'nw']);
  await expect(page.getByTestId('slope-ceiling')).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('v');
  await page.keyboard.press('f');
  expect((await drawn(page))[2]).toEqual(['slope', 22, 0, 4, 5, 'se']);
  await page.getByTestId('terrain-flip').click();
  expect((await drawn(page))[2]).toEqual(['slope', 22, 0, 4, 5, 'nw']);
});

test('platforms run along a tile line; the eraser splits them, and cuts blocks and slopes', async ({ page }) => {
  await openHall(page, { blocks: [[[0, 12, 20, 4]]], slopes: [[24, 10, 4, 4, 'se']] });
  await page.keyboard.press('p');
  await drag(page, await corner(page, 4, 6), await tile(page, 13, 8));
  expect((await drawn(page))[2]).toEqual(['platform', 4, 6, 10]);
  await page.keyboard.press('e');
  // Straight down through the platform and the block.
  await drag(page, await tile(page, 8, 5), await tile(page, 8, 15));
  expect(await drawn(page)).toEqual([['block', [0, 12, 8, 4]], ['block', [9, 12, 11, 4]], ['slope', 24, 10, 4, 4, 'se'], ['platform', 4, 6, 4], ['platform', 9, 6, 5]]);
  await page.keyboard.down('Shift');
  await drag(page, await tile(page, 14, 13), await tile(page, 27, 14));
  await page.keyboard.up('Shift');
  expect(await drawn(page)).toEqual([['block', [0, 12, 8, 4]], ['block', [9, 12, 11, 1], [9, 13, 5, 2], [9, 15, 11, 1]], ['slope', 25, 10, 3, 3, 'se'], ['platform', 4, 6, 4], ['platform', 9, 6, 5]]);
  expect(await depth(page)).toBe(3);
});

test('select: move, copy by Alt+drag, resize, box-select, nudge and delete', async ({ page }) => {
  await openHall(page, { blocks: [[[2, 10, 6, 3]]], platforms: [[14, 6, 6]] });
  await drag(page, await tile(page, 4, 11), await tile(page, 6, 12));
  expect((await drawn(page))[0]).toEqual(['block', [4, 11, 6, 3]]);
  await page.keyboard.down('Alt');
  await drag(page, await tile(page, 5, 12), await tile(page, 21, 12));
  await page.keyboard.up('Alt');
  expect(await drawn(page)).toEqual([['block', [4, 11, 6, 3]], ['platform', 14, 6, 6], ['block', [20, 11, 6, 3]]]);
  // The copy is selected: drag its top-left handle.
  await drag(page, await mapToPage(page, 10 * C + 20 * T, 10 * C + 11 * T), await corner(page, 18, 9));
  expect((await drawn(page))[2]).toEqual(['block', [18, 9, 8, 5]]);
  // Platforms are picked on their surface and resized by their ends only.
  const on = await mapToPage(page, 10 * C + 16 * T, 10 * C + 6 * T + 1);
  await page.mouse.click(on.x, on.y);
  await expect(page.getByTestId('terrain-selected')).toHaveText('1 platform');
  await drag(page, await mapToPage(page, 10 * C + 20 * T, 10 * C + 6 * T), await corner(page, 25, 9));
  expect((await drawn(page))[1]).toEqual(['platform', 14, 6, 11]);
  await drag(page, await tile(page, 1, 5), await tile(page, 15, 14));
  await expect(page.getByTestId('terrain-selected')).toHaveText('1 block, 1 platform');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Shift+ArrowRight');
  expect((await drawn(page)).slice(0, 2)).toEqual([['block', [8, 10, 6, 3]], ['platform', 18, 5, 11]]);
  await page.keyboard.press('Delete');
  expect(await drawn(page)).toEqual([['block', [18, 9, 8, 5]]]);
});

test('copy and paste between levels; rooms and terrain each paste only where they belong', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const { ids } = await openHall(page, { blocks: [[[2, 10, 6, 3]]], slopes: [[8, 10, 3, 3, 'sw']] });
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('ControlOrMeta+x');
  expect(await drawn(page)).toEqual([]);
  await page.keyboard.press('ControlOrMeta+v');
  expect(await drawn(page)).toEqual([['block', [2, 10, 6, 3]], ['slope', 8, 10, 3, 3, 'sw']]);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.keyboard.press('ControlOrMeta+v');
  await expect(page.getByTestId('notice')).toContainText('copied in a level');
  expect(await hook(page, (o) => o.editor.doc.sheets[0].rooms.length)).toBe(2);
  await openLevel(page, ids.Cave!);
  await page.keyboard.press('ControlOrMeta+v');
  expect(await drawn(page, 1)).toHaveLength(2);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.keyboard.press('ControlOrMeta+c'); // the room
  await page.keyboard.press('Enter');
  await page.keyboard.press('ControlOrMeta+v');
  await expect(page.getByTestId('notice')).toContainText('on the map');
  expect(await drawn(page, 1)).toHaveLength(2);
});

test('terrain left outside a smaller room is hatched, counted and selectable', async ({ page }) => {
  const { ids, errors } = await openHall(page, { blocks: [[[0, 12, 32, 4]], [[0, 0, 4, 2]]] });
  await expect(page.getByTestId('level-outside')).toHaveCount(0);
  await page.evaluate(async (id) => {
    const { editor } = (window as any).__omnia;
    const path = '/src/commands/parts.ts';
    const { setPartRect } = await import(/* @vite-ignore */ path);
    const part = editor.index.room(id).parts[0];
    editor.dispatch(setPartRect(editor.doc, editor.activeSheetId, id, part.id, { ...part, width: 5 * 32 }));
  }, ids.Hall!);
  await expect(page.getByTestId('level-outside')).toContainText('1 piece is');
  await page.getByTestId('level-outside-select').click();
  await expect(page.getByTestId('terrain-selected')).toHaveText('1 block');
  expect(await drawn(page)).toHaveLength(2);
  expect(errors).toEqual([]);
});

test('terrain survives a reload, and the map’s tool comes back after a level', async ({ page }) => {
  await openApp(page);
  const ids = await load(page, scene());
  await page.keyboard.press('d');
  await openLevel(page, ids.rooms.Hall!);
  await expect(page.getByTestId('tool-select')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('b');
  await drag(page, await tile(page, 0, 14), await tile(page, 31, 15));
  await page.getByTestId('level-back').click();
  await expect(page.getByTestId('tool-door')).toHaveAttribute('aria-pressed', 'true');
  await page.evaluate(() => (window as any).__omnia.autosaver.flush());
  await page.reload();
  await page.waitForFunction(() => (window as any).__omnia?.view);
  expect(await drawn(page)).toEqual([['block', [0, 14, 32, 2]]]);
});

test('a slope is reshaped by its points: drag, add on a dot, remove, off the grid with Mod', async ({ page }) => {
  // A slope with its points at (4, 14), (12, 14) and (12, 8), on a floor.
  const { errors } = await openHall(page, { blocks: [[[0, 14, 32, 2]]], shapes: [[[4, 14], [12, 8], [12, 14]]] });
  const at = (col: number, row: number) => mapToPage(page, 10 * C + col * T, 10 * C + row * T);
  const body = await at(11, 12);
  await page.mouse.click(body.x, body.y);
  await expect(page.getByTestId('terrain-selected')).toHaveText('1 slope');
  // Drag the top point.
  await drag(page, await at(12, 8), await corner(page, 10, 6));
  expect((await drawn(page))[1]).toEqual(['shape', [4, 14], [10, 6], [12, 14]]);
  // Drag the dot between the first two points: a new point.
  await drag(page, await at(7, 10), await corner(page, 5, 7));
  expect((await drawn(page))[1]).toEqual(['shape', [4, 14], [5, 7], [10, 6], [12, 14]]);
  await expect(page.getByTestId('terrain-selected')).toHaveText('1 shape');
  // The new point is selected; Delete takes it away again.
  await page.keyboard.press('Delete');
  expect((await drawn(page))[1]).toEqual(['shape', [4, 14], [10, 6], [12, 14]]);
  // A shape keeps three points.
  const top = await at(10, 6);
  await page.mouse.click(top.x, top.y);
  await expect(page.getByTestId('points-delete')).toBeDisabled();
  await page.keyboard.press('Delete');
  await expect(page.getByTestId('notice')).toContainText('three points');
  // With Mod, a point goes anywhere.
  await page.keyboard.down('ControlOrMeta');
  await drag(page, top, await at(9.4, 6.3));
  await page.keyboard.up('ControlOrMeta');
  const [x, y] = ((await drawn(page))[1] as [string, ...number[][]])[2]!;
  expect(Number.isInteger(x) || Number.isInteger(y)).toBe(false);
  expect(Math.abs(x! - 9.4)).toBeLessThan(0.2);
  expect(await depth(page)).toBe(4);
  for (let i = 0; i < 4; i++) await page.keyboard.press('ControlOrMeta+z');
  expect((await drawn(page))[1]).toEqual(['slope', 4, 8, 8, 6, 'se']);
  expect(errors).toEqual([]);
});

test('several points move together, and a point stops before its shape would cross itself', async ({ page }) => {
  await openHall(page, { shapes: [[[4, 12], [6, 6], [14, 6], [16, 12]]] });
  const at = (col: number, row: number) => mapToPage(page, 10 * C + col * T, 10 * C + row * T);
  const click = async (col: number, row: number) => {
    const p = await at(col, row);
    await page.mouse.click(p.x, p.y);
  };
  await click(10, 9);
  await click(6, 6);
  await page.keyboard.down('Shift');
  await click(14, 6);
  await page.keyboard.up('Shift');
  await expect(page.getByTestId('points-delete')).toHaveText('Delete 2 points');
  await drag(page, await at(6, 6), await corner(page, 7, 3));
  expect(await drawn(page)).toEqual([['shape', [4, 12], [7, 3], [15, 3], [16, 12]]]);
  await page.keyboard.press('ArrowDown');
  expect(await drawn(page)).toEqual([['shape', [4, 12], [7, 4], [15, 4], [16, 12]]]);
  // One point, dragged down through the bottom edge: it stays at the last good spot.
  await click(10, 9);
  await page.keyboard.press('Escape');
  await click(10, 9);
  const from = await at(7, 4);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  const to = await at(10, 15);
  await page.mouse.move(to.x, to.y, { steps: 40 });
  await page.mouse.up();
  const points = ((await drawn(page))[0] as [string, ...number[][]]).slice(1) as number[][];
  expect(points[1]![1]).toBeLessThan(12);
  expect(points[1]![1]).toBeGreaterThan(9);
  // Escape during a drag puts the point back.
  const before = await drawn(page);
  const corner16 = await at(16, 12);
  await page.mouse.move(corner16.x, corner16.y);
  await page.mouse.down();
  await page.mouse.move(corner16.x + 60, corner16.y - 20, { steps: 4 });
  await page.keyboard.press('Escape');
  await page.mouse.up();
  expect(await drawn(page)).toEqual(before);
});

test('Edit points turns a block into a shape; a block with a hole says why it cannot', async ({ page }) => {
  await openHall(page, { blocks: [[[2, 10, 6, 4]], [[12, 4, 6, 1], [12, 5, 1, 3], [17, 5, 1, 3], [12, 8, 6, 1]]] });
  const a = await tile(page, 4, 12);
  await page.mouse.click(a.x, a.y);
  await page.getByTestId('block-points').click();
  await expect(page.getByTestId('points-hint')).toBeVisible();
  await drag(page, await mapToPage(page, 10 * C + 2 * T, 10 * C + 10 * T), await corner(page, 4, 9));
  const [kind, ...points] = (await drawn(page))[0] as [string, ...number[][]];
  expect(kind).toBe('shape');
  expect(points).toHaveLength(4);
  expect(points).toContainEqual([4, 9]);
  const b = await tile(page, 14, 4);
  await page.mouse.click(b.x, b.y);
  await expect(page.getByTestId('block-points')).toBeDisabled();
});

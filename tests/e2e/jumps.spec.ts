import { expect, test, type Page } from '@playwright/test';
import { type Scene } from '../shots/scene';
import { openRoomLevel, until } from '../support/play';

type Arcs = NonNullable<NonNullable<Scene['rooms'][number]['terrain']>['arcs']>;
/** Two gaps with spikes: 8 tiles, which can be jumped, and 14, which cannot yet. */
const scene = (arcs: Arcs = []): Scene => ({
  rooms: [
    {
      name: 'Bridge',
      color: '#5ad1ff',
      parts: [[10, 10, 16, 5]],
      terrain: { blocks: [[[0, 14, 15, 6]], [[23, 14, 11, 6]], [[48, 14, 16, 6]]], surfaces: [['kill', 15, 19, 8, 1], ['kill', 34, 19, 14, 1]], figures: [[12, 14]], arcs },
    },
  ],
});
const SHORT: Arcs[number] = [[15, 14], [19, 10.5], [23, 14]];
const LONG: Arcs[number] = [[34, 14], [41, 9], [48, 14]];

const doc = (page: Page) => page.evaluate(() => JSON.stringify([(window as any).__omnia.editor.doc, (window as any).__omnia.editor.undoDepth]));
/** The trails of the first room: whether each ends in a death. */
const trails = (page: Page) =>
  page.evaluate(() => {
    const { editor, view } = (window as any).__omnia;
    return view.play.trails?.rooms.get(editor.activeSheet.rooms[0].id)?.map((a: any) => a.died) ?? null;
  });
const settled = (page: Page) => page.waitForFunction(() => !(window as any).__omnia.view.jumps.busy);
const point = (page: Page, x: number, y: number) =>
  page.evaluate(
    ([x, y]) => {
      const { view } = (window as any).__omnia;
      const f = view.levelFrame();
      const r = view.canvas.getBoundingClientRect();
      return { x: r.x + (f.origin.x + x! * f.tile - view.camera.x) * view.camera.zoom, y: r.y + (f.origin.y + y! * f.tile - view.camera.y) * view.camera.zoom };
    },
    [x, y],
  );
/** What came of every arc, in the order they were drawn. */
const results = async (page: Page): Promise<(string | null)[]> => {
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await settled(page);
  return page.evaluate(() => {
    const { editor, view } = (window as any).__omnia;
    return editor.levelContents.filter((e: any) => e.type === 'arc').map((e: any) => view.jumps.shown(e)?.kind ?? null);
  });
};

test('attempts leave trails that stay after Stop until X, and change nothing', async ({ page }) => {
  const errors = await openRoomLevel(page, scene(), 'Bridge');
  const before = await doc(page);
  await page.keyboard.press('Enter');
  await page.keyboard.down('ArrowRight');
  await until(page, 's.deaths === 1');
  // On its way again after coming back.
  await until(page, 's.deaths === 1 && c.x < 14 && c.x > 12.5');
  await page.keyboard.up('ArrowRight');
  await page.keyboard.press('Escape');
  expect(await trails(page)).toEqual([true, false]);
  await expect(page.getByTestId('status')).toContainText('X clears');
  await expect(page.getByTestId('level-trails')).toBeVisible();
  const canvas = page.getByTestId('canvas');
  const cross = await point(page, 17, 17);
  const pixels = async () => (await page.screenshot({ clip: { x: cross.x - 30, y: cross.y - 60, width: 60, height: 80 } })).toString('base64');
  const shown = await pixels();
  await canvas.focus();
  await page.keyboard.press('h');
  await page.waitForTimeout(100);
  const hidden = await pixels();
  expect(hidden).not.toBe(shown);
  await page.keyboard.press('h');
  await page.keyboard.press('x');
  expect(await trails(page)).toBeNull();
  await expect(page.getByTestId('level-trails')).toHaveCount(0);
  await page.waitForTimeout(100);
  expect(await pixels()).toBe(hidden);
  expect(await doc(page)).toBe(before);
  // Playing again starts afresh, and leaving the level keeps them.
  await page.keyboard.press('Enter');
  await page.keyboard.down('ArrowLeft');
  await until(page, 'c.x < 11');
  await page.keyboard.up('ArrowLeft');
  await page.keyboard.press('Escape');
  expect(await trails(page)).toEqual([false]);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('level-bar')).toHaveCount(0);
  expect(await trails(page)).toEqual([false]);
  expect(errors).toEqual([]);
});

test('arcs say whether the jump can be made, and follow the ground and the character', async ({ page }) => {
  const errors = await openRoomLevel(page, scene([SHORT, LONG]), 'Bridge');
  const before = await doc(page);
  expect(await results(page)).toEqual(['yes', 'needs']);
  expect(await doc(page)).toBe(before);
  const top = await point(page, 41, 9);
  await page.mouse.click(top.x, top.y);
  await expect(page.getByTestId('arc-check')).toContainText('Needs Double jump');
  // With the ability, it can.
  await page.keyboard.press('k');
  await page.getByTestId('ability-doubleJump').check();
  expect(await results(page)).toEqual(['yes', 'yes']);
  await page.getByTestId('canvas').focus();
  await page.keyboard.press('k');
  await expect(page.getByTestId('arc-check')).toHaveText(/Possible/);
  await page.keyboard.press('ControlOrMeta+z');
  expect(await results(page)).toEqual(['yes', 'needs']);
  // A wall in the short gap is in the way, until it is undone.
  const wall = () =>
    page.evaluate(() => {
      const { editor } = (window as any).__omnia;
      const [sheet] = editor.doc.sheets;
      const block = { id: 'wall', type: 'block', rects: [{ x: 19 * 8, y: 0, width: 8, height: 160 }] };
      const rooms = sheet.rooms.map((r: any) => ({ ...r, level: { ...r.level, elements: [...r.level.elements, block] } }));
      editor.replaceDocument({ ...editor.doc, sheets: [{ ...sheet, rooms }] });
      editor.openLevel(rooms[0].id);
    });
  await wall();
  expect((await results(page))[0]).not.toBe('yes');
  expect(errors).toEqual([]);
});

test('drawing an arc shows where the character could land', async ({ page }) => {
  const errors = await openRoomLevel(page, scene(), 'Bridge');
  await page.keyboard.press('j');
  const [a, b] = [await point(page, 23, 14), await point(page, 15, 14)];
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 5 });
  await page.waitForTimeout(50);
  await settled(page);
  const lands = await page.evaluate(() => [...(window as any).__omnia.view.jumps.reach.lands.values()].map((p: any) => p.x));
  expect(Math.min(...lands)).toBeLessThan(14.5);
  expect(Math.max(...lands)).toBeGreaterThan(26);
  expect(Math.max(...lands)).toBeLessThan(35);
  await page.mouse.up();
  await page.waitForTimeout(100);
  expect(await page.evaluate(() => (window as any).__omnia.view.jumps.reach)).toBeNull();
  expect(await results(page)).toEqual(['yes']);
  await expect(page.getByTestId('arc-check')).toHaveAttribute('data-state', 'yes');
  expect(errors).toEqual([]);
});

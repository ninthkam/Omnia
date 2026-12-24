import { expect, test, type Page } from '@playwright/test';
import { hook, mapToPage, openApp } from '../support/app';
import { load, place } from '../shots/scene';

const settle = (page: Page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
const levelsDrawn = async (page: Page): Promise<number> => {
  await settle(page);
  return page.evaluate(() => (window as any).__omnia.view.lastRender.levelsDrawn);
};

/** The colour on the map at a point (in map units). */
async function colourAt(page: Page, x: number, y: number): Promise<string> {
  await settle(page);
  return page.evaluate(
    ([x, y]) => {
      const { view } = (window as any).__omnia;
      const c = view.canvas as HTMLCanvasElement;
      const k = c.width / c.getBoundingClientRect().width;
      const d = c.getContext('2d')!.getImageData(Math.round((x! - view.camera.x) * view.camera.zoom * k), Math.round((y! - view.camera.y) * view.camera.zoom * k), 1, 1).data;
      return [d[0], d[1], d[2]].join(',');
    },
    [x, y],
  );
}

/** Whether two colours are the same to the eye: see-through fills can round one step apart. */
const same = (a: string, b: string) => a.split(',').every((v, i) => Math.abs(Number(v) - Number(b.split(',')[i])) <= 2);

async function openMap(page: Page) {
  const errors = await openApp(page, { minimap: false });
  const ids = await load(page, {
    rooms: [
      { name: 'Hall', parts: [[10, 10, 8, 4]], color: '#5ad1ff', terrain: { blocks: [[[0, 12, 32, 4]]], platforms: [[4, 6, 6]] } },
      { name: 'Cave', parts: [[20, 10, 5, 4]], color: '#5ad1ff' },
    ],
  });
  await page.evaluate(() => (window as any).__omnia.editor.setSelection([]));
  await place(page, 17, 12, 640, 400, 1);
  await page.getByTestId('canvas').focus();
  return { errors, ids: ids.rooms };
}

// A spot on Hall's floor, and one in Hall's empty air, both clear of the grid.
const FLOOR = [13.4 * 32, 13.4 * 32] as const;
const AIR = [13.4 * 32, 10.4 * 32] as const;

test('levels show inside their rooms; Shift+L, the toolbar and Settings hide them, and the choice is remembered', async ({ page }) => {
  const { errors } = await openMap(page);
  expect(await levelsDrawn(page)).toBe(1);
  expect(same(await colourAt(page, ...FLOOR), await colourAt(page, ...AIR))).toBe(false);
  await expect(page.getByTestId('levels-toggle')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Shift+L');
  expect(await levelsDrawn(page)).toBe(0);
  expect(same(await colourAt(page, ...FLOOR), await colourAt(page, ...AIR))).toBe(true);
  await expect(page.getByTestId('levels-toggle')).toHaveAttribute('aria-pressed', 'false');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('omnia.prefs.v1')!).showLevels)).toBe(false);
  await page.getByTestId('levels-toggle').click();
  expect(await levelsDrawn(page)).toBe(1);
  // It is a way of looking at the map, not an edit.
  expect(await hook(page, (o) => o.editor.undoDepth)).toBe(0);
  expect(errors).toEqual([]);
});

test('terrain moves with its room, during the drag and after, and undo brings it back', async ({ page }) => {
  await openMap(page);
  const floor = await colourAt(page, ...FLOOR);
  const air = await colourAt(page, ...AIR);
  // Down by 2 cells: the floor's old place becomes air.
  const from = await mapToPage(page, ...AIR);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x, from.y + 30, { steps: 3 });
  await page.mouse.move(from.x, from.y + 64, { steps: 3 });
  expect(same(await colourAt(page, FLOOR[0], FLOOR[1] + 64), floor)).toBe(true);
  await page.mouse.up();
  await page.evaluate(() => (window as any).__omnia.editor.setSelection([]));
  expect(same(await colourAt(page, FLOOR[0], FLOOR[1] + 64), floor)).toBe(true);
  expect(same(await colourAt(page, ...FLOOR), air)).toBe(true);
  await page.keyboard.press('ControlOrMeta+z');
  await page.evaluate(() => (window as any).__omnia.editor.setSelection([]));
  expect(same(await colourAt(page, ...FLOOR), floor)).toBe(true);
});

test('terrain is only for looking at on the map: a click on it picks the room, and Enter opens the level', async ({ page }) => {
  const { ids } = await openMap(page);
  const at = await mapToPage(page, ...FLOOR);
  await page.mouse.click(at.x, at.y);
  expect(await hook(page, (o) => [...o.editor.selection])).toEqual([ids.Hall]);
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('level-bar')).toBeVisible();
  // Inside a level the key does nothing.
  await page.keyboard.press('Shift+L');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('level-bar')).toBeHidden();
  expect(await levelsDrawn(page)).toBe(1);
});

test('levels follow their layer: hidden with it, and fainter when it is', async ({ page }) => {
  await openMap(page);
  const floor = await colourAt(page, ...FLOOR);
  const setLayer = (patch: object) =>
    page.evaluate((patch) => {
      const { editor } = (window as any).__omnia;
      const s = editor.doc.sheets[0];
      editor.replaceDocument({ ...editor.doc, sheets: [{ ...s, layers: s.layers.map((l: any) => (l.name === 'Rooms' ? { ...l, ...patch } : l)) }] });
    }, patch);
  await setLayer({ opacity: 0.4 });
  await place(page, 17, 12, 640, 400, 1);
  expect(await levelsDrawn(page)).toBe(1);
  expect(same(await colourAt(page, ...FLOOR), floor)).toBe(false);
  await setLayer({ visible: false });
  await place(page, 17, 12, 640, 400, 1);
  expect(await levelsDrawn(page)).toBe(0);
});

test('terrain left outside a smaller room is not drawn on the map', async ({ page }) => {
  await openMap(page);
  const outside = [17.4 * 32, 13.4 * 32] as const;
  await page.evaluate(() => {
    const { editor } = (window as any).__omnia;
    const s = editor.doc.sheets[0];
    editor.replaceDocument({ ...editor.doc, sheets: [{ ...s, rooms: s.rooms.map((r: any) => (r.name === 'Hall' ? { ...r, parts: [{ ...r.parts[0], width: 6 * 32 }] } : r)) }] });
  });
  await place(page, 17, 12, 640, 400, 1);
  expect(await levelsDrawn(page)).toBe(1);
  expect(same(await colourAt(page, ...outside), await colourAt(page, 17.4 * 32, 11.4 * 32))).toBe(true);
  expect(same(await colourAt(page, ...FLOOR), await colourAt(page, ...AIR))).toBe(false);
});

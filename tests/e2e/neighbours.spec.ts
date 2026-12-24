import { expect, test, type Page } from '@playwright/test';
import { drag, mapToPage, openApp } from '../support/app';
import { fakePickers, fileNames, fileText, pngInfo } from '../support/exports';
import { givePhoto } from '../support/pictures';
import { canvasBox, load, place, type Scene } from '../shots/scene';

const C = 32;
const T = 8;
const settle = (page: Page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
const editor = <R>(page: Page, fn: (e: any) => R): Promise<R> => page.evaluate(`(${fn})(window.__omnia.editor)`) as Promise<R>;
const docText = (page: Page) => editor(page, (e) => JSON.stringify(e.doc));
const openRoom = (page: Page) => editor(page, (e) => e.doc.sheets[0].rooms.find((r: any) => r.id === e.levelRoomId)?.name ?? null);
const camera = (page: Page) => page.evaluate(() => (window as any).__omnia.view.camera);
const at = (page: Page, cx: number, cy: number) => mapToPage(page, cx * C, cy * C);

/** Hall in the middle with one of everything, East next door (its floor full of ground), and Attic touching it without a door. */
const SCENE: Scene = {
  requirements: [{ name: 'Moss Key', color: '#ffd166', kind: 'key' }],
  rooms: [
    {
      name: 'Hall',
      color: '#5ad1ff',
      parts: [[10, 10, 8, 6]],
      terrain: {
        blocks: [[[0, 20, 10, 4]], [[20, 20, 12, 4]]],
        shapes: [[[0, 0], [12, 0], [10, 3, 1], [5, 4, 1], [0, 3]]],
        surfaces: [['water', 10, 21, 10, 3, 'e'], ['kill', 28, 6, 3, 1], ['breakable', 2, 8, 4, 3], ['crumbling', 8, 9, 3, 2], ['bumper', 26, 14, 3, 1]],
        platforms: [[12, 16, 4], [18, 13, 4, 'crumbling'], [18, 10, 4, 'breakable']],
        items: [['enemy', 24, 19], ['key', 29, 19, 'Key', 'Moss Key']],
        moving: [{ mover: [[14, 6], [20, 6]], size: [3, 1] }, { roller: [[22, 18], [27, 18]], size: 2 }, { trapDoor: [4, 14, 3] }, { launchPad: [30, 20], aim: [0, -8] }],
        figures: [[4, 20]],
        arcs: [[[9, 20], [15, 12], [21, 20]]],
        routes: [{ points: [[1, 19], [9, 18, 1], [21, 18]], beats: [[1.5, 'Jump']] }],
        callouts: [[15, 21, 20, 2, 'Calm water']],
        triggers: [['lever', 6, 19], ['area', 22, 15, 4, 4]],
        zones: [['fixed', 0, 0, 32, 24, 'All']],
        wires: [['trigger:0', 'mover:0', 'moves it']],
      },
    },
    { name: 'East', color: '#7cf29c', parts: [[18, 10, 6, 8]], terrain: { blocks: [[[4, 16, 20, 16]]] } },
    { name: 'Attic', color: '#b48cff', parts: [[10, 6, 8, 4]], terrain: { blocks: [[[0, 8, 32, 8]]] } },
  ],
  doors: [{ room: 'Hall', side: 'e', offset: 1, width: 2 }],
};

async function openHall(page: Page) {
  const errors = await openApp(page, { minimap: false });
  const ids = await load(page, SCENE);
  await page.evaluate((id) => (window as any).__omnia.editor.setSelection([id]), ids.rooms.Hall!);
  await page.getByTestId('canvas').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('level-bar')).toBeVisible();
  await settle(page);
  return errors;
}

/** The colour on screen at a place on the map. */
async function colour(page: Page, cx: number, cy: number): Promise<number[]> {
  await settle(page);
  return page.evaluate(([x, y]) => {
    const { view } = (window as any).__omnia;
    const { camera } = view;
    const k = window.devicePixelRatio;
    return [...view.canvas.getContext('2d').getImageData(Math.round((x! - camera.x) * camera.zoom * k), Math.round((y! - camera.y) * camera.zoom * k), 1, 1).data].slice(0, 3);
  }, [cx * C, cy * C]);
}

test('N shows the levels that doors lead to, dimmed; the other rooms stay as they were', async ({ page }) => {
  const errors = await openHall(page);
  const doc = await docText(page);
  const toggle = page.getByTestId('neighbours-toggle');
  // Hall, East and Attic all on screen.
  const box = await canvasBox(page);
  await place(page, 9, 5, box.x, box.y, 1);
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  const [ground, attic] = [await colour(page, 21, 15.5), await colour(page, 14, 9)];
  await page.keyboard.press('n');
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('notice')).toContainText('Showing neighbours');
  const lit = await colour(page, 21, 15.5);
  expect(lit[1]!).toBeGreaterThan(ground[1]! + 15);
  // Chrome may draw a canvas a shade differently once it has been read a few times.
  for (const [i, v] of (await colour(page, 14, 9)).entries()) expect(Math.abs(v - attic[i]!)).toBeLessThanOrEqual(3);
  // Fainter than the same ground in its own level.
  await editor(page, (e) => e.switchLevel(e.doc.sheets[0].rooms[1].id));
  expect((await colour(page, 21, 15.5))[1]!).toBeGreaterThan(lit[1]! + 15);
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  expect(await docText(page)).toBe(doc);
  expect(errors).toEqual([]);
});

test('double-clicking a neighbour opens it where it is; what is drawn goes in the open level only', async ({ page }) => {
  const errors = await openHall(page);
  const east = await at(page, 19, 11.5);
  // Not until neighbours are shown.
  await page.mouse.dblclick(east.x, east.y);
  expect(await openRoom(page)).toBe('Hall');
  await page.keyboard.press('n');
  await page.mouse.click(east.x, east.y);
  await page.waitForTimeout(450);
  expect(await openRoom(page)).toBe('Hall');
  const attic = await at(page, 14, 8);
  await page.mouse.dblclick(attic.x, attic.y);
  expect(await openRoom(page)).toBe('Hall');

  const cam = await camera(page);
  const depth = await editor(page, (e) => e.undoDepth);
  await page.mouse.dblclick(east.x, east.y);
  expect(await openRoom(page)).toBe('East');
  await expect(page.getByTestId('level-name')).toHaveText('East');
  expect(await camera(page)).toEqual(cam);
  expect(await editor(page, (e) => e.undoDepth)).toBe(depth);

  const counts = () => editor(page, (e) => e.doc.sheets[0].rooms.map((r: any) => r.level.elements.length));
  const was = await counts();
  await page.keyboard.press('b');
  await drag(page, await at(page, 18.6, 11.1), await at(page, 19.4, 11.4));
  expect(await counts()).toEqual([was[0], was[1] + 1, was[2]]);

  // And back, then out to the map.
  await page.keyboard.press('v');
  const hall = await at(page, 14, 12.2);
  await page.mouse.dblclick(hall.x, hall.y);
  expect(await openRoom(page)).toBe('Hall');
  expect(await camera(page)).toEqual(cam);
  await page.keyboard.press('Escape');
  expect(await openRoom(page)).toBeNull();
  expect(errors).toEqual([]);
});

const seg = (page: Page, group: string, label: string) => page.getByTestId(group).getByRole('button', { name: label, exact: true });
async function openExport(page: Page) {
  await page.keyboard.press('ControlOrMeta+Shift+KeyE');
  await expect(page.getByTestId('export')).toBeVisible();
}
async function runExport(page: Page) {
  await page.getByTestId('export-go').click();
  await expect(page.getByTestId('export')).toBeHidden();
}

test.describe('pictures of a level', () => {
  test.beforeEach(({ page }) => fakePickers(page));

  test('the whole level as a PNG, from the shortcut or the menu, named after the world and the room', async ({ page }) => {
    const errors = await openHall(page);
    await givePhoto(page);
    // It is read and shrunk first, so it takes a moment to be there.
    await expect.poll(() => editor(page, (e) => e.levelContents.filter((x: any) => x.type === 'trace').length)).toBe(1);
    const doc = await docText(page);
    await page.getByTestId('file-menu').click();
    await page.getByTestId('file-export').click();
    await expect(seg(page, 'export-area', 'Whole level')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('export-markup')).toBeChecked();
    await expect(page.getByTestId('export-zones')).toBeChecked();
    await expect(page.getByTestId('export-neighbours')).not.toBeChecked();
    // 32 × 24 tiles at 32 px, with space for labels.
    await seg(page, 'export-scale', '1×').click();
    await expect(page.getByTestId('export-size')).toHaveText('1,344 × 936 px');
    await runExport(page);
    expect(await fileNames(page)).toEqual(['Untitled world – Hall.png']);
    const px = (col: number, row: number): [number, number] => [(160 + col * 32) / 1344, (84 + row * 32) / 936];
    const { width, height, px: seen } = await pngInfo(page, 'Untitled world – Hall.png', [px(5.3, 22.6), px(1 / 64, -2), px(16.5, 8.6)]);
    expect([width, height]).toEqual([1344, 936]);
    expect(seen[0]![2]).toBeGreaterThan(100); // ground, in the room's blue
    // Outside the room there is only background, though Attic is right above it.
    expect(Math.max(...seen[1]!.slice(0, 3))).toBeLessThan(40);
    expect(await docText(page)).toBe(doc);
    expect(errors).toEqual([]);
  });

  test('switches, neighbours and a clear background', async ({ page }) => {
    const errors = await openHall(page);
    await page.keyboard.press('h');
    await page.keyboard.press('n');
    await openExport(page);
    // The switches start as the level is shown.
    await expect(page.getByTestId('export-markup')).not.toBeChecked();
    await expect(page.getByTestId('export-zones')).not.toBeChecked();
    await expect(page.getByTestId('export-neighbours')).toBeChecked();
    await seg(page, 'export-scale', '1×').click();
    // Hall and East together: 14 × 8 cells.
    await expect(page.getByTestId('export-size')).toHaveText('2,112 × 1,192 px');
    await page.getByTestId('export-transparent').check();
    await runExport(page);
    const px = (cx: number, cy: number): [number, number] => [(160 + (cx - 10) * 128) / 2112, (84 + (cy - 10) * 128) / 1192];
    const { px: seen } = await pngInfo(page, 'Untitled world – Hall.png', [[0.002, 0.99], px(16, 15.5), px(22, 17.5)]);
    expect(seen[0]![3]).toBe(0);
    expect(seen[1]![3]).toBe(255);
    // East is dimmed by being see-through.
    expect(seen[2]![3]).toBeGreaterThan(80);
    expect(seen[2]![3]).toBeLessThan(200);
    expect(errors).toEqual([]);
  });

  test('only the selected pieces, or the current view', async ({ page }) => {
    const errors = await openHall(page);
    await openExport(page);
    await seg(page, 'export-area', 'Selection').click();
    await expect(page.getByTestId('export-size')).toHaveText('Select pieces of the level to export');
    await expect(page.getByTestId('export-go')).toBeDisabled();
    await expect(page.getByTestId('export-neighbours')).toHaveCount(0);
    await seg(page, 'export-scale', '1×').click();
    await seg(page, 'export-area', 'Current view').click();
    const { width, height } = await page.evaluate(() => (window as any).__omnia.view.size);
    await expect(page.getByTestId('export-size')).toHaveText(`${Math.round(width).toLocaleString('en-US')} × ${Math.round(height).toLocaleString('en-US')} px`);
    await page.keyboard.press('Escape');
    // The first block, 10 × 4 tiles.
    const p = await mapToPage(page, 10 * C + 3 * T, 10 * C + 22 * T);
    await page.mouse.click(p.x, p.y);
    await openExport(page);
    await seg(page, 'export-area', 'Selection').click();
    await expect(page.getByTestId('export-size')).toHaveText('384 × 192 px');
    await runExport(page);
    expect(await fileNames(page)).toEqual(['Untitled world – Hall.png']);
    expect(errors).toEqual([]);
  });

  for (const theme of ['classic-draft', 'neon-draft', 'flat-blocks', 'outline']) {
    test(`the SVG looks like the PNG, with one of everything in it (${theme})`, async ({ page }) => {
      const errors = await openHall(page);
      for (const format of ['PNG', 'SVG']) {
        await openExport(page);
        await seg(page, 'export-format', format).click();
        if (format === 'PNG') await seg(page, 'export-scale', '1×').click();
        await page.getByTestId('export-theme').getByTestId(`theme-${theme}`).click();
        await page.getByTestId('export-neighbours').check();
        await runExport(page);
        await page.getByTestId('canvas').focus();
      }
      const svg = await fileText(page, 'Untitled world – Hall.svg');
      for (const text of ['Calm water', 'Jump', 'moves it', 'to East', '>Key<']) expect(svg).toContain(text);
      expect(svg).not.toMatch(/NaN|undefined/);
      // How many pixels differ clearly between the two, once both are drawn.
      const { off, all } = await page.evaluate(async () => {
        const files = (window as any).__files;
        const read = async (name: string, type: string) => {
          const img = new Image();
          img.src = URL.createObjectURL(new Blob([files[name]], { type }));
          await img.decode();
          const c = new OffscreenCanvas(img.naturalWidth, img.naturalHeight);
          const ctx = c.getContext('2d', { willReadFrequently: true })!;
          ctx.drawImage(img, 0, 0);
          return ctx.getImageData(0, 0, c.width, c.height);
        };
        const [a, b] = [await read('Untitled world – Hall.png', 'image/png'), await read('Untitled world – Hall.svg', 'image/svg+xml')];
        if (a.width !== b.width || a.height !== b.height) return { off: Infinity, all: 1 };
        let off = 0;
        for (let i = 0; i < a.data.length; i += 4) if (Math.max(...[0, 1, 2].map((k) => Math.abs(a.data[i + k]! - b.data[i + k]!))) > 48) off++;
        return { off, all: a.data.length / 4 };
      });
      expect(off / all).toBeLessThan(0.003);
      expect(errors).toEqual([]);
    });
  }
});

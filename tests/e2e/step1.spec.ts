import { expect, test } from '@playwright/test';
import { frameLabel, hook, mapToPage, openApp, wheel } from '../support/app';

const frame = (page: any) => hook(page, (o) => o.editor.doc.sheets[0].screenFrame);

test('loads with no errors and shows the canvas, grid settings and status', async ({ page }) => {
  const errors = await openApp(page);
  await expect(page.getByTestId('zoom')).toHaveText('100%');
  await expect(page.getByTestId('snap')).toHaveText('Snap: full cell');
  await expect(page.getByTestId('grid-cell')).toHaveValue('32');
  const size = await hook(page, (o) => [o.view.canvas.width, o.view.canvas.height]);
  expect(size[0]).toBeGreaterThan(0);
  expect(size[1]).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

test.describe('screen frame drag', () => {
  test('a whole drag is one undo step, snapped to the grid', async ({ page }) => {
    await openApp(page);
    const start = await frameLabel(page);
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    for (let i = 1; i <= 15; i++) await page.mouse.move(start.x + i * 13, start.y + i * 7);
    await page.mouse.up();

    const f = await frame(page);
    expect(f.x % 32).toBe(0);
    expect(f.y % 32).toBe(0);
    expect(f.x).toBe(192); // 195px moved at 100% zoom snaps to 6 cells
    expect(f.y).toBe(96);
    expect(await hook(page, (o) => [o.editor.undoDepth, o.editor.undoLabel])).toEqual([1, 'Move screen frame']);

    await page.keyboard.press('ControlOrMeta+z');
    expect(await frame(page)).toMatchObject({ x: 0, y: 0 });
    await page.keyboard.press('ControlOrMeta+Shift+z');
    expect(await frame(page)).toMatchObject({ x: 192, y: 96 });
  });

  test('holding Mod while dragging flips snapping off', async ({ page }) => {
    await openApp(page);
    const start = await frameLabel(page);
    await page.mouse.move(start.x, start.y);
    await page.keyboard.down('ControlOrMeta');
    await page.mouse.down();
    await page.mouse.move(start.x + 50, start.y + 21);
    await page.mouse.up();
    await page.keyboard.up('ControlOrMeta');
    expect(await frame(page)).toMatchObject({ x: 50, y: 21 });
  });

  test('quarter-cell snapping', async ({ page }) => {
    await openApp(page);
    await page.getByTestId('grid-division').getByText('¼').click();
    const start = await frameLabel(page);
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(start.x + 50, start.y + 21);
    await page.mouse.up();
    expect(await frame(page)).toMatchObject({ x: 48, y: 24 });
  });

  test('Esc cancels a drag without recording anything', async ({ page }) => {
    await openApp(page);
    const start = await frameLabel(page);
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(start.x + 200, start.y + 100);
    await page.keyboard.press('Escape');
    await page.mouse.up();
    expect(await frame(page)).toMatchObject({ x: 0, y: 0 });
    expect(await hook(page, (o) => o.editor.undoDepth)).toBe(0);
  });
});

test.describe('pan and zoom', () => {
  test('Space+drag pans and is not an edit', async ({ page }) => {
    await openApp(page);
    const before = await hook(page, (o) => o.view.camera);
    await page.mouse.move(600, 400);
    await page.keyboard.down('Space');
    await page.mouse.down();
    await page.mouse.move(700, 350, { steps: 5 });
    await page.mouse.up();
    await page.keyboard.up('Space');
    const after = await hook(page, (o) => o.view.camera);
    expect(after.x).toBeCloseTo(before.x - 100);
    expect(after.y).toBeCloseTo(before.y + 50);
    expect(await hook(page, (o) => o.editor.undoDepth)).toBe(0);
  });

  test('middle-drag pans', async ({ page }) => {
    await openApp(page);
    const before = await hook(page, (o) => o.view.camera);
    await page.mouse.move(600, 400);
    await page.mouse.down({ button: 'middle' });
    await page.mouse.move(560, 420, { steps: 4 });
    await page.mouse.up({ button: 'middle' });
    const after = await hook(page, (o) => o.view.camera);
    expect(after.x).toBeCloseTo(before.x + 40);
    expect(after.y).toBeCloseTo(before.y - 20);
  });

  test('pinch zooms at the cursor', async ({ page }) => {
    await openApp(page);
    const at = { x: 500, y: 300 };
    const worldBefore = await hook(page, (o) => o.view.camera);
    await wheel(page, { clientX: at.x, clientY: at.y, deltaY: -20, ctrlKey: true });
    const cam = await hook(page, (o) => o.view.camera);
    expect(cam.zoom).toBeGreaterThan(worldBefore.zoom);
    // The map point under the cursor stayed under the cursor.
    const rect = await page.getByTestId('canvas').boundingBox();
    const wx0 = (at.x - rect!.x) / worldBefore.zoom + worldBefore.x;
    const wx1 = (at.x - rect!.x) / cam.zoom + cam.x;
    expect(wx1).toBeCloseTo(wx0, 6);
  });

  test('auto mode: trackpad scroll pans; the Zoom setting makes scrolling zoom', async ({ page }) => {
    await openApp(page);
    const c0 = await hook(page, (o) => o.view.camera);
    await wheel(page, { clientX: 400, clientY: 300, deltaX: 30, deltaY: 12 });
    const c1 = await hook(page, (o) => o.view.camera);
    expect(c1.zoom).toBe(c0.zoom);
    expect(c1.x).toBeCloseTo(c0.x + 30);
    // A real mouse notch is detected by its wheelDeltaY, which synthetic events
    // cannot set (covered by the unit tests); here, check the forced setting.
    // Scroll input is in Settings, on the start menu.
    await page.getByTestId('file-menu').click();
    await page.getByTestId('file-main-menu').click();
    await page.getByTestId('start-settings').click();
    await page.getByTestId('wheel-mode').getByText('Zoom').click();
    await page.getByTestId('settings-close').click();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('start')).toHaveCount(0);
    await page.waitForTimeout(300);
    const c2 = await hook(page, (o) => o.view.camera);
    await wheel(page, { clientX: 400, clientY: 300, deltaY: -100 });
    expect((await hook(page, (o) => o.view.camera)).zoom).toBeGreaterThan(c2.zoom);
    expect(await hook(page, (o) => o.prefs.get().wheelMode)).toBe('zoom');
  });

  test('Shift+1 fits the map to the window', async ({ page }) => {
    await openApp(page);
    await page.getByTestId('bounds-on').check();
    await page.keyboard.press('Shift+Digit1');
    const fitted = await hook(page, (o) => o.view.camera);
    const tl = await mapToPage(page, 0, 0);
    const br = await mapToPage(page, 128 * 32, 72 * 32);
    const box = (await page.getByTestId('canvas').boundingBox())!;
    expect(fitted.zoom).toBeLessThan(1);
    expect(tl.x).toBeGreaterThanOrEqual(box.x);
    expect(br.x).toBeLessThanOrEqual(box.x + box.width + 0.01);
    expect(br.y).toBeLessThanOrEqual(box.y + box.height + 0.01);
  });
});

test.describe('grid settings are undoable edits', () => {
  test('G and Shift+G toggle grid and snap, each undoable', async ({ page }) => {
    await openApp(page);
    await page.mouse.move(600, 400);
    await page.keyboard.press('g');
    await expect(page.getByTestId('grid-visible')).not.toBeChecked();
    await page.keyboard.press('Shift+G');
    await expect(page.getByTestId('snap')).toHaveText('Guide only');
    await page.keyboard.press('ControlOrMeta+z');
    await expect(page.getByTestId('snap')).toHaveText('Snap: full cell');
    await page.keyboard.press('ControlOrMeta+z');
    await expect(page.getByTestId('grid-visible')).toBeChecked();
  });

  test('cell size field commits one step and re-grids', async ({ page }) => {
    await openApp(page);
    await page.getByTestId('grid-cell').fill('16');
    await page.getByTestId('grid-cell').press('Enter');
    expect(await hook(page, (o) => o.editor.doc.settings.grid.cellSize)).toBe(16);
    await page.keyboard.press('ControlOrMeta+z');
    await expect(page.getByTestId('grid-cell')).toHaveValue('32');
  });

  test('invalid numbers snap back and change nothing', async ({ page }) => {
    await openApp(page);
    await page.getByTestId('grid-cell').fill('0');
    await page.getByTestId('grid-cell').press('Enter');
    await expect(page.getByTestId('grid-cell')).toHaveValue('32');
    expect(await hook(page, (o) => o.editor.undoDepth)).toBe(0);
  });

  test('dragging the opacity slider is one undo step', async ({ page }) => {
    await openApp(page);
    const slider = page.getByTestId('grid-opacity');
    const box = (await slider.boundingBox())!;
    const y = box.y + box.height / 2;
    await page.mouse.move(box.x + 10, y);
    await page.mouse.down();
    for (let i = 1; i <= 10; i++) await page.mouse.move(box.x + 10 + i * 7, y);
    await page.mouse.up();
    const opacity = await hook(page, (o) => o.editor.doc.settings.grid.opacity);
    expect(opacity).toBeGreaterThan(0.2);
    expect(await hook(page, (o) => o.editor.undoDepth)).toBe(1);
    await page.keyboard.press('ControlOrMeta+z');
    expect(await hook(page, (o) => o.editor.doc.settings.grid.opacity)).toBeNull();
  });

  test('game pixel scale shows in the frame label and status', async ({ page }) => {
    await openApp(page);
    await page.getByTestId('scale-px').fill('16');
    await page.getByTestId('scale-px').press('Enter');
    await page.mouse.move(700, 450);
    await expect(page.getByTestId('pointer')).toContainText('px');
    await page.getByTestId('scale-px').fill('');
    await page.getByTestId('scale-px').press('Enter');
    expect(await hook(page, (o) => o.editor.doc.settings.scale.gamePixelsPerCell)).toBeNull();
  });
});

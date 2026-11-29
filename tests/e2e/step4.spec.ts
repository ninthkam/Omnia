import { expect, test, type Page } from '@playwright/test';
import { cellToPage, drag, drawRoom, hook, mapToPage, openApp } from '../support/app';

const rooms = (page: Page) =>
  hook(page, (o) => o.editor.doc.sheets[0].rooms.map((r: any) => ({ id: r.id, name: r.name, layerId: r.layerId, regionId: r.regionId, x: r.parts[0].x, y: r.parts[0].y, w: r.parts[0].width, h: r.parts[0].height }))) as Promise<
    { id: string; name: string; layerId: string; regionId: string | null; x: number; y: number; w: number; h: number }[]
  >;
const selection = (page: Page) => hook(page, (o) => [...(o.editor as any).selection] as string[]);
const depth = (page: Page) => hook(page, (o) => o.editor.undoDepth);
const layers = (page: Page) => hook(page, (o) => o.editor.activeSheet.layers.map((l: any) => ({ id: l.id, name: l.name, visible: l.visible, locked: l.locked, opacity: l.opacity }))) as Promise<{ id: string; name: string; visible: boolean; locked: boolean; opacity: number }[]>;
const layerRow = (page: Page, name: string) => page.locator(`[data-testid="layer-row"][data-layer="${name}"]`);
const clickCell = async (page: Page, cx: number, cy: number) => {
  const p = await cellToPage(page, cx, cy, 5);
  await page.mouse.click(p.x, p.y);
};

/** Three rooms in a row: (1,1)-(4,3), (6,1)-(9,3), (11,1)-(14,3). */
async function threeRooms(page: Page): Promise<void> {
  await drawRoom(page, 1, 1, 4, 3);
  await drag(page, await cellToPage(page, 6, 1, 3), await cellToPage(page, 9, 3, 3));
  await drag(page, await cellToPage(page, 11, 1, 3), await cellToPage(page, 14, 3, 3));
  await page.keyboard.press('v');
  await page.keyboard.press('Escape');
}

test.describe('selection box', () => {
  test('drag on empty space selects the rooms it touches; Shift+drag adds; a click on empty space clears', async ({ page }) => {
    const errors = await openApp(page);
    await threeRooms(page);
    const [a, b, c] = await rooms(page);
    // From empty space above the rooms, down across the first two.
    await drag(page, await cellToPage(page, 2, -1, 5), await cellToPage(page, 7, 2, 0));
    expect((await selection(page)).sort()).toEqual([a!.id, b!.id].sort());
    expect(await hook(page, (o: any) => o.view.marquee)).toBeNull();

    await page.keyboard.down('Shift');
    await drag(page, await cellToPage(page, 12, -1, 5), await cellToPage(page, 13, 2, 0));
    await page.keyboard.up('Shift');
    expect((await selection(page)).sort()).toEqual([a!.id, b!.id, c!.id].sort());

    // The box replaces the selection without Shift.
    await drag(page, await cellToPage(page, 12, -1, 5), await cellToPage(page, 13, 2, 0));
    expect(await selection(page)).toEqual([c!.id]);
    await clickCell(page, 8, 6);
    expect(await selection(page)).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('while editing parts, the box selects parts', async ({ page }) => {
    await openApp(page);
    await drawRoom(page, 1, 1, 5, 3);
    await page.keyboard.down('Shift');
    await drag(page, await cellToPage(page, 1, 3, 3), await cellToPage(page, 3, 6, 3));
    await page.keyboard.up('Shift');
    await page.keyboard.press('v');
    const at = await cellToPage(page, 2, 2, 0);
    await page.mouse.dblclick(at.x, at.y);
    expect(await hook(page, (o: any) => o.editor.context.kind)).toBe('parts');
    await drag(page, await cellToPage(page, 6, 4, 0), await cellToPage(page, 2, 5, 0));
    const parts = await hook(page, (o: any) => [...o.editor.partSelection]);
    const second = await hook(page, (o) => o.editor.doc.sheets[0].rooms[0].parts[1].id);
    expect(parts).toEqual([second]);
  });
});

test.describe('layers', () => {
  test('hide and lock: hidden rooms are not drawn or clickable, locked rooms are drawn but not clickable; each is undoable', async ({ page }) => {
    await openApp(page);
    await drawRoom(page, 1, 1, 5, 4);
    await page.keyboard.press('v');
    await expect.poll(() => hook(page, (o: any) => o.view.lastRender.roomsDrawn)).toBe(1);

    await layerRow(page, 'Rooms').getByTestId('layer-visible').click();
    expect((await layers(page)).find((l) => l.name === 'Rooms')!.visible).toBe(false);
    await expect.poll(() => hook(page, (o: any) => o.view.lastRender.roomsDrawn)).toBe(0);
    await clickCell(page, 2, 2);
    expect(await selection(page)).toEqual([]);
    expect(await hook(page, (o) => o.editor.undoLabel)).toBe('Hide layer');
    await page.keyboard.press('ControlOrMeta+z');
    await expect.poll(() => hook(page, (o: any) => o.view.lastRender.roomsDrawn)).toBe(1);

    await layerRow(page, 'Rooms').getByTestId('layer-lock').click();
    await clickCell(page, 2, 2);
    expect(await selection(page)).toEqual([]);
    await expect.poll(() => hook(page, (o: any) => o.view.lastRender.roomsDrawn)).toBe(1);
    // Drawing on a locked layer is refused with a message.
    await drawRoom(page, 8, 1, 10, 3);
    expect(await rooms(page)).toHaveLength(1);
    await expect(page.getByTestId('notice')).toContainText('locked');
    await page.keyboard.press('ControlOrMeta+z');
    await page.keyboard.press('v');
    await clickCell(page, 2, 2);
    expect(await selection(page)).toHaveLength(1);
  });

  test('add, rename, opacity, move rooms between layers, reorder, delete with confirmation', async ({ page }) => {
    await openApp(page);
    await drawRoom(page, 1, 1, 5, 4);
    await page.keyboard.press('v');

    // + adds a layer above the active one and makes it active; new rooms go on it.
    await page.getByTestId('layer-add').click();
    let list = await layers(page);
    expect(list.map((l) => l.name)).toEqual(['Reference', 'Rooms', 'Layer 1', 'Doors', 'Icons', 'Annotations']);
    await layerRow(page, 'Layer 1').getByTestId('layer-name').dblclick();
    await page.getByTestId('layer-name-input').fill('Sketch');
    await page.getByTestId('layer-name-input').press('Enter');
    list = await layers(page);
    const sketch = list.find((l) => l.name === 'Sketch')!;
    expect(await hook(page, (o: any) => o.editor.activeLayerId)).toBe(sketch.id);
    await drawRoom(page, 7, 1, 10, 3);
    expect((await rooms(page))[1]!.layerId).toBe(sketch.id);

    // Opacity: one undo step for the whole slider drag.
    const d = await depth(page);
    const box = (await page.getByTestId('layer-opacity').boundingBox())!;
    const y = box.y + box.height / 2;
    await page.mouse.move(box.x + box.width - 3, y);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.75, y, { steps: 5 });
    await page.mouse.move(box.x + box.width * 0.5, y, { steps: 5 });
    await page.mouse.up();
    const opacity = (await layers(page)).find((l) => l.name === 'Sketch')!.opacity;
    expect(opacity).toBeGreaterThan(0.3);
    expect(opacity).toBeLessThan(0.7);
    expect(await depth(page)).toBe(d + 1);

    // Move the first room onto the Sketch layer from the inspector.
    await page.keyboard.press('v');
    await clickCell(page, 2, 2);
    await page.getByTestId('room-layer').selectOption(sketch.id);
    expect((await rooms(page))[0]!.layerId).toBe(sketch.id);

    // Drag Sketch below Reference.
    await layerRow(page, 'Sketch').dragTo(layerRow(page, 'Reference'));
    expect((await layers(page)).map((l) => l.name)[0]).toBe('Sketch');

    // Delete asks first, then removes the layer and its rooms; undo brings them back.
    page.once('dialog', (dlg) => {
      expect(dlg.message()).toContain('2 items');
      void dlg.accept();
    });
    await layerRow(page, 'Sketch').click();
    await page.getByTestId('layer-delete').click();
    expect(await rooms(page)).toHaveLength(0);
    expect((await layers(page)).map((l) => l.name)).not.toContain('Sketch');
    await page.keyboard.press('ControlOrMeta+z');
    expect(await rooms(page)).toHaveLength(2);
  });
});

test.describe('outliner', () => {
  test('lists rooms; search, select matches, click to select, rename, drag onto a region, overlaps', async ({ page }) => {
    const errors = await openApp(page);
    await threeRooms(page);
    // Make an overlap: a fourth room across the first two.
    await page.keyboard.press('r');
    await drag(page, await cellToPage(page, 3, 2, 3), await cellToPage(page, 7, 5, 3));
    await page.keyboard.press('v');
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('room-row')).toHaveCount(4);

    // Click a row selects that room.
    await page.locator('[data-testid="room-row"][data-name="Room 2"]').click();
    const r2 = (await rooms(page)).find((r) => r.name === 'Room 2')!;
    expect(await selection(page)).toEqual([r2.id]);

    // Rename by double-clicking the name.
    await page.locator('[data-testid="room-row"][data-name="Room 2"]').getByTestId('room-row-name').dblclick();
    await page.getByTestId('room-row-name-input').fill('Crypt');
    await page.getByTestId('room-row-name-input').press('Enter');
    expect((await rooms(page)).find((r) => r.id === r2.id)!.name).toBe('Crypt');

    // Search; Mod+F jumps to the box.
    await page.keyboard.press('ControlOrMeta+f');
    await expect(page.getByTestId('outliner-search')).toBeFocused();
    await page.keyboard.type('room');
    await expect(page.getByTestId('room-row')).toHaveCount(3);
    await page.getByTestId('outliner-select-matches').click();
    expect(await selection(page)).toHaveLength(3);
    await page.getByTestId('outliner-search').fill('');

    // A region, then drag a room row onto it.
    await page.getByTestId('region-add').click();
    const region = await hook(page, (o) => o.editor.doc.sheets[0].regions[0]);
    await page.locator('[data-testid="room-row"][data-name="Crypt"]').dragTo(page.locator(`[data-testid="region-row"][data-name="${region.name}"]`));
    expect((await rooms(page)).find((r) => r.id === r2.id)!.regionId).toBe(region.id);

    // Overlaps are listed; clicking a pair selects both.
    await expect(page.getByTestId('overlaps-head')).toContainText('2');
    await page.getByTestId('overlap-row').first().click();
    expect(await selection(page)).toHaveLength(2);
    expect(errors).toEqual([]);
  });
});

test.describe('snapping to rooms', () => {
  test('in guide mode a dragged room snaps to the edge of a room beside it, with guides while dragging', async ({ page }) => {
    await openApp(page);
    await drawRoom(page, 1, 1, 5, 4);
    await drawRoom(page, 9, 1, 12, 4);
    await page.keyboard.press('Shift+g'); // guide mode: no grid snapping
    expect(await hook(page, (o) => o.editor.doc.settings.grid.mode)).toBe('guide');
    await page.keyboard.press('v');
    const [a, b] = await rooms(page);
    // Grab B and move it so its left edge lands 3 units right of A's right edge.
    const grab = await mapToPage(page, b!.x + 10, b!.y + 10);
    const aRight = a!.x + a!.w;
    const to = await mapToPage(page, aRight + 3 + 10, b!.y + 10 + 4);
    await page.mouse.move(grab.x, grab.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 10 });
    const guides = await hook(page, (o: any) => o.view.guides);
    expect(guides).not.toBeNull();
    expect(guides.lines.length).toBeGreaterThan(0);
    await page.mouse.up();
    const moved = (await rooms(page))[1]!;
    expect(moved.x).toBe(aRight);
    expect(moved.y).toBe(a!.y); // tops line up too (within the snap distance)
    expect(await hook(page, (o: any) => o.view.guides)).toBeNull();
  });
});

test.describe('view and panels', () => {
  test('Shift+2 zooms to the selection; panels collapse and stay collapsed', async ({ page }) => {
    await openApp(page);
    await drawRoom(page, 10, 6, 12, 8);
    await page.keyboard.press('v');
    await page.keyboard.press('Shift+2');
    const cam = await hook(page, (o) => o.view.camera);
    expect(cam.zoom).toBe(2);
    const room = (await rooms(page))[0]!;
    const centre = await mapToPage(page, room.x + room.w / 2, room.y + room.h / 2);
    const box = (await page.getByTestId('canvas').boundingBox())!;
    expect(Math.abs(centre.x - (box.x + box.width / 2))).toBeLessThan(2);

    const before = box.width;
    await page.getByTestId('toggle-left').click();
    await page.getByTestId('toggle-right').click();
    await expect(page.locator('.side-panel')).toHaveCount(0);
    await expect(page.locator('.inspector')).toHaveCount(0);
    await expect.poll(async () => (await page.getByTestId('canvas').boundingBox())!.width).toBeGreaterThan(before + 400);
    expect(await hook(page, (o: any) => o.prefs.get().leftPanel)).toBe(false);
    await page.getByTestId('toggle-left').click();
    await expect(page.locator('.side-panel')).toHaveCount(1);
  });
});

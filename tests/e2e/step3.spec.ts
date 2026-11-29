import { expect, test, type Page } from '@playwright/test';
import { cellToPage, drag, drawRoom, hook, openApp } from '../support/app';

const rooms = (page: Page) =>
  hook(page, (o) =>
    o.editor.doc.sheets[0].rooms.map((r: any) => ({ id: r.id, name: r.name, parts: r.parts.length, regionId: r.regionId, groupId: r.groupId, tags: r.tags, notes: r.notes, color: r.color })),
  ) as Promise<{ id: string; name: string; parts: number; regionId: string | null; groupId: string | null; tags: string[]; notes: string; color: string | null }[]>;
const depth = (page: Page) => hook(page, (o) => o.editor.undoDepth);
const selection = (page: Page) => hook(page, (o) => [...(o.editor as any).selection] as string[]);
const context = (page: Page) => hook(page, (o) => (o.editor as any).context.kind as string);
const click = async (page: Page, cx: number, cy: number) => {
  const p = await cellToPage(page, cx, cy, 5);
  await page.mouse.click(p.x, p.y);
};

test.describe('parts and merging', () => {
  test('Shift+drag in the Room tool adds a part to the selected room as one undo step', async ({ page }) => {
    const errors = await openApp(page);
    await drawRoom(page, 1, 1, 5, 3);
    const d = await depth(page);
    await page.keyboard.down('Shift');
    await drag(page, await cellToPage(page, 1, 3, 3), await cellToPage(page, 3, 6, 3));
    await page.keyboard.up('Shift');
    const list = await rooms(page);
    expect(list).toHaveLength(1);
    expect(list[0]!.parts).toBe(2);
    expect(await depth(page)).toBe(d + 1);
    await page.keyboard.press('ControlOrMeta+z');
    expect((await rooms(page))[0]!.parts).toBe(1);
    expect(errors).toEqual([]);
  });

  test('Mod+E merges the selected rooms into one', async ({ page }) => {
    await openApp(page);
    await drawRoom(page, 1, 1, 4, 3);
    await drag(page, await cellToPage(page, 4, 1, 3), await cellToPage(page, 7, 4, 3));
    await page.keyboard.press('v');
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.press('ControlOrMeta+e');
    const list = await rooms(page);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ name: 'Room 1', parts: 2 });
    expect(await selection(page)).toEqual([list[0]!.id]);
  });

  test('double-click edits parts: drag a part, detach it, Esc to finish', async ({ page }) => {
    await openApp(page);
    await drawRoom(page, 1, 1, 5, 3);
    await page.keyboard.down('Shift');
    await drag(page, await cellToPage(page, 5, 1, 3), await cellToPage(page, 7, 3, 3));
    await page.keyboard.up('Shift');
    await page.keyboard.press('v');
    const p = await cellToPage(page, 6, 2, 5);
    await page.mouse.dblclick(p.x, p.y);
    expect(await context(page)).toBe('parts');
    await expect(page.getByTestId('context')).toContainText('Editing parts of Room 1');
    await expect(page.getByTestId('inspector-count')).toHaveText('1 of 2 selected');
    // Drag the selected part down two cells.
    await drag(page, p, await cellToPage(page, 6, 4, 5));
    const part = await hook(page, (o) => o.editor.doc.sheets[0].rooms[0].parts[1]);
    expect([part.x / 32, part.y / 32]).toEqual([5, 3]);
    await page.getByTestId('detach').click();
    const list = await rooms(page);
    expect(list.map((r) => r.parts)).toEqual([1, 1]);
    expect(await context(page)).toBe('map');
    expect(await selection(page)).toEqual([list[1]!.id]);
  });

  test('Esc leaves part editing', async ({ page }) => {
    await openApp(page);
    await drawRoom(page, 1, 1, 5, 3);
    await page.keyboard.press('v');
    const p = await cellToPage(page, 2, 2, 5);
    await page.mouse.dblclick(p.x, p.y);
    expect(await context(page)).toBe('parts');
    await page.keyboard.press('Escape');
    expect(await context(page)).toBe('map');
  });
});

test.describe('regions', () => {
  test('create, rename, recolour and nest regions; rooms take the colour; labels show', async ({ page }) => {
    await openApp(page);
    await drawRoom(page, 1, 1, 7, 4);
    await drag(page, await cellToPage(page, 8, 1, 3), await cellToPage(page, 13, 4, 3));
    await page.keyboard.press('v');

    // + creates a region and shows it in the inspector.
    await page.getByTestId('region-add').click();
    await page.getByTestId('region-name').fill('Forest');
    await page.getByTestId('region-name').press('Enter');
    const forest = await hook(page, (o) => o.editor.doc.sheets[0].regions[0]);
    expect(forest.name).toBe('Forest');
    // Put the first room in it from the room inspector.
    await click(page, 2, 2);
    await page.getByTestId('room-region').selectOption(forest.id);
    expect((await rooms(page))[0]!.regionId).toBe(forest.id);
    expect(await hook(page, (o) => (o.editor as any).index.roomColor(o.editor.doc.sheets[0].rooms[0], 'x'))).toBe(forest.color);

    // A subregion inherits the colour until it gets its own.
    await page.getByTestId('region-row').filter({ hasText: 'Forest' }).click();
    await page.getByTestId('region-add-child').click();
    const sub = await hook(page, (o) => o.editor.doc.sheets[0].regions[1]);
    expect(sub.parentId).toBe(forest.id);
    expect(sub.color).toBeNull();
    await click(page, 9, 2);
    await page.getByTestId('room-region').selectOption(sub.id);
    expect(await hook(page, (o) => (o.editor as any).index.roomColor(o.editor.doc.sheets[0].rooms[1], 'x'))).toBe(forest.color);
    await page.locator(`[data-testid="region-row"][data-name="${sub.name}"]`).click();
    await page.getByTestId('region-color').locator('.swatch').nth(3).click();
    const subColor = await hook(page, (o) => o.editor.doc.sheets[0].regions[1].color);
    expect(subColor).not.toBeNull();
    expect(await hook(page, (o) => (o.editor as any).index.roomColor(o.editor.doc.sheets[0].rooms[1], 'x'))).toBe(subColor);

    // Region titles are drawn when there is room for them.
    await page.keyboard.press('Escape');
    await page.mouse.move(700, 600);
    await page.waitForFunction(() => (window as any).__omnia.view.lastRender.regionLabelsDrawn >= 1);

    // Each change was one undo step; undo the colour.
    await page.keyboard.press('ControlOrMeta+z');
    expect(await hook(page, (o) => o.editor.doc.sheets[0].regions[1].color)).toBeNull();
  });

  test('new region from a selection of rooms, then delete it', async ({ page }) => {
    await openApp(page);
    await drawRoom(page, 1, 1, 3, 3);
    await drag(page, await cellToPage(page, 4, 1, 3), await cellToPage(page, 6, 3, 3));
    await page.keyboard.press('v');
    await page.keyboard.press('ControlOrMeta+a');
    await page.getByTestId('region-from-selection').click();
    const list = await rooms(page);
    expect(list[0]!.regionId).not.toBeNull();
    expect(list[1]!.regionId).toBe(list[0]!.regionId);
    await page.getByTestId('region-row').first().click();
    await page.getByTestId('region-delete').click();
    expect((await rooms(page)).every((r) => r.regionId === null)).toBe(true);
    await expect(page.getByTestId('region-row')).toHaveCount(0);
  });
});

test.describe('names, colours, tags and notes', () => {
  test('edit a room in the inspector; the name shows on the map', async ({ page }) => {
    await openApp(page);
    await drawRoom(page, 1, 1, 8, 4);
    await page.getByTestId('room-name').fill('Crossroads');
    await page.getByTestId('room-name').press('Enter');
    await page.getByTestId('room-tags').locator('input').fill('hub, save');
    await page.getByTestId('room-tags').locator('input').press('Enter');
    await page.getByTestId('room-notes').fill('First big junction.');
    await page.getByTestId('room-notes').blur();
    await page.getByTestId('room-color').locator('.swatch').nth(2).click();
    const r = (await rooms(page))[0]!;
    expect(r).toMatchObject({ name: 'Crossroads', tags: ['hub', 'save'], notes: 'First big junction.' });
    expect(r.color).not.toBeNull();
    await page.waitForFunction(() => (window as any).__omnia.view.lastRender.roomNamesDrawn === 1);
    // Clearing the colour goes back to the region (or theme) colour.
    await page.getByTestId('room-color').getByText('use theme colour').click();
    expect((await rooms(page))[0]!.color).toBeNull();
    // Room names can be hidden.
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await page.getByTestId('show-room-names').uncheck();
    await page.waitForFunction(() => (window as any).__omnia.view.lastRender.roomNamesDrawn === 0);
  });
});

test.describe('groups', () => {
  test('group, select as one, work inside, leave, ungroup', async ({ page }) => {
    await openApp(page);
    await drawRoom(page, 1, 1, 3, 3);
    await drag(page, await cellToPage(page, 5, 1, 3), await cellToPage(page, 7, 3, 3));
    await drag(page, await cellToPage(page, 9, 1, 3), await cellToPage(page, 11, 3, 3));
    await page.keyboard.press('v');
    await click(page, 2, 2);
    await page.keyboard.down('Shift');
    await click(page, 6, 2);
    await page.keyboard.up('Shift');
    await page.keyboard.press('ControlOrMeta+g');
    const [a, b, c] = await rooms(page);
    expect(a!.groupId).not.toBeNull();
    expect(b!.groupId).toBe(a!.groupId);
    expect(c!.groupId).toBeNull();

    // Clicking one room of the group selects the group.
    await click(page, 12, 7); // empty
    await click(page, 6, 2);
    expect((await selection(page)).sort()).toEqual([a!.id, b!.id].sort());
    await expect(page.getByTestId('group-name')).toHaveValue('Group 1');
    // Dragging moves the whole group (even straight after a click: a drag is never a double-click).
    await drag(page, await cellToPage(page, 6, 2, 5), await cellToPage(page, 6, 4, 5));
    const moved = await hook(page, (o) => o.editor.doc.sheets[0].rooms.map((r: any) => r.parts[0].y / 32));
    expect(moved).toEqual([3, 3, 1]);

    // Double-click works inside the group: one room at a time.
    const p = await cellToPage(page, 6, 4, 5);
    await page.mouse.dblclick(p.x, p.y);
    expect(await context(page)).toBe('group');
    expect(await selection(page)).toEqual([b!.id]);
    await page.keyboard.press('Escape');
    expect(await context(page)).toBe('map');

    await page.keyboard.press('ControlOrMeta+Shift+g');
    expect((await rooms(page)).every((r) => r.groupId === null)).toBe(true);
  });
});

import { expect, test, type Page } from '@playwright/test';
import { cellToPage, drag, drawRoom, hook, mapToPage, openApp } from '../support/app';

type DoorInfo = { id: string; roomId: string; toRoomId: string | null; side: string; offset: number; width: number; type: string; requirementId: string | null; layerId: string };
const doors = (page: Page) => hook(page, (o) => o.editor.doc.sheets[0].doors) as Promise<DoorInfo[]>;
const rooms = (page: Page) => hook(page, (o) => o.editor.doc.sheets[0].rooms.map((r: any) => ({ id: r.id, name: r.name }))) as Promise<{ id: string; name: string }[]>;
const selection = (page: Page) => hook(page, (o: any) => [...o.editor.selection] as string[]);
const C = 32;

/** Clicks the map at (x, y) given in cells, with no nudge. */
async function clickAt(page: Page, cx: number, cy: number) {
  const p = await mapToPage(page, cx * C, cy * C);
  await page.mouse.move(p.x, p.y);
  await page.mouse.click(p.x, p.y);
}

test.describe('placing doors', () => {
  test('the Door tool puts a door on the wall under the pointer, snapped, selected, one undo step', async ({ page }) => {
    const errors = await openApp(page);
    await drawRoom(page, 1, 1, 7, 4);
    await page.keyboard.press('d');
    await expect(page.getByTestId('door-toolbar')).toBeVisible();
    await clickAt(page, 3.6, 1);
    const [door] = await doors(page);
    expect(door).toMatchObject({ side: 'n', offset: 2 * C, width: C, type: 'open', toRoomId: null });
    const layers = await hook(page, (o) => o.editor.activeSheet.layers.map((l: any) => ({ id: l.id, name: l.name })));
    expect(door!.layerId).toBe(layers.find((l: { name: string }) => l.name === 'Doors')!.id);
    expect(await selection(page)).toEqual([door!.id]);
    await expect(page.getByTestId('door-type')).toHaveValue('open');
    await expect.poll(() => hook(page, (o: any) => o.view.lastRender.doorsDrawn)).toBe(1);

    // A second door on the same spot is refused; away from walls nothing happens.
    await clickAt(page, 3.6, 1);
    await clickAt(page, 4, 2.5);
    expect(await doors(page)).toHaveLength(1);
    await page.keyboard.press('ControlOrMeta+z');
    expect(await doors(page)).toHaveLength(0);
    expect(errors).toEqual([]);
  });

  test('a door on a shared wall connects the two rooms; moving one room away makes it an exit', async ({ page }) => {
    await openApp(page);
    await drawRoom(page, 1, 1, 4, 4);
    await drag(page, await cellToPage(page, 4, 1, 3), await cellToPage(page, 8, 4, 3));
    const [a, b] = await rooms(page);
    await page.keyboard.press('d');
    await clickAt(page, 4, 2.5);
    const [door] = await doors(page);
    expect([door!.roomId, door!.toRoomId].sort()).toEqual([a!.id, b!.id].sort());
    await expect(page.getByTestId('door-connection')).toContainText('Room 1');
    await expect(page.getByTestId('door-connection')).toContainText('Room 2');

    // Move room 2 one cell right: the door is now an exit. Undo joins them again.
    await page.keyboard.press('v');
    await drag(page, await cellToPage(page, 6, 3, 0), await cellToPage(page, 7, 3, 0));
    const moved = (await doors(page))[0]!;
    expect(moved.toRoomId).toBeNull();
    await page.keyboard.press('ControlOrMeta+z');
    expect((await doors(page))[0]!.toRoomId).not.toBeNull();
  });

  test('door types, keys 1–6, and requirements (new key from the door, delete it in map settings)', async ({ page }) => {
    await openApp(page);
    await drawRoom(page, 1, 1, 7, 4);
    await page.keyboard.press('d');
    await page.keyboard.press('2');
    await expect(page.getByTestId('door-type-locked')).toHaveAttribute('aria-checked', 'true');
    await clickAt(page, 3.5, 4);
    let door = (await doors(page))[0]!;
    expect(door).toMatchObject({ type: 'locked', side: 's' });
    // A new key from the door's requirement list is made and picked in one step.
    const depth = await hook(page, (o) => o.editor.undoDepth);
    await page.getByTestId('door-requirement').selectOption('__new_key');
    door = (await doors(page))[0]!;
    const req = await hook(page, (o) => o.editor.doc.requirements[0]);
    expect(req).toMatchObject({ name: 'Key 1', kind: 'key' });
    expect(door.requirementId).toBe(req.id);
    expect(await hook(page, (o) => o.editor.undoDepth)).toBe(depth + 1);
    await page.getByTestId('requirement-name').fill('Red Key');
    await page.getByTestId('requirement-name').press('Enter');
    expect(await hook(page, (o) => o.editor.doc.requirements[0].name)).toBe('Red Key');

    // With the door selected, 6 makes it a gate.
    await page.keyboard.press('v');
    await page.keyboard.press('6');
    expect((await doors(page))[0]!.type).toBe('gate');

    // Deleting the requirement leaves the door needing nothing.
    await page.keyboard.press('Escape');
    await clickAt(page, 12, 8);
    await page.getByTestId('requirement-delete').click();
    expect((await doors(page))[0]!.requirementId).toBeNull();
    await page.keyboard.press('ControlOrMeta+z');
    expect((await doors(page))[0]!.requirementId).toBe(req.id);
  });
});

test.describe('doors follow their room', () => {
  test('resizing: doors stay put by default, or keep their proportion with the setting', async ({ page }) => {
    await openApp(page);
    await drawRoom(page, 2, 1, 8, 4); // 6 cells wide
    await page.keyboard.press('d');
    await clickAt(page, 4.5, 1); // door on the top wall, cells 4..5
    expect((await doors(page))[0]!.offset).toBe(2 * C);

    // Drag the left edge two cells left: the door stays where it is on the map.
    await page.keyboard.press('v');
    await clickAt(page, 5, 2.5);
    await drag(page, await mapToPage(page, 2 * C, 2.5 * C), await mapToPage(page, 0 * C, 2.5 * C));
    expect((await doors(page))[0]!.offset).toBe(4 * C);

    // Keep proportion: widen the room to the right from 8 to 16 cells (8 -> 16 wide); the door keeps its place along the wall.
    await clickAt(page, 12, 8);
    await page.getByTestId('door-resize').getByText('Keep proportion').click();
    await clickAt(page, 5, 2.5);
    await drag(page, await mapToPage(page, 8 * C, 2.5 * C), await mapToPage(page, 16 * C, 2.5 * C));
    const d = (await doors(page))[0]!;
    // Centre was at 4.5 of 8 cells; now at 9 of 16.
    expect((d.offset + d.width / 2) / C).toBeCloseTo(9);
  });

  test('drag a door along its wall; copies and deletes go with the room; hiding the Doors layer hides doors', async ({ page }) => {
    await openApp(page);
    await drawRoom(page, 1, 1, 9, 4);
    await page.keyboard.press('d');
    await clickAt(page, 2.5, 1);
    await page.keyboard.press('v');
    const depth = await hook(page, (o) => o.editor.undoDepth);
    await drag(page, await mapToPage(page, 2.5 * C, 1 * C), await mapToPage(page, 6.5 * C, 1.2 * C));
    expect((await doors(page))[0]!.offset).toBe(5 * C);
    expect(await hook(page, (o) => o.editor.undoDepth)).toBe(depth + 1);

    // Duplicate the room: its door is copied onto the copy.
    await clickAt(page, 5, 2.5);
    await page.keyboard.press('ControlOrMeta+d');
    const list = await doors(page);
    expect(list).toHaveLength(2);
    const roomIds = (await rooms(page)).map((r) => r.id);
    expect(new Set(list.map((d) => d.roomId))).toEqual(new Set(roomIds));

    // Delete the copy: its door goes too.
    await page.keyboard.press('Delete');
    expect(await doors(page)).toHaveLength(1);

    // Hide the Doors layer.
    await page.locator('[data-testid="layer-row"][data-layer="Doors"]').getByTestId('layer-visible').click();
    await expect.poll(() => hook(page, (o: any) => o.view.lastRender.doorsDrawn)).toBe(0);
    await clickAt(page, 6.5, 1);
    expect(await hook(page, (o: any) => [...o.editor.selection].some((id: string) => o.editor.index.isDoor(id)))).toBe(false);
  });

  test('the room inspector and the outliner list a room’s doors', async ({ page }) => {
    await openApp(page);
    await drawRoom(page, 1, 1, 7, 4);
    await page.keyboard.press('d');
    await clickAt(page, 2.5, 1);
    await page.keyboard.press('3');
    await clickAt(page, 1, 2.5);
    await page.keyboard.press('v');
    await clickAt(page, 4, 2.5);
    await expect(page.getByTestId('connection')).toHaveCount(2);
    await expect(page.getByTestId('connections')).toContainText('Breakable wall');
    await page.getByTestId('connection').first().click();
    expect((await selection(page))[0]).toBe((await doors(page))[0]!.id);

    // Outliner: open the room to list its doors; search finds door types.
    await page.locator('[data-testid="room-row"][data-name="Room 1"] .chev').click();
    await expect(page.getByTestId('door-row')).toHaveCount(2);
    await page.getByTestId('outliner-search').fill('breakable');
    await expect(page.getByTestId('door-row')).toHaveCount(1);
  });
});

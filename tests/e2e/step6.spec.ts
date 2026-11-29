import { expect, test, type Page } from '@playwright/test';
import { drag, drawRoom, hook, mapToPage, openApp } from '../support/app';
import { load } from '../shots/scene';

type IconInfo = { id: string; kind: string; x: number; y: number; size: number; roomId: string | null; givesRequirementId: string | null; label: string };
type NoteInfo = { id: string; kind: string; x: number; y: number; text: string; roomId: string | null; width: number; height: number };
const icons = (page: Page) => hook(page, (o) => o.editor.doc.sheets[0].icons) as Promise<IconInfo[]>;
const notes = (page: Page) => hook(page, (o) => o.editor.doc.sheets[0].notes) as Promise<NoteInfo[]>;
const selection = (page: Page) => hook(page, (o: any) => [...o.editor.selection] as string[]);
const lastRender = (page: Page) => hook(page, (o: any) => o.view.lastRender);
const C = 32;

async function at(page: Page, cx: number, cy: number) {
  return mapToPage(page, cx * C, cy * C);
}
async function clickAt(page: Page, cx: number, cy: number) {
  const p = await at(page, cx, cy);
  await page.mouse.move(p.x, p.y);
  await page.mouse.click(p.x, p.y);
}

/** Fires the browser's clipboard events the way Mod+C and Mod+V do, with a shared clipboard. */
async function clip(page: Page, type: 'copy' | 'paste') {
  await page.evaluate((type) => {
    const w = window as any;
    w.__clip ??= new DataTransfer();
    const dt: DataTransfer = type === 'paste' ? w.__clip : new DataTransfer();
    document.activeElement!.dispatchEvent(new ClipboardEvent(type, { clipboardData: dt, bubbles: true, cancelable: true }));
    if (type !== 'paste') {
      w.__clip = new DataTransfer();
      w.__clip.setData('text/plain', dt.getData('text/plain'));
    }
  }, type);
}

test.describe('icons', () => {
  test('the Icon tool places the picked icon in the middle of a cell, attached to the room, as one undo step', async ({ page }) => {
    const errors = await openApp(page);
    await drawRoom(page, 1, 1, 7, 5);
    await page.keyboard.press('i');
    await expect(page.getByTestId('icon-toolbar')).toBeVisible();
    await page.getByTestId('icon-kind-key').click();
    const depth = await hook(page, (o) => o.editor.undoDepth);
    await clickAt(page, 3.3, 2.8);
    const [icon] = await icons(page);
    const room = await hook(page, (o) => o.editor.doc.sheets[0].rooms[0].id);
    expect(icon).toMatchObject({ kind: 'key', x: 3.5 * C, y: 2.5 * C, size: C, roomId: room });
    expect(await selection(page)).toEqual([icon!.id]);
    expect(await hook(page, (o) => o.editor.undoDepth)).toBe(depth + 1);
    await expect.poll(async () => (await lastRender(page)).iconsDrawn).toBe(1);
    // The tool stays on for the next one; Esc goes back to Select.
    await clickAt(page, 9.5, 2.5);
    expect((await icons(page))[1]!.roomId).toBeNull();
    await page.keyboard.press('Escape');
    expect(await hook(page, (o: any) => o.view.toolId)).toBe('select');
    await expect(page.getByTestId('inspector-count')).toHaveText('icon');
    expect(errors).toEqual([]);
  });

  test('icons move with their room; dragging one out leaves it loose; handles resize it square', async ({ page }) => {
    await openApp(page);
    const { icons: [id] } = await load(page, { rooms: [{ name: 'Hall', parts: [[1, 1, 6, 4]] }], icons: [{ kind: 'boss', at: [2.5, 2.5] }] });
    await page.evaluate(() => (window as any).__omnia.view.setCamera({ x: -32, y: -32, zoom: 1 }));
    // Drag the room by its empty corner: the icon comes along.
    await drag(page, await at(page, 5.5, 4.5), await at(page, 7.5, 4.5));
    expect((await icons(page))[0]).toMatchObject({ x: 4.5 * C, y: 2.5 * C });
    // Drag the icon out of the room.
    await drag(page, await at(page, 4.5, 2.5), await at(page, 14.5, 2.5));
    const loose = (await icons(page))[0]!;
    expect(loose).toMatchObject({ x: 14.5 * C, roomId: null });
    expect(await selection(page)).toEqual([id]);
    await expect(page.getByTestId('loose-head')).toBeVisible();
    // Resize from the bottom-right corner handle: still square.
    await drag(page, await at(page, 15, 3), await at(page, 16, 3.6));
    const big = (await icons(page))[0]!;
    expect(big.size).toBe(2 * C);
    expect([big.x, big.y]).toEqual([15 * C, 3 * C]);
  });

  test('copying an icon on its own, deleting icons, and the selection box picking loose icons', async ({ page }) => {
    await openApp(page);
    await load(page, {
      rooms: [{ name: 'Hall', parts: [[1, 1, 4, 4]] }],
      icons: [
        { kind: 'enemy', at: [2.5, 2.5] },
        { kind: 'save', at: [8.5, 2.5] },
      ],
    });
    await page.evaluate(() => (window as any).__omnia.view.setCamera({ x: -32, y: -32, zoom: 1 }));
    // A box around both picks the loose save point, and the room (which brings its enemy along).
    await drag(page, await at(page, 0.5, 0.5), await at(page, 9.5, 5.5));
    const sel = await selection(page);
    const all = await icons(page);
    expect(sel).toContain(all[1]!.id);
    expect(sel).not.toContain(all[0]!.id);
    // Copy the save point alone and paste it.
    await clickAt(page, 8.5, 2.5);
    await clip(page, 'copy');
    await clip(page, 'paste');
    expect(await icons(page)).toHaveLength(3);
    const pasted = (await icons(page))[2]!;
    expect(pasted).toMatchObject({ kind: 'save', x: 9.5 * C, y: 3.5 * C });
    expect(await selection(page)).toEqual([pasted.id]);
    await page.keyboard.press('Delete');
    expect(await icons(page)).toHaveLength(2);
  });
});

test.describe('text', () => {
  test('the Text tool types a label in place; double-click edits it; an empty new label is not added', async ({ page }) => {
    const errors = await openApp(page);
    await page.keyboard.press('t');
    await expect(page.getByTestId('text-toolbar')).toBeVisible();
    // Clicking and typing nothing adds nothing.
    await clickAt(page, 2, 2);
    await expect(page.getByTestId('text-overlay')).toBeFocused();
    await page.keyboard.press('Enter');
    expect(await notes(page)).toHaveLength(0);
    await page.keyboard.press('t');
    await clickAt(page, 2, 2);
    await expect(page.getByTestId('text-overlay')).toBeFocused();
    await page.keyboard.type('The Old Well');
    const depth = await hook(page, (o) => o.editor.undoDepth);
    await page.keyboard.press('Enter');
    const [label] = await notes(page);
    expect(label).toMatchObject({ kind: 'label', text: 'The Old Well', x: 2 * C });
    expect(await hook(page, (o) => o.editor.undoDepth)).toBe(depth + 1);
    expect(await hook(page, (o: any) => o.view.toolId)).toBe('select');
    await expect(page.getByTestId('note-text')).toHaveValue('The Old Well');
    await expect.poll(async () => (await lastRender(page)).notesDrawn).toBe(1);

    // Double-click to edit it on the map; Esc finishes.
    const p = await at(page, 2.4, 2);
    await page.mouse.dblclick(p.x, p.y);
    await expect(page.getByTestId('text-overlay')).toBeFocused();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type('Dry Well');
    await page.keyboard.press('Escape');
    expect((await notes(page))[0]!.text).toBe('Dry Well');
    await page.keyboard.press('ControlOrMeta+z');
    expect((await notes(page))[0]!.text).toBe('The Old Well');
    expect(errors).toEqual([]);
  });

  test('a sticky note keeps new lines, finishes with Mod+Enter, attaches to its room and can be resized', async ({ page }) => {
    await openApp(page);
    await drawRoom(page, 1, 1, 10, 8);
    await page.keyboard.press('t');
    await page.getByTestId('note-kind-sticky').click();
    await clickAt(page, 2, 2);
    await expect(page.getByTestId('text-overlay')).toBeFocused();
    await page.keyboard.type('Boss arena');
    await page.keyboard.press('Enter');
    await page.keyboard.type('needs a second exit');
    await page.keyboard.press('ControlOrMeta+Enter');
    const [n] = await notes(page);
    const room = await hook(page, (o) => o.editor.doc.sheets[0].rooms[0].id);
    expect(n).toMatchObject({ kind: 'sticky', text: 'Boss arena\nneeds a second exit', width: 5 * C, height: 3 * C, roomId: room });
    await drag(page, await at(page, 7, 5), await at(page, 8, 6));
    expect((await notes(page))[0]).toMatchObject({ width: 6 * C, height: 4 * C });
  });
});

test.describe('tethers', () => {
  test('setting what an icon gives draws a tether to the door; L shows only the selection’s', async ({ page }) => {
    await openApp(page);
    const { icons: [key], doors: [door] } = await load(page, {
      requirements: [{ name: 'Red Key', color: '#ff6b9e', kind: 'key' }],
      rooms: [
        { name: 'Hall', parts: [[1, 1, 6, 4]] },
        { name: 'Vault', parts: [[7, 1, 4, 4]] },
      ],
      doors: [{ room: 'Hall', side: 'e', offset: 1, type: 'locked', requirement: 'Red Key' }],
      icons: [{ kind: 'key', at: [2.5, 2.5] }],
    });
    await page.evaluate(() => (window as any).__omnia.view.setCamera({ x: -32, y: -32, zoom: 1 }));
    await clickAt(page, 2.5, 2.5);
    await expect(page.getByTestId('door-found-at')).toHaveCount(0);
    const reqId = await hook(page, (o) => o.editor.doc.requirements[0].id);
    await page.getByTestId('icon-gives').selectOption(reqId);
    expect((await icons(page))[0]!.givesRequirementId).toBe(reqId);
    await expect.poll(async () => (await lastRender(page)).tethersDrawn).toBe(1);
    await expect(page.getByTestId('icon-opens')).toContainText('Locked in Hall');

    // L: only the selection's tethers. With nothing selected, none. (The first Esc leaves the list.)
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await page.keyboard.press('l');
    await expect(page.getByTestId('tethers-toggle')).toHaveAttribute('aria-pressed', 'false');
    await expect.poll(async () => (await lastRender(page)).tethersDrawn).toBe(0);
    await page.evaluate((id) => (window as any).__omnia.editor.setSelection([id]), door);
    await expect.poll(async () => (await lastRender(page)).tethersDrawn).toBe(1);
    await expect(page.getByTestId('door-found-at')).toContainText('Key in Hall');
    // The setting is kept on this computer.
    expect(await hook(page, (o: any) => o.prefs.get().showTethers)).toBe(false);
    await page.getByTestId('tethers-toggle').click();
    expect(await hook(page, (o: any) => o.prefs.get().showTethers)).toBe(true);
    expect(key).toBeTruthy();
  });

  test('the outliner lists keys and abilities nothing gives, and selects the doors that need them', async ({ page }) => {
    await openApp(page);
    const { doors } = await load(page, {
      requirements: [{ name: 'Dash', color: '#5ef0e0', kind: 'ability' }],
      rooms: [{ name: 'Hall', parts: [[1, 1, 6, 4]] }],
      doors: [
        { room: 'Hall', side: 'e', offset: 1, type: 'gate', requirement: 'Dash' },
        { room: 'Hall', side: 'n', offset: 2, type: 'gate', requirement: 'Dash' },
      ],
    });
    await expect(page.getByTestId('unsourced-head')).toBeVisible();
    await page.getByTestId('unsourced-row').click();
    expect((await selection(page)).sort()).toEqual([...doors].sort());
  });
});

import { expect, test, type Page } from '@playwright/test';
import { drag, drawRoom, hook, mapToPage, openApp } from '../support/app';
import { CURRENT_SCHEMA_VERSION } from '../../src/model/schema';
import { load } from '../shots/scene';

const C = 32;
const sheetNames = (page: Page) => hook(page, (o) => o.editor.doc.sheets.map((s: any) => s.name)) as Promise<string[]>;
const activeName = (page: Page) => hook(page, (o) => o.editor.activeSheet.name) as Promise<string>;
const rooms = (page: Page) =>
  hook(page, (o) => o.editor.activeSheet.rooms.map((r: any) => [r.name, r.parts[0].x / 32, r.parts[0].y / 32])) as Promise<[string, number, number][]>;
const at = (page: Page, cx: number, cy: number) => mapToPage(page, cx * C, cy * C);

/**
 * Stand-ins for Chrome's file pickers (Playwright cannot click the real
 * ones). Files live in `window.__files` by name; `window.__nextOpen` names
 * the file the open picker returns (none: the person cancels).
 */
async function fakePickers(page: Page) {
  await page.addInitScript(() => {
    const w = window as any;
    w.__files = {};
    w.__picks = [];
    const handle = (name: string) => ({
      kind: 'file',
      name,
      async getFile() {
        return new File([w.__files[name] ?? ''], name);
      },
      async createWritable() {
        let text = '';
        return {
          async write(d: string) {
            text += d;
          },
          async close() {
            w.__files[name] = text;
          },
        };
      },
      async queryPermission() {
        return 'granted';
      },
    });
    w.showSaveFilePicker = async (o: any) => {
      w.__picks.push(`save ${o.suggestedName}`);
      return handle(w.__nextSave ?? o.suggestedName);
    };
    w.showOpenFilePicker = async () => {
      w.__picks.push('open');
      if (!w.__nextOpen) throw new DOMException('The user aborted a request.', 'AbortError');
      return [handle(w.__nextOpen)];
    };
  });
}

test.describe('sheets', () => {
  test('tabs add, show, rename, duplicate, reorder and delete sheets; each keeps its own view; all undoable', async ({ page }) => {
    const errors = await openApp(page);
    await drawRoom(page, 1, 1, 5, 4);
    await page.evaluate(() => (window as any).__omnia.view.setCamera({ x: -100, y: -50, zoom: 1.5 }));
    await page.getByTestId('sheet-add').click();
    expect(await sheetNames(page)).toEqual(['World', 'Sheet 2']);
    expect(await activeName(page)).toBe('Sheet 2');
    expect(await rooms(page)).toEqual([]);
    await expect(page.getByTestId('sheet-tab').nth(1)).toHaveAttribute('aria-selected', 'true');
    // Back to World: its camera and room are as they were.
    await page.getByTestId('sheet-tab').first().click();
    expect(await hook(page, (o) => o.view.camera)).toEqual({ x: -100, y: -50, zoom: 1.5 });
    expect(await rooms(page)).toHaveLength(1);

    // Rename by double-click.
    await page.getByTestId('sheet-tab').nth(1).getByTestId('sheet-name').dblclick();
    await page.getByTestId('sheet-name-input').fill('Caves');
    await page.getByTestId('sheet-name-input').press('Enter');
    expect(await sheetNames(page)).toEqual(['World', 'Caves']);

    // Duplicate World from its menu: the copy is shown, with a copy of the room.
    await page.getByTestId('sheet-tab').first().click({ button: 'right' });
    await page.getByTestId('sheet-duplicate').click();
    expect(await sheetNames(page)).toEqual(['World', 'World copy', 'Caves']);
    expect(await activeName(page)).toBe('World copy');
    expect((await rooms(page))[0]![0]).toBe('Room 1');

    // Drag Caves to the front.
    await page.getByTestId('sheet-tab').nth(2).dragTo(page.getByTestId('sheet-tab').first(), { targetPosition: { x: 4, y: 10 } });
    expect(await sheetNames(page)).toEqual(['Caves', 'World', 'World copy']);

    // Delete the shown sheet: its neighbour is shown. The last sheet cannot be deleted.
    await page.getByTestId('sheet-tab').nth(2).click({ button: 'right' });
    await page.getByTestId('sheet-delete').click();
    expect(await sheetNames(page)).toEqual(['Caves', 'World']);
    expect(await activeName(page)).toBe('World');

    // Undo all four, one step each.
    for (let i = 0; i < 4; i++) await page.keyboard.press('ControlOrMeta+z');
    expect(await sheetNames(page)).toEqual(['World', 'Sheet 2']);
    await page.getByTestId('sheet-tab').first().click({ button: 'right' });
    await page.getByTestId('sheet-tab').nth(1).click({ button: 'right' });
    await expect(page.getByTestId('sheet-delete')).toBeEnabled();
    await page.keyboard.press('Escape');
    expect(errors).toEqual([]);
  });

  test('undoing an edit made on another sheet shows that sheet', async ({ page }) => {
    await openApp(page);
    await drawRoom(page, 1, 1, 5, 4);
    await page.getByTestId('sheet-add').click();
    await drawRoom(page, 2, 2, 4, 4);
    await page.getByTestId('sheet-tab').first().click();
    // Undo the room drawn on Sheet 2: Sheet 2 comes into view.
    await page.keyboard.press('ControlOrMeta+z');
    expect(await activeName(page)).toBe('Sheet 2');
    expect(await rooms(page)).toEqual([]);
  });
});

test.describe('presets', () => {
  test('Mod+Shift+P saves the selection and names it in the drawer; dragging the card places a copy', async ({ page }) => {
    const errors = await openApp(page);
    const { rooms: ids } = await load(page, {
      rooms: [
        { name: 'Arena', parts: [[1, 1, 5, 4]] },
        { name: 'Corridor', parts: [[6, 2, 3, 2]] },
      ],
      doors: [{ room: 'Arena', side: 'e', offset: 1 }],
      icons: [{ kind: 'boss', at: [3.5, 2.5] }],
    });
    await page.evaluate(() => (window as any).__omnia.view.setCamera({ x: -32, y: -32, zoom: 1 }));
    await page.evaluate((ids) => (window as any).__omnia.editor.setSelection(ids), [ids['Arena'], ids['Corridor']]);
    await page.getByTestId('canvas').focus();
    await page.keyboard.press('ControlOrMeta+Shift+p');
    await expect(page.getByTestId('presets-drawer')).toBeVisible();
    await expect(page.getByTestId('preset-name-input')).toBeFocused();
    await page.keyboard.type('Boss wing');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('preset-card')).toHaveAttribute('data-name', 'Boss wing');
    expect(await hook(page, (o) => o.editor.doc.presets.length)).toBe(1);

    // Drag the card onto the map; the pointer holds the preset by its middle.
    const card = (await page.getByTestId('preset-card').boundingBox())!;
    const depth = await hook(page, (o) => o.editor.undoDepth);
    const drop = await at(page, 16, 3);
    await drag(page, { x: card.x + 30, y: card.y + 30 }, drop, 12);
    const all = await rooms(page);
    expect(all).toHaveLength(4);
    // 8 x 4 cells, centred on (16, 3): top-left at (12, 1).
    expect(all.slice(2)).toEqual([
      ['Arena', 12, 1],
      ['Corridor', 17, 2],
    ]);
    expect(await hook(page, (o) => o.editor.undoDepth)).toBe(depth + 1);
    expect(await hook(page, (o) => o.editor.activeSheet.doors.length)).toBe(2);
    expect(await hook(page, (o) => o.editor.activeSheet.icons.filter((i: any) => i.roomId).length)).toBe(2);
    expect(await hook(page, (o) => o.editor.selection.size)).toBe(3);

    // Esc during a drag places nothing.
    await page.mouse.move(card.x + 30, card.y + 30);
    await page.mouse.down();
    await page.mouse.move(drop.x, drop.y + 200, { steps: 6 });
    await page.keyboard.press('Escape');
    await page.mouse.up();
    expect(await rooms(page)).toHaveLength(4);
    expect(await hook(page, (o) => o.editor.hasPreview)).toBe(false);
    expect(errors).toEqual([]);
  });

  test('preset libraries export to a file and import into another project with unique names', async ({ page }) => {
    await fakePickers(page);
    await openApp(page);
    await drawRoom(page, 1, 1, 5, 4);
    await page.keyboard.press('Escape');
    await page.keyboard.press('ControlOrMeta+Shift+p');
    await page.keyboard.press('Enter');
    await page.getByTestId('presets-export').click();
    await expect.poll(() => page.evaluate(() => Object.keys((window as any).__files))).toEqual(['Untitled world presets.omnia-presets.json']);
    const lib = await page.evaluate(() => JSON.parse(Object.values((window as any).__files)[0] as string));
    expect(lib).toMatchObject({ format: 'omnia-presets', schemaVersion: CURRENT_SCHEMA_VERSION, presets: [{ name: 'Room 1' }] });
    await page.evaluate(() => ((window as any).__nextOpen = 'Untitled world presets.omnia-presets.json'));
    await page.getByTestId('presets-import').click();
    await expect(page.getByTestId('preset-card')).toHaveCount(2);
    await expect(page.getByTestId('preset-card').nth(1)).toHaveAttribute('data-name', 'Room 1 (2)');
  });
});

test.describe('autosave, recovery and files', () => {
  test('the project is autosaved and reopens after a reload, with its sheets and presets', async ({ page }) => {
    await openApp(page);
    await drawRoom(page, 1, 1, 5, 4);
    await page.getByTestId('sheet-add').click();
    await expect.poll(() => hook(page, (o: any) => o.autosaver.state)).toBe('saved');
    await page.reload();
    await page.waitForFunction(() => (window as any).__omnia?.view);
    expect(await sheetNames(page)).toEqual(['World', 'Sheet 2']);
    expect(await hook(page, (o) => o.editor.doc.sheets[0].rooms.length)).toBe(1);
    // Never saved to a file: shown as unsaved.
    await expect(page.getByTestId('dirty-dot')).toBeVisible();
    expect(await page.title()).toBe('● Untitled world – Omnia');
  });

  test('New keeps the old project as a snapshot, and Recover brings it back', async ({ page }) => {
    await openApp(page);
    await drawRoom(page, 1, 1, 5, 4);
    await page.getByTestId('file-menu').click();
    await page.getByTestId('file-new').click();
    await expect.poll(() => hook(page, (o) => o.editor.doc.sheets[0].rooms.length)).toBe(0);
    expect(await hook(page, (o) => o.editor.canUndo)).toBe(false);
    await page.getByTestId('file-menu').click();
    await page.getByTestId('file-recover').click();
    await expect(page.getByTestId('recover')).toBeVisible();
    await expect(page.getByTestId('recover-restore')).toHaveCount(1);
    await expect(page.getByTestId('recover')).toContainText('Before starting a new world');
    await page.getByTestId('recover-restore').click();
    await expect.poll(() => hook(page, (o) => o.editor.doc.sheets[0].rooms.length)).toBe(1);
    // The empty project it replaced is a snapshot too.
    await page.getByTestId('file-menu').click();
    await page.getByTestId('file-recover').click();
    await expect(page.getByTestId('recover-restore')).toHaveCount(2);
  });

  test('Mod+S asks where the first time, then writes to the same file; Save As asks again; Open replaces the map', async ({ page }) => {
    await fakePickers(page);
    await openApp(page);
    await drawRoom(page, 1, 1, 5, 4);
    await page.keyboard.press('ControlOrMeta+s');
    await expect.poll(() => page.evaluate(() => (window as any).__picks)).toEqual(['save Untitled world.omnia.json']);
    const file = await page.evaluate(() => JSON.parse((window as any).__files['Untitled world.omnia.json']));
    expect(file).toMatchObject({ format: 'omnia-project', schemaVersion: CURRENT_SCHEMA_VERSION });
    expect(file.sheets[0].rooms).toHaveLength(1);
    await expect(page.getByTestId('dirty-dot')).toHaveCount(0);
    expect(await page.title()).toBe('Untitled world – Omnia');

    // A second save writes straight to the file.
    await drawRoom(page, 6, 1, 9, 4);
    await expect(page.getByTestId('dirty-dot')).toBeVisible();
    await page.keyboard.press('ControlOrMeta+s');
    await expect.poll(() => page.evaluate(() => JSON.parse((window as any).__files['Untitled world.omnia.json']).sheets[0].rooms.length)).toBe(2);
    expect(await page.evaluate(() => (window as any).__picks.length)).toBe(1);
    await page.getByTestId('file-menu').click();
    await expect(page.getByTestId('file-status')).toHaveText('Untitled world.omnia.json · saved');
    await page.keyboard.press('Escape');

    // Save As asks for a new file.
    await page.evaluate(() => ((window as any).__nextSave = 'Copy.omnia.json'));
    await page.keyboard.press('ControlOrMeta+Shift+s');
    await expect.poll(() => page.evaluate(() => Object.keys((window as any).__files).sort())).toEqual(['Copy.omnia.json', 'Untitled world.omnia.json']);

    // Open the first file after removing a room: the map is replaced, history starts fresh.
    await page.keyboard.press('Escape');
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.press('Delete');
    await page.evaluate(() => ((window as any).__nextOpen = 'Untitled world.omnia.json'));
    await page.keyboard.press('ControlOrMeta+o');
    await expect.poll(() => hook(page, (o) => o.editor.doc.sheets[0].rooms.length)).toBe(2);
    expect(await hook(page, (o) => o.editor.canUndo)).toBe(false);
    await expect(page.getByTestId('dirty-dot')).toHaveCount(0);

    // Said once the opened world is stored; only then is opening finished.
    await expect(page.locator('.statusbar')).toContainText('Opened Untitled world.omnia.json');

    // A file that is not a project leaves the map as it was.
    await page.evaluate(() => {
      const w = window as any;
      w.__files['notes.json'] = '{"hello": 1}';
      w.__nextOpen = 'notes.json';
    });
    await page.keyboard.press('ControlOrMeta+o');
    await expect(page.locator('.statusbar')).toContainText('Could not open notes.json');
    expect(await hook(page, (o) => o.editor.doc.sheets[0].rooms.length)).toBe(2);
  });

  test('without Chrome’s file access, Save downloads the project file', async ({ page }) => {
    await page.addInitScript(() => {
      delete (window as any).showSaveFilePicker;
      delete (window as any).showOpenFilePicker;
      delete (Window.prototype as any).showSaveFilePicker;
      delete (Window.prototype as any).showOpenFilePicker;
    });
    await openApp(page);
    await drawRoom(page, 1, 1, 5, 4);
    const download = page.waitForEvent('download');
    await page.keyboard.press('ControlOrMeta+s');
    const d = await download;
    expect(d.suggestedFilename()).toBe('Untitled world.omnia.json');
  });
});

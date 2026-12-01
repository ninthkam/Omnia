import { test, type Page } from '@playwright/test';
import { openApp } from '../support/app';
import { canvasBox, H, load, place, shot as shotTo, W } from './scene';

/** Pictures for the step 7 "What's new" slides. Run with `npm run shots -- tests/shots/step7.spec.ts`. */

const OUT = 'public/whats-new/step-7';
const shot = (page: Page, name: string, clip: Parameters<typeof shotTo>[3], keepPointer = false) => shotTo(page, OUT, name, clip, keepPointer);

test.describe.configure({ mode: 'serial' });

test.beforeEach(async ({ page }) => {
  await openApp(page, { minimap: false });
});

const SCENE = {
  regions: [
    { name: 'Mossy Vale', color: '#7cf29c' },
    { name: 'Sunken Halls', color: '#5ad1ff' },
  ],
  rooms: [
    { name: 'Moss Hall', parts: [[1, 2, 6, 4]] as [number, number, number, number][], region: 'Mossy Vale' },
    { name: 'Lake', parts: [[7, 3, 4, 3]] as [number, number, number, number][], region: 'Mossy Vale' },
    { name: 'Well', parts: [[11, 1, 3, 6]] as [number, number, number, number][], region: 'Sunken Halls' },
  ],
  doors: [
    { room: 'Moss Hall', side: 'e' as const, offset: 2 },
    { room: 'Lake', side: 'e' as const, offset: 1 },
  ],
  icons: [
    { kind: 'save' as const, at: [3.5, 4.5] as [number, number] },
    { kind: 'enemy' as const, at: [8.5, 4.5] as [number, number] },
  ],
};

async function rename(page: Page, name: string) {
  await page.evaluate((name) => (window as any).__omnia.session.rename(name), name);
}

test('file', async ({ page }) => {
  await load(page, SCENE);
  await rename(page, 'Deep Hollow');
  await page.evaluate(() => {
    const o = (window as any).__omnia;
    // As if the project had been saved to a file and then edited.
    (o.session as any)._fileName = 'Deep Hollow.omnia.json';
  });
  const c = await canvasBox(page);
  await place(page, 0, 0, c.x + 60, c.y + 60, 1.2);
  await page.getByTestId('file-menu').click();
  await shot(page, 'file', { x: 0, y: 0, width: W, height: H });
});

test('sheets', async ({ page }) => {
  await load(page, SCENE);
  await page.evaluate(async () => {
    const o = (window as any).__omnia;
    const path = '/src/commands/sheets.ts';
    const { addSheet } = await import(/* @vite-ignore */ path);
    const settings = '/src/commands/settings.ts';
    const { setSheetProps } = await import(/* @vite-ignore */ settings);
    o.editor.dispatch(setSheetProps(o.editor.doc, o.editor.activeSheetId, { name: 'Upper Caverns' }));
    o.editor.dispatch(addSheet(o.editor.doc));
    o.editor.dispatch(addSheet(o.editor.doc));
    const [, b, c] = o.editor.doc.sheets;
    o.editor.dispatch(setSheetProps(o.editor.doc, b.id, { name: 'Sunken City' }));
    o.editor.dispatch(setSheetProps(o.editor.doc, c.id, { name: 'Sheet 3' }));
  });
  const c = await canvasBox(page);
  const tabs = (await page.getByTestId('sheet-tabs').boundingBox())!;
  const top = tabs.y + tabs.height - H;
  await place(page, 0.5, 0.5, c.x, top, 1.25);
  // Rename the sheet being shown, so its map is in the picture.
  await page.getByTestId('sheet-tab').nth(0).getByTestId('sheet-name').dblclick();
  await page.getByTestId('sheet-name-input').fill('Forgotten Caverns');
  await shot(page, 'sheets', { x: c.x, y: top, width: W, height: H }, true);
});

test('presets', async ({ page }) => {
  const { rooms } = await load(page, SCENE);
  // Three presets: the hall with its save point, the lake, and the well.
  await page.evaluate(async (ids) => {
    const o = (window as any).__omnia;
    const path = '/src/editor/presets.ts';
    const { addPresets, presetFromSelection } = await import(/* @vite-ignore */ path);
    for (const [names, label] of [
      [['Moss Hall', 'Lake'], 'Mossy pair'],
      [['Lake'], 'Lake'],
      [['Well'], 'Deep well'],
    ] as const) {
      o.editor.setSelection(names.map((n: string) => ids[n]));
      o.editor.dispatch(addPresets(o.editor.doc, [presetFromSelection(o.editor, label)]));
    }
    o.editor.setSelection([]);
    o.prefs.set({ presetsOpen: true });
  }, rooms);
  const c = await canvasBox(page);
  const drawer = (await page.getByTestId('presets-drawer').boundingBox())!;
  const clip = { x: c.x, y: drawer.y + drawer.height - 450, width: 800, height: 450 };
  await place(page, 0.5, 0.5, clip.x, clip.y, 1);
  const card = (await page.getByTestId('preset-card').first().boundingBox())!;
  await page.mouse.move(card.x + 40, card.y + 40);
  await page.mouse.down();
  await page.mouse.move(clip.x + 600, clip.y + 120, { steps: 10 });
  await shot(page, 'presets', clip, true);
  await page.mouse.up();
});

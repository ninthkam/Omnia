import { expect, test, type Page } from '@playwright/test';
import { drag, mapToPage, openApp } from '../support/app';
import { givePhoto } from '../support/pictures';
import { load, type Scene } from '../shots/scene';

const C = 32;
const T = 8;
type Terrain = NonNullable<Scene['rooms'][number]['terrain']>;
const settle = (page: Page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

/** A hall of 48 × 24 tiles at (10, 10), opened as a level. */
async function openHall(page: Page, terrain: Terrain = {}) {
  const errors = await openApp(page, { minimap: false });
  const ids = await load(page, { rooms: [{ name: 'Hall', parts: [[10, 10, 12, 6]], color: '#5ad1ff', terrain }] });
  await page.evaluate((id) => (window as any).__omnia.editor.setSelection([id]), ids.rooms.Hall!);
  await page.getByTestId('canvas').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('level-bar')).toBeVisible();
  await settle(page);
  return errors;
}

const at = (page: Page, col: number, row: number) => mapToPage(page, 10 * C + col * T, 10 * C + row * T);
const elements = (page: Page): Promise<any[]> => page.evaluate(() => (window as any).__omnia.editor.doc.sheets[0].rooms[0].level?.elements ?? []);
const photos = async (page: Page) => (await elements(page)).filter((e) => e.type === 'trace');
const selection = (page: Page): Promise<string[]> => page.evaluate(() => [...(window as any).__omnia.editor.elementSelection]);
const pictures = (page: Page): Promise<any[]> => page.evaluate(() => (window as any).__omnia.editor.doc.pictures);
async function click(page: Page, col: number, row: number) {
  const p = await at(page, col, row);
  await page.mouse.click(p.x, p.y);
}
/** The colour drawn at a tile: how much red and blue there is. */
async function colour(page: Page, col: number, row: number) {
  const p = await at(page, col, row);
  await settle(page);
  return page.evaluate(({ x, y }) => {
    const canvas = (window as any).__omnia.view.canvas as HTMLCanvasElement;
    const r = canvas.getBoundingClientRect();
    const k = canvas.width / r.width;
    const [red, , blue] = canvas.getContext('2d')!.getImageData(Math.round((x - r.left) * k), Math.round((y - r.top) * k), 1, 1).data;
    return red! > blue! + 40 ? 'red' : blue! > red! + 60 ? 'blue' : 'none';
  }, p);
}

test('a photo is added, lined up by hand and put away, and then does not get in the way', async ({ page }) => {
  const errors = await openHall(page, { blocks: [[[4, 20, 6, 2]]] });
  await givePhoto(page);
  await expect(page.getByTestId('photo-row')).toHaveCount(1);
  let [e] = await photos(page);
  // 400 × 200 fills a room of 48 × 24 tiles.
  expect([e.x, e.y, e.width, e.height]).toEqual([0, 0, 48 * T, 24 * T]);
  expect(await selection(page)).toEqual([e.id]);
  await expect.poll(() => colour(page, 11.4, 7.4)).toBe('red');
  expect(await colour(page, 36.4, 7.4)).toBe('blue');
  // By a corner, in proportion, then by its middle, off the tiles.
  await drag(page, await at(page, 48, 24), await at(page, 24, 12));
  [e] = await photos(page);
  expect([e.width / T, e.height / T].map(Math.round)).toEqual([24, 12]);
  await drag(page, await at(page, 10, 6), await at(page, 13.3, 8.3));
  [e] = await photos(page);
  expect(e.x / T).toBeCloseTo(3.3, 0);
  expect(Number.isInteger(e.x / T)).toBe(false);
  await page.getByTestId('photo-turn').click();
  [e] = await photos(page);
  expect([e.width / T, e.height / T, e.turns].map(Math.round)).toEqual([12, 24, 1]);
  await page.getByTestId('photo-adjust').click();
  expect(await selection(page)).toEqual([]);
  // A click and a drag in the photo act on what is drawn, not on the photo.
  await click(page, 15, 10);
  expect(await selection(page)).toEqual([]);
  await click(page, 6, 21);
  expect(await selection(page)).toHaveLength(1);
  expect(await selection(page)).not.toEqual([e.id]);
  expect(errors).toEqual([]);
});

test('it goes behind the ground or in front of it, with an opacity, as undoable steps', async ({ page }) => {
  await openHall(page, { blocks: [[[4, 4, 10, 10]]] });
  await givePhoto(page);
  await expect.poll(() => colour(page, 2.4, 2.4)).toBe('red');
  expect(await colour(page, 8.4, 8.4)).not.toBe('red');
  await page.getByTestId('photo-front').click();
  await expect.poll(() => colour(page, 8.4, 8.4)).toBe('red');
  const slider = page.getByTestId('photo-opacity');
  await slider.focus();
  await slider.press('Home');
  await expect.poll(async () => (await photos(page))[0].opacity).toBe(0.05);
  expect(await colour(page, 8.4, 8.4)).not.toBe('red');
  await page.getByTestId('canvas').focus();
  await page.keyboard.press('ControlOrMeta+z');
  await page.keyboard.press('ControlOrMeta+z');
  expect((await photos(page))[0]).toMatchObject({ opacity: 0.5, front: false });
  await page.keyboard.press('ControlOrMeta+z');
  expect(await photos(page)).toEqual([]);
  expect(await pictures(page)).toEqual([]);
});

test('U hides photos, and adding one shows them again', async ({ page }) => {
  await openHall(page);
  await expect(page.getByTestId('photos-toggle')).toHaveCount(0);
  await givePhoto(page);
  await expect.poll(() => colour(page, 11.4, 7.4)).toBe('red');
  await page.getByTestId('canvas').focus();
  await page.keyboard.press('u');
  expect(await selection(page)).toEqual([]);
  await expect.poll(() => colour(page, 11.4, 7.4)).toBe('none');
  // Adjusting a hidden photo shows it too.
  await page.getByTestId('photo-adjust').click();
  await expect.poll(() => colour(page, 11.4, 7.4)).toBe('red');
  await page.getByTestId('canvas').focus();
  await page.keyboard.press('u');
  await givePhoto(page, 'Another.png', 300, 200);
  await expect(page.getByTestId('photo-row')).toHaveCount(2);
  await expect(page.getByTestId('photos-toggle')).toHaveAttribute('aria-pressed', 'true');
});

test('a dropped photo lands under the pointer, a large one is shrunk, and other files are refused', async ({ page }) => {
  const errors = await openHall(page);
  const drop = (name: string, type: string, width: number, p: { x: number; y: number }) =>
    page.evaluate(
      async ({ name, type, width, p }) => {
        const c = document.createElement('canvas');
        c.width = width;
        c.height = width / 2;
        c.getContext('2d')!.fillRect(0, 0, 10, 10);
        const blob = await new Promise<Blob>((r) => c.toBlob((b) => r(b!), 'image/png'));
        const dt = new DataTransfer();
        dt.items.add(new File([type.startsWith('image') ? blob : 'text'], name, { type }));
        const canvas = document.querySelector('[data-testid=canvas]')!;
        const init = { dataTransfer: dt, clientX: p.x, clientY: p.y, bubbles: true, cancelable: true };
        const over = new DragEvent('dragover', init);
        canvas.dispatchEvent(over);
        canvas.dispatchEvent(new DragEvent('drop', init));
        return over.defaultPrevented;
      },
      { name, type, width, p },
    );
  expect(await drop('notes.txt', 'text/plain', 10, await at(page, 10, 10))).toBe(true);
  await expect(page.getByTestId('status')).toContainText('Only pictures');
  await drop('Huge.png', 'image/png', 5000, await at(page, 10, 10));
  await expect(page.getByTestId('photo-row')).toHaveCount(1);
  const [e] = await photos(page);
  expect([(e.x + e.width / 2) / T, (e.y + e.height / 2) / T].map(Math.round)).toEqual([10, 10]);
  expect((await pictures(page))[0]).toMatchObject({ name: 'Huge', width: 2000, height: 1000 });
  expect((await pictures(page))[0].data).toMatch(/^data:image\/webp;base64,/);
  // On the map there is nothing to draw over.
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('level-bar')).toBeHidden();
  await drop('Map.png', 'image/png', 10, await at(page, 10, 10));
  await expect(page.getByTestId('status')).toContainText('Open a level first');
  expect(errors).toEqual([]);
});

test('a photo is saved with the world, and a file Chrome cannot open says so', async ({ page }) => {
  await openHall(page);
  await page.getByTestId('photo-file').setInputFiles({ name: 'IMG_1.heic', mimeType: 'image/heic', buffer: Buffer.from('not a picture') });
  await expect(page.getByTestId('status')).toContainText('can’t open IMG_1.heic');
  await givePhoto(page);
  await expect(page.getByTestId('photo-row')).toHaveCount(1);
  await page.evaluate(() => (window as any).__omnia.autosaver.flush());
  const json = await page.evaluate(async () => JSON.parse((await (window as any).__omnia.store.loadCurrent()).json));
  expect(json.pictures).toHaveLength(1);
  expect(json.sheets[0].rooms[0].level.elements[0].pictureId).toBe(json.pictures[0].id);
});

test('a photo copied in a level pastes there, and a picture from elsewhere pastes as a photo', async ({ page }) => {
  await openHall(page);
  await givePhoto(page);
  await expect(page.getByTestId('photo-row')).toHaveCount(1);
  await page.getByTestId('canvas').focus();
  await page.keyboard.press('ControlOrMeta+d');
  await expect(page.getByTestId('photo-row')).toHaveCount(2);
  expect(await pictures(page)).toHaveLength(1);
  await page.evaluate(async () => {
    const c = document.createElement('canvas');
    c.width = c.height = 20;
    const blob = await new Promise<Blob>((r) => c.toBlob((b) => r(b!), 'image/png'));
    const dt = new DataTransfer();
    dt.items.add(new File([blob], 'image.png', { type: 'image/png' }));
    document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  });
  await expect(page.getByTestId('photo-row')).toHaveCount(3);
  expect(await pictures(page)).toHaveLength(2);
});

test('photos stay in the level: the map looks the same with one or without', async ({ page }) => {
  await openHall(page, { blocks: [[[4, 20, 6, 2]]] });
  await givePhoto(page);
  await page.getByTestId('photo-front').click();
  await expect.poll(() => colour(page, 11.4, 7.4)).toBe('red');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('level-bar')).toBeHidden();
  const picture = async () => {
    await page.mouse.move(5, 5);
    // Opening a world fits it to the window, so both are drawn from the same place.
    await page.evaluate(() => (window as any).__omnia.view.setCamera({ x: 290, y: 200, zoom: 2 }));
    await settle(page);
    return page.evaluate(() => ((window as any).__omnia.view.canvas as HTMLCanvasElement).toDataURL());
  };
  await page.evaluate(() => (window as any).__omnia.editor.setSelection([]));
  // Chrome draws a canvas slightly differently (one shade) once it has been read a few times.
  for (let i = 0; i < 6; i++) await colour(page, 11.4, 7.4);
  const withPhoto = await picture();
  expect(await colour(page, 11.4, 7.4)).not.toBe('red');
  // The same world with the photo taken out.
  await page.evaluate(() => {
    const { editor } = (window as any).__omnia;
    const sheet = editor.doc.sheets[0];
    const rooms = sheet.rooms.map((r: any) => ({ ...r, level: { ...r.level, elements: r.level.elements.filter((e: any) => e.type !== 'trace') } }));
    editor.replaceDocument({ ...editor.doc, sheets: [{ ...sheet, rooms }] });
  });
  expect(await photos(page)).toEqual([]);
  expect((await picture()) === withPhoto).toBe(true);
});

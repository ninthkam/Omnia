import { expect, test, type Page } from '@playwright/test';
import { hook, openApp } from '../support/app';
import { load } from '../shots/scene';
import { THEME_SCENE } from '../shots/themeScene';

const C = 32;

/**
 * Stand-ins for Chrome's save picker (Playwright cannot click the real one).
 * What is written is kept in `window.__files` by name, as a Blob; setting
 * `window.__cancelSave` makes the picker act as if the person cancelled.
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
        const parts: (string | Blob)[] = [];
        return {
          async write(d: string | Blob) {
            parts.push(d);
          },
          async close() {
            w.__files[name] = new Blob(parts);
          },
        };
      },
      async queryPermission() {
        return 'granted';
      },
    });
    w.showSaveFilePicker = async (o: any) => {
      w.__picks.push(`${o.id} ${o.suggestedName} ${JSON.stringify(o.types[0].accept)}`);
      if (w.__cancelSave) throw new DOMException('The user aborted a request.', 'AbortError');
      return handle(o.suggestedName);
    };
    w.showOpenFilePicker = async () => {
      throw new DOMException('The user aborted a request.', 'AbortError');
    };
  });
}

const fileNames = (page: Page) => page.evaluate(() => Object.keys((window as any).__files)) as Promise<string[]>;
const fileText = (page: Page, name: string) => page.evaluate((n) => (window as any).__files[n].text(), name) as Promise<string>;

/** Size of a written PNG, and the colour of a few pixels (fractions of its width and height). */
async function pngInfo(page: Page, name: string, at: [number, number][]) {
  return page.evaluate(
    async ([name, at]) => {
      const blob: Blob = (window as any).__files[name];
      const head = new Uint8Array(await blob.slice(0, 8).arrayBuffer());
      const bmp = await createImageBitmap(blob);
      const c = new OffscreenCanvas(bmp.width, bmp.height);
      const ctx = c.getContext('2d')!;
      ctx.drawImage(bmp, 0, 0);
      const px = at.map(([fx, fy]) => [...ctx.getImageData(Math.floor(fx * bmp.width), Math.floor(fy * bmp.height), 1, 1).data]);
      return { signature: [...head], width: bmp.width, height: bmp.height, px };
    },
    [name, at] as const,
  );
}

async function openExport(page: Page) {
  await page.keyboard.press('ControlOrMeta+Shift+KeyE');
  await expect(page.getByTestId('export')).toBeVisible();
}

const seg = (page: Page, group: string, label: string) => page.getByTestId(group).getByRole('button', { name: label, exact: true });

test.describe('themes', () => {
  test('the theme picker restyles the map in one undoable step; nothing else changes', async ({ page }) => {
    const errors = await openApp(page);
    await load(page, THEME_SCENE);
    const before = await hook(page, (o) => JSON.stringify(o.editor.doc.sheets));
    await expect(page.getByTestId('theme-classic-draft')).toHaveAttribute('aria-checked', 'true');

    await page.getByTestId('theme-flat-blocks').click();
    expect(await hook(page, (o) => o.editor.doc.settings.themeId)).toBe('flat-blocks');
    await expect(page.getByTestId('theme-flat-blocks')).toHaveAttribute('aria-checked', 'true');
    expect(await hook(page, (o) => o.editor.undoLabel)).toBe('Change theme');
    expect(await hook(page, (o) => JSON.stringify(o.editor.doc.sheets))).toBe(before);
    // Flat Blocks draws walls where rooms touch.
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    expect(await hook(page, (o) => (o.view as any).lastRender.wallsDrawn)).toBeGreaterThan(5);

    await page.getByTestId('theme-outline').click();
    await page.keyboard.press('ControlOrMeta+z');
    expect(await hook(page, (o) => o.editor.doc.settings.themeId)).toBe('flat-blocks');
    await page.keyboard.press('ControlOrMeta+z');
    expect(await hook(page, (o) => o.editor.doc.settings.themeId)).toBe('classic-draft');
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    expect(await hook(page, (o) => (o.view as any).lastRender.wallsDrawn)).toBe(0);
    expect(errors).toEqual([]);
  });
});

test.describe('export', () => {
  test.beforeEach(async ({ page }) => {
    await fakePickers(page);
  });

  test('exports the whole map as a PNG at the chosen scale, from the project menu or the shortcut', async ({ page }) => {
    const errors = await openApp(page);
    await load(page, THEME_SCENE);
    await page.getByTestId('file-menu').click();
    await page.getByTestId('file-export').click();
    await expect(page.getByTestId('export')).toBeVisible();
    // Defaults: PNG, whole map, the project's theme, the grid as shown, 2×.
    await expect(seg(page, 'export-format', 'PNG')).toHaveAttribute('aria-pressed', 'true');
    await expect(seg(page, 'export-area', 'Whole map')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('export-theme').getByTestId('theme-classic-draft')).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByTestId('export-grid')).toBeChecked();
    // The scene spans cells 2..25 by 2..13, plus a cell of margin: 25 × 13 cells at 100%, twice over.
    await expect(page.getByTestId('export-size')).toHaveText('1,600 × 832 px');
    await seg(page, 'export-scale', '1×').click();
    await expect(page.getByTestId('export-size')).toHaveText('800 × 416 px');
    await page.getByTestId('export-go').click();
    await expect(page.getByTestId('export')).toBeHidden();
    expect(await fileNames(page)).toEqual(['Untitled world.png']);
    expect(await page.evaluate(() => (window as any).__picks)).toEqual(['omnia-export Untitled world.png {"image/png":[".png"]}']);
    await expect(page.getByTestId('notice')).toContainText('Exported Untitled world.png (800 × 416 px)');

    // The cell at (3, 3) is inside Gate Hall: green-ish fill on the dark background.
    const info = await pngInfo(page, 'Untitled world.png', [
      [(3.5 - 1) / 25, (3.5 - 1) / 13],
      [0.002, 0.004],
    ]);
    expect(info.signature).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    expect([info.width, info.height]).toEqual([800, 416]);
    const [inside, corner] = info.px;
    expect(inside![1]).toBeGreaterThan(inside![0]! + 20); // green
    expect(corner![3]).toBe(255);
    expect(corner![0]! + corner![1]! + corner![2]!).toBeLessThan(90); // the dark background

    // Again with Mod+Shift+E: transparent background, 4×. The dialog remembers the format and scale.
    await page.evaluate(() => ((window as any).__files = {}));
    await openExport(page);
    await expect(seg(page, 'export-scale', '1×')).toHaveAttribute('aria-pressed', 'true');
    await seg(page, 'export-scale', '4×').click();
    await page.getByTestId('export-transparent').check();
    await page.getByTestId('export-go').click();
    await expect(page.getByTestId('export')).toBeHidden();
    const big = await pngInfo(page, 'Untitled world.png', [[0.002, 0.004]]);
    expect([big.width, big.height]).toEqual([3200, 1664]);
    expect(big.px[0]![3]).toBe(0);
    expect(errors).toEqual([]);
  });

  test('exports the selection as SVG in another theme, without changing the project', async ({ page }) => {
    const errors = await openApp(page);
    const { rooms } = await load(page, THEME_SCENE);
    await openExport(page);
    await seg(page, 'export-format', 'SVG').click();
    await expect(page.getByTestId('export-scale')).toHaveCount(0);
    await seg(page, 'export-area', 'Selection').click();
    await expect(page.getByTestId('export-size')).toHaveText('Select rooms, icons or notes to export');
    await expect(page.getByTestId('export-go')).toBeDisabled();
    await page.getByTestId('export-close').click();

    await page.evaluate((ids) => (window as any).__omnia.editor.setSelection(ids), [rooms['Cistern']!, rooms['Vault']!]);
    await openExport(page);
    await expect(seg(page, 'export-area', 'Selection')).toHaveAttribute('aria-pressed', 'true');
    await page.getByTestId('export-theme').getByTestId('theme-flat-blocks').click();
    await page.getByTestId('export-grid').uncheck();
    // Cistern and Vault span cells 15..24 by 2..8, plus a cell of margin.
    await expect(page.getByTestId('export-size')).toHaveText('352 × 256');
    await page.getByTestId('export-go').click();
    await expect(page.getByTestId('export')).toBeHidden();
    expect(await fileNames(page)).toEqual(['Untitled world.svg']);
    const svg = await fileText(page, 'Untitled world.svg');
    expect(svg).toContain('width="352" height="256"');
    expect(svg).toContain('>Cistern</text>');
    expect(svg).toContain('>Vault</text>');
    expect(svg).not.toContain('>Forge</text>');
    expect(svg).not.toContain('id="grid"');
    expect(svg).toContain('id="walls"'); // Flat Blocks: the wall between the two
    expect(svg).toContain('fill="#121419"'); // Flat Blocks' background
    // The browser can read it as SVG.
    const parsed = await page.evaluate((s) => {
      const d = new DOMParser().parseFromString(s, 'image/svg+xml');
      return { error: d.querySelector('parsererror')?.textContent ?? null, groups: [...d.querySelectorAll('svg > g')].map((g) => g.id) };
    }, svg);
    expect(parsed.error).toBeNull();
    expect(parsed.groups).toEqual(['background', 'rooms', 'walls', 'doors', 'room-names', 'region-names', 'icons']);
    // The project keeps its own theme, and exporting is not an edit.
    expect(await hook(page, (o) => o.editor.doc.settings.themeId)).toBe('classic-draft');
    expect(await hook(page, (o) => o.editor.undoLabel)).not.toContain('xport');
    expect(errors).toEqual([]);
  });

  test('current view, cancelling the save, and very large images', async ({ page }) => {
    const errors = await openApp(page);
    await load(page, THEME_SCENE);
    await page.evaluate(() => (window as any).__omnia.view.setCamera({ x: 0, y: 0, zoom: 1.5 }));
    const size = await page.evaluate(() => (window as any).__omnia.view.size);
    await openExport(page);
    await seg(page, 'export-area', 'Current view').click();
    await seg(page, 'export-scale', '1×').click();
    await expect(page.getByTestId('export-size')).toHaveText(`${size.width.toLocaleString('en-US')} × ${size.height.toLocaleString('en-US')} px`);

    // Cancelling the save picker leaves the dialog open and writes nothing.
    await page.evaluate(() => ((window as any).__cancelSave = true));
    await page.getByTestId('export-go').click();
    await expect(page.getByTestId('export-go')).toHaveText('Export');
    await expect(page.getByTestId('export')).toBeVisible();
    expect(await fileNames(page)).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('export')).toBeHidden();

    // A map too big for one PNG at 4× is lowered to fit, and the dialog says so.
    await page.evaluate(async () => {
      const o = (window as any).__omnia;
      const path = '/src/commands/settings.ts';
      const { setSheetProps } = await import(/* @vite-ignore */ path);
      o.editor.dispatch(setSheetProps(o.editor.doc, o.editor.activeSheetId, { mapBounds: { x: 0, y: 0, width: 400 * 32, height: 200 * 32 } }));
    });
    await openExport(page);
    await seg(page, 'export-area', 'Whole map').click();
    await seg(page, 'export-scale', '4×').click();
    await expect(page.getByTestId('export-reduced')).toBeVisible();
    await expect(page.getByTestId('export-size')).toHaveText(/^16,38\d × 8,19\d px$/);
    await seg(page, 'export-format', 'SVG').click();
    await expect(page.getByTestId('export-reduced')).toHaveCount(0);
    await expect(page.getByTestId('export-size')).toHaveText('12,800 × 6,400');
    expect(errors).toEqual([]);
  });
});

test.describe('minimap', () => {
  const minimapToPage = (page: Page, world: { x: number; y: number }) =>
    page.evaluate((w) => {
      const m = (window as any).__minimap;
      const r = m.canvas.getBoundingClientRect();
      const p = m.toMinimap({ x: w.x, y: w.y, width: 0, height: 0 });
      return { x: r.left + p.x, y: r.top + p.y };
    }, world);
  const viewCentre = (page: Page) =>
    page.evaluate(() => {
      const v = (window as any).__omnia.view;
      const r = v.visibleRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    });

  test('shown by default; click or drag to move the view; M or the toolbar hides it', async ({ page }) => {
    const errors = await openApp(page);
    await expect(page.getByTestId('minimap')).toBeVisible();
    await load(page, THEME_SCENE);
    await page.evaluate(() => (window as any).__omnia.view.setCamera({ x: -2000, y: -2000, zoom: 2 }));
    // Let the minimap draw the new scene before reading where things are on it.
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

    // Click: the view centres on that point, keeping its zoom.
    const target = { x: 20 * C, y: 10 * C };
    const p = await minimapToPage(page, target);
    await page.mouse.click(p.x, p.y);
    const c = await viewCentre(page);
    expect(Math.abs(c.x - target.x)).toBeLessThan(12);
    expect(Math.abs(c.y - target.y)).toBeLessThan(12);
    expect(await hook(page, (o) => o.view.camera.zoom)).toBe(2);
    // Not an edit.
    expect(await hook(page, (o) => o.editor.undoLabel)).not.toBe('Move');

    // Drag the frame from where it is grabbed: the view follows the drag.
    const from = await minimapToPage(page, { x: c.x + 10, y: c.y });
    const to = await minimapToPage(page, { x: c.x + 10 - 8 * C, y: c.y + 2 * C });
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 6 });
    await page.mouse.up();
    const d = await viewCentre(page);
    expect(Math.abs(d.x - (c.x - 8 * C))).toBeLessThan(12);
    expect(Math.abs(d.y - (c.y + 2 * C))).toBeLessThan(12);

    // M hides and shows it; so does the toolbar button. The choice is remembered.
    await page.getByTestId('canvas').focus();
    await page.keyboard.press('m');
    await expect(page.getByTestId('minimap')).toHaveCount(0);
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('omnia.prefs.v1')!).minimap)).toBe(false);
    await page.getByTestId('minimap-toggle').click();
    await expect(page.getByTestId('minimap')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('its rooms are drawn once and reused while panning; redrawn after an edit or a theme change', async ({ page }) => {
    await openApp(page);
    await load(page, THEME_SCENE);
    const draws = () => page.evaluate(() => (window as any).__minimap.cacheDraws) as Promise<number>;
    const frame = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    await frame();
    const start = await draws();
    for (let i = 0; i < 10; i++) {
      await page.evaluate((i) => (window as any).__omnia.view.setCamera({ x: i * 20, y: 0, zoom: 1 }), i);
      await frame();
    }
    expect(await draws()).toBe(start);
    await page.getByTestId('theme-outline').click();
    await frame();
    expect(await draws()).toBe(start + 1);
    await page.keyboard.press('ControlOrMeta+z');
    await frame();
    expect(await draws()).toBe(start + 2);
  });
});

import { expect, test, type Page } from '@playwright/test';
import { check, openStress, report, setCamera, startFrames, stopFrames, wheelFrames } from './stress';

/**
 * Step 8 on the stress map: every theme while panning, zooming and dragging,
 * Flat Blocks' walls on a packed map where every room touches its
 * neighbours, the minimap while panning, and exporting the whole map.
 */

async function setTheme(page: Page, id: string) {
  await page.evaluate(async (id) => {
    const o = (window as any).__omnia;
    const path = '/src/commands/settings.ts';
    const { setTheme } = await import(/* @vite-ignore */ path);
    o.editor.dispatch(setTheme(o.editor.doc, id));
  }, id);
}

/**
 * The stress map with every room filling its slot (one 24 × 16 cell part),
 * so each room touches the rooms around it (about 3,900 shared walls in all).
 */
async function packRooms(page: Page) {
  await page.evaluate(() => {
    const o = (window as any).__omnia;
    const doc = o.editor.doc;
    const sheet = doc.sheets[0];
    const C = doc.settings.grid.cellSize;
    const rooms = sheet.rooms.map((r: any, i: number) => ({
      ...r,
      parts: [{ ...r.parts[0], x: (i % 50) * 24 * C, y: Math.floor(i / 50) * 16 * C, width: 24 * C, height: 16 * C }],
    }));
    o.editor.replaceDocument({ ...doc, sheets: [{ ...sheet, rooms }] });
  });
}

for (const theme of ['classic-draft', 'neon-draft', 'flat-blocks', 'outline']) {
  test(`stress map, ${theme}: whole map in view, panning`, async ({ page }) => {
    await openStress(page);
    await setTheme(page, theme);
    await page.keyboard.press('Shift+Digit1');
    await wheelFrames(page, 'pan', 30);
    await startFrames(page);
    await wheelFrames(page, 'pan');
    const r = await stopFrames(page);
    report(`${theme}: whole map, pan`, r);
    expect(r.drawn).toBeGreaterThan(1500);
    check(r);
  });

  test(`stress map, ${theme}: 100% zoom, panning`, async ({ page }) => {
    await openStress(page);
    await setTheme(page, theme);
    await setCamera(page, { x: 8000, y: 5000, zoom: 1 });
    await startFrames(page);
    await wheelFrames(page, 'pan');
    const r = await stopFrames(page);
    report(`${theme}: 100% zoom, pan`, r);
    check(r);
  });

  test(`stress map, ${theme}: zoom sweep`, async ({ page }) => {
    await openStress(page);
    await setTheme(page, theme);
    await setCamera(page, { x: 19000, y: 10000, zoom: 40 });
    await startFrames(page);
    await wheelFrames(page, 'zoom-sweep');
    const r = await stopFrames(page);
    report(`${theme}: zoom sweep`, r);
    check(r);
  });
}

async function drag200(page: Page) {
  const grab = await page.evaluate(() => {
    const o = (window as any).__omnia;
    const rooms = o.editor.doc.sheets[0].rooms;
    o.editor.setSelection(rooms.slice(0, 200).map((r: any) => r.id));
    const p = rooms[0].parts[0];
    const c = o.view.camera;
    const box = o.view.canvas.getBoundingClientRect();
    return { x: box.left + (p.x + 10 - c.x) * c.zoom, y: box.top + (p.y + 10 - c.y) * c.zoom };
  });
  await page.mouse.move(grab.x, grab.y);
  await page.mouse.down();
  await startFrames(page);
  for (let i = 1; i <= 150; i++) await page.mouse.move(grab.x + i * 0.5, grab.y + i * 0.3);
  const r = await stopFrames(page);
  await page.mouse.up();
  return r;
}

test('packed stress map, flat-blocks: whole map, panning (every room touches its neighbours)', async ({ page }) => {
  await openStress(page);
  await packRooms(page);
  await setTheme(page, 'flat-blocks');
  await page.keyboard.press('Shift+Digit1');
  await wheelFrames(page, 'pan', 30);
  await startFrames(page);
  await wheelFrames(page, 'pan');
  const r = await stopFrames(page);
  const walls = await page.evaluate(() => (window as any).__omnia.view.lastRender.wallsDrawn);
  report('packed, flat-blocks: whole map, pan', r);
  console.log(`${'  walls drawn'.padEnd(34)} ${walls}`);
  expect(walls).toBeGreaterThan(3000); // the walls of the rooms in view
  check(r);
});

test('packed stress map, flat-blocks: dragging 200 rooms (walls worked out again as they move)', async ({ page }) => {
  await openStress(page);
  await packRooms(page);
  await setTheme(page, 'flat-blocks');
  await page.keyboard.press('Shift+Digit1');
  const r = await drag200(page);
  report('packed, flat-blocks: drag 200 rooms', r);
  expect(r.drawn).toBeGreaterThan(1500);
  check(r);
});

test('stress map, neon-draft: dragging 200 rooms with glow', async ({ page }) => {
  await openStress(page);
  await setTheme(page, 'neon-draft');
  await page.keyboard.press('Shift+Digit1');
  const r = await drag200(page);
  report('neon-draft: drag 200 rooms', r);
  check(r);
});

test('stress map: the minimap while panning costs almost nothing', async ({ page }) => {
  await openStress(page);
  await setCamera(page, { x: 8000, y: 5000, zoom: 0.5 });
  await expect(page.getByTestId('minimap')).toBeVisible();
  const before = await page.evaluate(() => (window as any).__minimap.cacheDraws);
  // Time the minimap's own drawing per frame while panning.
  await page.evaluate(() => {
    const m = (window as any).__minimap;
    const draw = m.draw.bind(m);
    (window as any).__mm = [];
    m.draw = () => {
      const t = performance.now();
      draw();
      (window as any).__mm.push(performance.now() - t);
    };
  });
  await startFrames(page);
  await wheelFrames(page, 'pan');
  const r = await stopFrames(page);
  const mm = await page.evaluate(() => {
    const t = ((window as any).__mm as number[]).sort((a, b) => a - b);
    return { frames: t.length, p95: t[Math.floor(t.length * 0.95)]!, draws: (window as any).__minimap.cacheDraws };
  });
  report('minimap shown, pan', r);
  console.log(`${'  minimap per frame'.padEnd(34)} p95 ${mm.p95.toFixed(2)} ms over ${mm.frames} frames; rooms redrawn ${mm.draws - before} times`);
  expect(mm.draws).toBe(before);
  expect(mm.p95).toBeLessThan(1);
  check(r);
});

for (const format of ['png', 'svg'] as const) {
  test(`stress map: export the whole map as ${format.toUpperCase()}`, async ({ page }) => {
    await openStress(page);
    const r = await page.evaluate(async (format) => {
      const o = (window as any).__omnia;
      const path = '/src/export/exportMap.ts';
      const { planExport, renderPng, renderSvg } = await import(/* @vite-ignore */ path);
      const opts = { format, area: 'map', themeId: 'neon-draft', grid: true, scale: 1, transparent: false };
      const planned = planExport(o.editor.doc, o.editor.activeSheet, opts, { selectionSheet: null, view: null });
      const t0 = performance.now();
      const out = format === 'png' ? await renderPng(o.editor.doc, planned.plan, opts, { tethers: 'all', levels: true }) : renderSvg(o.editor.doc, planned.plan, opts, { tethers: 'all', levels: true });
      const ms = performance.now() - t0;
      const bytes = typeof out === 'string' ? out.length : out.size;
      return { ms, mb: bytes / 1e6, plan: planned.plan };
    }, format);
    const size = format === 'png' ? `${r.plan.pixelWidth} × ${r.plan.pixelHeight} px (scale ${r.plan.scale})` : `${r.plan.width} × ${r.plan.height}`;
    console.log(`${`export whole map, ${format}`.padEnd(34)} ${r.ms.toFixed(0)} ms, ${r.mb.toFixed(1)} MB, ${size}`);
    // A one-off action: a few seconds at most for a map far larger than Hollow Knight's.
    expect(r.ms).toBeLessThan(format === 'png' ? 8000 : 5000);
  });
}

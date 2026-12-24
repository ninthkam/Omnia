import { expect, test } from '@playwright/test';
import { check, fillEveryRoom, openStress, report, setCamera, startFrames, stopFrames, wheelFrames } from './stress';

/** The stress map with a level in every one of its 2,000 rooms, about 40,000 pieces of terrain, shown on the map. */

const VIEWS = [
  // As many levels as can show at once: further out than 5% they have faded away.
  { name: 'levels, 5.2% zoom, large window', cam: { x: 0, y: 0, zoom: 0.052 }, least: 1500, size: { width: 2560, height: 1440 } },
  { name: 'levels, 6% zoom', cam: { x: 0, y: 0, zoom: 0.06 }, least: 400 },
  { name: 'levels, 16% zoom', cam: { x: 6000, y: 4000, zoom: 0.16 }, least: 60 },
  { name: 'levels, 50% zoom (with edges)', cam: { x: 8000, y: 5000, zoom: 0.5 }, least: 5 },
];

for (const v of VIEWS) {
  test(`every room has a level: panning, ${v.name}`, async ({ page }) => {
    if (v.size) await page.setViewportSize(v.size);
    await openStress(page);
    expect(await fillEveryRoom(page)).toBeGreaterThan(40000);
    await setCamera(page, v.cam);
    await wheelFrames(page, 'pan', 30);
    await startFrames(page);
    await wheelFrames(page, 'pan');
    const r = await stopFrames(page);
    report(v.name, r);
    expect((r.items as unknown as { levelsDrawn: number }).levelsDrawn).toBeGreaterThan(v.least);
    check(r);
  });
}

test('every room has a level: zooming all the way out and in', async ({ page }) => {
  await openStress(page);
  await fillEveryRoom(page);
  await setCamera(page, { x: 8000, y: 5000, zoom: 1 });
  await startFrames(page);
  await wheelFrames(page, 'zoom-sweep');
  const r = await stopFrames(page);
  report('levels, zoom sweep', r);
  check(r);
});

test('every room has a level: dragging 200 rooms', async ({ page }) => {
  await openStress(page);
  await fillEveryRoom(page);
  await setCamera(page, { x: 0, y: 0, zoom: 0.12 });
  const grab = await page.evaluate(() => {
    const o = (window as any).__omnia;
    const rooms = o.editor.doc.sheets[0].rooms.filter((r: any) => r.parts[0].x < 8000 && r.parts[0].y < 5600).slice(0, 200);
    o.editor.setSelection(rooms.map((r: any) => r.id));
    const p = rooms[30].parts[0];
    const c = o.view.camera;
    const box = o.view.canvas.getBoundingClientRect();
    return { x: box.left + (p.x + p.width * 0.4 - c.x) * c.zoom, y: box.top + (p.y + p.height * 0.7 - c.y) * c.zoom };
  });
  await page.mouse.move(grab.x, grab.y);
  await page.mouse.down();
  await startFrames(page);
  for (let i = 1; i <= 150; i++) await page.mouse.move(grab.x + i * 0.5, grab.y + i * 0.3);
  const r = await stopFrames(page);
  await page.mouse.up();
  report('levels, drag 200 rooms', r);
  expect(await page.evaluate(() => (window as any).__omnia.editor.undoLabel)).toMatch(/Move/);
  check(r);
});

for (const v of VIEWS.slice(0, 3)) {
  test(`every room has surfaces and items: panning, ${v.name}`, async ({ page }) => {
    if (v.size) await page.setViewportSize(v.size);
    await openStress(page);
    expect(await fillEveryRoom(page, true)).toBeGreaterThan(50000);
    await setCamera(page, v.cam);
    await wheelFrames(page, 'pan', 30);
    await startFrames(page);
    await wheelFrames(page, 'pan');
    const r = await stopFrames(page);
    report(`mixed ${v.name}`, r);
    expect((r.items as unknown as { levelsDrawn: number }).levelsDrawn).toBeGreaterThan(v.least);
    check(r);
  });
}

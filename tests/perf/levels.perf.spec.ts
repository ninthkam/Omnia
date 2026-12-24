import { expect, test, type Page } from '@playwright/test';
import { check, FRAME_MS, openStress, report, setCamera, startFrames, stopFrames, wheelFrames } from './stress';

/** An open level on the stress map (2,000 rooms, 2,000 doors, 3,000 icons): opening it, and moving around in it. */

const openMiddle = (page: Page) =>
  page.evaluate(() => {
    const { editor } = (window as any).__omnia;
    const t0 = performance.now();
    editor.openLevel(editor.activeSheet.rooms[1025].id);
    return performance.now() - t0;
  });
const settle = (page: Page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

test('stress map: opening a level is quick, and panning in it is smooth', async ({ page }) => {
  await openStress(page);
  const ms = await openMiddle(page);
  await settle(page);
  console.log(`opening a level: ${ms.toFixed(1)} ms`);
  expect(ms).toBeLessThan(FRAME_MS);
  await startFrames(page);
  await wheelFrames(page, 'pan');
  const r = await stopFrames(page);
  report('level, fitted, pan', r);
  check(r);
});

test('stress map: a level zoomed right out, with the whole map faint around it', async ({ page }) => {
  await openStress(page);
  await openMiddle(page);
  await settle(page);
  await setCamera(page, { x: 0, y: 0, zoom: 0.035 });
  await startFrames(page);
  await wheelFrames(page, 'pan');
  const r = await stopFrames(page);
  report('level, zoomed out, pan', r);
  expect(r.drawn).toBeGreaterThan(1000);
  check(r);
});

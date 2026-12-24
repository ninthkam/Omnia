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

/** Fills the open room with thousands of pieces, enlarging it to 100 × 60 cells (400 × 240 tiles) first. */
async function fillLevel(page: Page) {
  return page.evaluate(() => {
    const { editor, view } = (window as any).__omnia;
    const id = editor.activeSheet.rooms[1025].id;
    const doc = editor.doc;
    const t = 8;
    const elements: object[] = [];
    for (let row = 0; row < 40; row++) {
      for (let col = 0; col < 100; col++) {
        const x = col * 4 * t;
        const y = row * 6 * t;
        const key = `${row}-${col}`;
        if ((row + col) % 4 === 0) elements.push({ id: `s${key}`, type: 'slope', x, y, width: 3 * t, height: 2 * t, solid: 'se' });
        else if ((row + col) % 4 === 1) elements.push({ id: `p${key}`, type: 'platform', x, y, width: 3 * t });
        else elements.push({ id: `b${key}`, type: 'block', rects: [{ x, y, width: 3 * t, height: 2 * t }, { x, y: y + 2 * t, width: t, height: t }] });
      }
    }
    const sheet = doc.sheets[0];
    const rooms = sheet.rooms.map((r: any) => {
      if (r.id !== id) return r;
      const { x, y } = r.parts[0];
      return { ...r, parts: [{ ...r.parts[0], width: 100 * 32, height: 60 * 32 }], level: { x, y, elements } };
    });
    editor.replaceDocument({ ...doc, sheets: [{ ...sheet, rooms }] });
    editor.openLevel(id);
    view.setTool('block');
    return elements.length;
  });
}

/** Draws with real pointer events, one move a frame, inside the page. */
const strokeFrames = (page: Page, shift: boolean, frames = 150) =>
  page.evaluate(
    ({ shift, frames }) =>
      new Promise<void>((resolve) => {
        const c = (window as any).__omnia.view.canvas as HTMLCanvasElement;
        const r = c.getBoundingClientRect();
        const send = (type: string, i: number) => {
          const a = (i / frames) * Math.PI * 4;
          const clientX = r.left + r.width / 2 + Math.cos(a) * r.width * 0.35;
          const clientY = r.top + r.height / 2 + Math.sin(a * 1.5) * r.height * 0.35;
          c.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1, button: 0, buttons: 1, clientX, clientY, shiftKey: shift }));
        };
        c.setPointerCapture = () => {};
        c.hasPointerCapture = () => false;
        let i = 0;
        send('pointerdown', 0);
        const tick = () => {
          if (++i < frames) {
            send('pointermove', i);
            requestAnimationFrame(tick);
          } else {
            send('pointerup', i);
            resolve();
          }
        };
        requestAnimationFrame(tick);
      }),
    { shift, frames },
  );

test('a level with 4,000 pieces, all in view: panning, painting and erasing are smooth', async ({ page }) => {
  await openStress(page);
  expect(await fillLevel(page)).toBe(4000);
  await settle(page);
  expect(await page.evaluate(() => (window as any).__omnia.view.lastRender.terrainDrawn)).toBe(4000);
  const run = async (name: string, go: () => Promise<unknown>) => {
    await startFrames(page);
    await go();
    const r = await stopFrames(page);
    report(name, r);
    return r;
  };
  const results = [
    await run('4,000 pieces, pan', () => wheelFrames(page, 'pan')),
    await run('4,000 pieces, draw a box', () => strokeFrames(page, false)),
    await run('4,000 pieces, paint', () => strokeFrames(page, true)),
  ];
  await page.evaluate(() => (window as any).__omnia.view.setTool('eraser'));
  results.push(await run('4,000 pieces, erase', () => strokeFrames(page, false)));
  results.forEach(check);
});

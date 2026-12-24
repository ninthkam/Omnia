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
        if ((row + col) % 4 === 0) elements.push({ id: `s${key}`, type: 'shape', points: [{ x: x + 3 * t, y: y + 2 * t }, { x, y: y + 2 * t }, { x: x + 3 * t, y }] });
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

test('a level with 4,000 pieces: dragging a point of a 200-point shape is smooth', async ({ page }) => {
  await openStress(page);
  await fillLevel(page);
  await page.evaluate(() => {
    const { editor, view } = (window as any).__omnia;
    const id = editor.levelRoomId;
    const sheet = editor.doc.sheets[0];
    const points = Array.from({ length: 200 }, (_, i) => {
      const a = (i / 200) * Math.PI * 2;
      const r = i % 2 ? 700 : 600;
      return { x: 1600 + Math.cos(a) * r, y: 960 + Math.sin(a) * r };
    });
    const rooms = sheet.rooms.map((r: any) => (r.id === id ? { ...r, level: { ...r.level, elements: [...r.level.elements, { id: 'star', type: 'shape', points }] } } : r));
    editor.replaceDocument({ ...editor.doc, sheets: [{ ...sheet, rooms }] });
    editor.openLevel(id);
    view.setTool('select');
    editor.setElementSelection(['star']);
  });
  await settle(page);
  await startFrames(page);
  const moved = await page.evaluate(
    () =>
      new Promise<boolean>((resolve) => {
        const { editor, view } = (window as any).__omnia;
        const c = view.canvas as HTMLCanvasElement;
        const box = c.getBoundingClientRect();
        const level = editor.index.room(editor.levelRoomId).level;
        const p = editor.selectedShape.points[0];
        const at = view.toScreenRect({ x: level.x + p.x, y: level.y + p.y, width: 0, height: 0 });
        const send = (type: string, dx: number, dy: number) =>
          c.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1, button: 0, buttons: 1, clientX: box.left + at.x + dx, clientY: box.top + at.y + dy }));
        c.setPointerCapture = () => {};
        c.hasPointerCapture = () => false;
        send('pointerdown', 0, 0);
        let i = 0;
        const tick = () => {
          if (++i < 150) {
            send('pointermove', 5 + i / 3, 0); // straight out from the middle, so it never crosses
            requestAnimationFrame(tick);
          } else {
            send('pointerup', 55, 0);
            resolve(editor.selectedShape.points[0].x > p.x + 8);
          }
        };
        requestAnimationFrame(tick);
      }),
  );
  const r = await stopFrames(page);
  report('4,000 pieces, drag a point', r);
  expect(moved).toBe(true);
  check(r);
});

test('a level with 4,000 pieces, 1,000 of them curved: panning, drawing by hand and the round eraser are smooth', async ({ page }) => {
  await openStress(page);
  await fillLevel(page);
  await page.evaluate(() => {
    const { editor, view } = (window as any).__omnia;
    const id = editor.levelRoomId;
    const sheet = editor.doc.sheets[0];
    // Every slope becomes a rounded boulder of eight points.
    const boulder = (e: any) => {
      const [c, r] = [e.points[1], 11];
      return { ...e, points: Array.from({ length: 8 }, (_, i) => ({ x: c.x + 12 + Math.cos((i / 8) * 2 * Math.PI) * r * (i % 2 ? 1 : 0.8), y: c.y - 8 + Math.sin((i / 8) * 2 * Math.PI) * r, smooth: true })) };
    };
    const rooms = sheet.rooms.map((r: any) => (r.id === id ? { ...r, level: { ...r.level, elements: r.level.elements.map((e: any) => (e.type === 'shape' ? boulder(e) : e)) } } : r));
    editor.replaceDocument({ ...editor.doc, sheets: [{ ...sheet, rooms }] });
    editor.openLevel(id);
    editor.freehand = true;
    view.setTool('block');
  });
  await settle(page);
  const run = async (name: string, go: () => Promise<unknown>) => {
    await startFrames(page);
    await go();
    const r = await stopFrames(page);
    report(name, r);
    return r;
  };
  const results = [await run('curved, pan', () => wheelFrames(page, 'pan')), await run('curved, draw by hand', () => strokeFrames(page, false))];
  await page.evaluate(() => {
    const { editor, view } = (window as any).__omnia;
    view.setTool('eraser');
    editor.eraserSize = 8;
  });
  results.push(await run('curved, round eraser', () => strokeFrames(page, false)));
  results.forEach(check);
});

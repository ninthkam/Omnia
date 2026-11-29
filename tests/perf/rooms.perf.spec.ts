import { expect, test, type Page } from '@playwright/test';

/**
 * Frame-time tests on the seeded stress map (2,000 rooms, 8,000 parts, a few
 * overlaps), against the 60 fps target: drawing plus input handling per frame
 * must stay within 16.7 ms at the 95th percentile, with almost no dropped
 * frames. Run in Chrome at 1440 × 900 with a 2x pixel ratio.
 */
const FRAME_MS = 16.7;

type Stats = { frames: number; p50: number; p95: number; max: number };

async function openStress(page: Page) {
  await page.goto('/?stress');
  await page.waitForFunction(() => (window as any).__omnia?.view && (window as any).__omnia.editor.doc.sheets[0].rooms.length === 2000);
}

/** Starts recording animation-frame intervals in the page. */
async function startFrames(page: Page) {
  await page.evaluate(() => {
    const w = window as any;
    w.__frames = [];
    w.__recording = true;
    const tick = (t: number) => {
      w.__frames.push(t);
      if (w.__recording) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    w.__omnia.view.resetRenderStats();
  });
}

async function stopFrames(page: Page) {
  return page.evaluate(() => {
    const w = window as any;
    w.__recording = false;
    const f: number[] = w.__frames;
    const d = f.slice(1).map((t, i) => t - f[i]!).sort((a, b) => a - b);
    const at = (q: number) => d[Math.min(d.length - 1, Math.floor(q * d.length))]!;
    return {
      interval: { p50: at(0.5), p95: at(0.95), dropped: d.filter((x) => x > 25).length, count: d.length },
      render: w.__omnia.view.renderStats() as Stats,
      input: w.__omnia.view.inputStats() as Stats,
      drawn: w.__omnia.view.lastRender.roomsDrawn as number,
    };
  });
}

/** Drives wheel events once per animation frame inside the page. */
async function wheelFrames(page: Page, kind: 'pan' | 'zoom-sweep', frames = 180) {
  await page.evaluate(
    ({ kind, frames }) =>
      new Promise<void>((resolve) => {
        const c = (window as any).__omnia.view.canvas as HTMLCanvasElement;
        const r = c.getBoundingClientRect();
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;
        const step = Math.log(40 / 0.01) / (frames / 2);
        let i = 0;
        const tick = () => {
          const init: WheelEventInit =
            kind === 'pan'
              ? { deltaX: i % 60 < 30 ? 6 : -6, deltaY: i % 60 < 30 ? 3 : -3 } // back and forth
              : { deltaY: ((i < frames / 2 ? 1 : -1) * step) / 0.01, ctrlKey: true };
          c.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, clientX: cx, clientY: cy, ...init }));
          if (++i < frames) requestAnimationFrame(tick);
          else resolve();
        };
        requestAnimationFrame(tick);
      }),
    { kind, frames },
  );
}

function report(name: string, r: Awaited<ReturnType<typeof stopFrames>>) {
  const f = (n: number) => n.toFixed(2).padStart(6);
  console.log(
    `${name.padEnd(34)} draw p95 ${f(r.render.p95)} | input p95 ${f(r.input.p95)} | ` +
      `frame interval p50 ${f(r.interval.p50)} p95 ${f(r.interval.p95)} ms, dropped ${r.interval.dropped}/${r.interval.count} | rooms drawn ${r.drawn}`,
  );
}

function check(r: Awaited<ReturnType<typeof stopFrames>>) {
  expect(r.render.frames).toBeGreaterThan(60);
  expect(r.render.p95 + r.input.p95).toBeLessThanOrEqual(FRAME_MS);
  expect(r.interval.dropped).toBeLessThanOrEqual(Math.ceil(r.interval.count * 0.02));
}

const setCamera = (page: Page, cam: { x: number; y: number; zoom: number }) =>
  page.evaluate((cam) => (window as any).__omnia.view.setCamera(cam), cam);

test('stress map: whole map in view, panning', async ({ page }) => {
  await openStress(page);
  await page.keyboard.press('Shift+Digit1');
  await wheelFrames(page, 'pan', 30);
  await startFrames(page);
  await wheelFrames(page, 'pan');
  const r = await stopFrames(page);
  report('whole map (2,000 rooms), pan', r);
  expect(r.drawn).toBeGreaterThan(1500);
  check(r);
});

test('stress map: 100% zoom, panning', async ({ page }) => {
  await openStress(page);
  await setCamera(page, { x: 8000, y: 5000, zoom: 1 });
  await startFrames(page);
  await wheelFrames(page, 'pan');
  const r = await stopFrames(page);
  report('100% zoom, pan', r);
  check(r);
});

test('stress map: zoom sweep 40x to 0.01x and back', async ({ page }) => {
  await openStress(page);
  await setCamera(page, { x: 19000, y: 10000, zoom: 40 });
  await startFrames(page);
  await wheelFrames(page, 'zoom-sweep');
  const r = await stopFrames(page);
  report('zoom sweep', r);
  check(r);
});

async function dragRooms(page: Page, count: number, name: string) {
  await openStress(page);
  await page.keyboard.press('Shift+Digit1'); // whole map in view: every room is drawn each frame
  // Select the first `count` rooms (the top rows) and grab the first one.
  const grab = await page.evaluate((count) => {
    const o = (window as any).__omnia;
    const rooms = o.editor.doc.sheets[0].rooms;
    o.editor.setSelection(rooms.slice(0, count).map((r: any) => r.id));
    const p = rooms[0].parts[0];
    const c = o.view.camera;
    const box = o.view.canvas.getBoundingClientRect();
    return { x: box.left + (p.x + 10 - c.x) * c.zoom, y: box.top + (p.y + 10 - c.y) * c.zoom };
  }, count);
  await page.mouse.move(grab.x, grab.y);
  await page.mouse.down();
  await startFrames(page);
  for (let i = 1; i <= 150; i++) await page.mouse.move(grab.x + i * 0.5, grab.y + i * 0.3);
  const r = await stopFrames(page);
  await page.mouse.up();
  report(name, r);
  const moved = await page.evaluate(() => (window as any).__omnia.editor.undoDepth);
  expect(moved).toBe(1);
  expect(r.drawn).toBeGreaterThan(1500);
  check(r);
}

test('stress map: dragging 1 room', async ({ page }) => {
  await dragRooms(page, 1, 'drag 1 room');
});

test('stress map: dragging 200 rooms', async ({ page }) => {
  await dragRooms(page, 200, 'drag 200 rooms');
});

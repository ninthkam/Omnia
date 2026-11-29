import { expect, test, type Page } from '@playwright/test';
import { LATEST_WHATS_NEW } from '../../src/tutorial/whatsNew';

/**
 * Frame-time tests on the seeded stress map (2,000 rooms, 8,000 parts, a few
 * overlaps, 2,000 doors, 3,000 icons, 225 notes, about 1,000 tethers), against the 60 fps target: drawing plus input handling per frame
 * must stay within 16.7 ms at the 95th percentile, with almost no dropped
 * frames. Run in Chrome at 1440 × 900 with a 2x pixel ratio.
 */
const FRAME_MS = 16.7;

type Stats = { frames: number; p50: number; p95: number; max: number };

async function openStress(page: Page) {
  // Mark the "What's new" popup as seen so it does not cover the map.
  await page.addInitScript((seen) => localStorage.setItem('omnia.prefs.v1', JSON.stringify({ whatsNewSeen: seen })), LATEST_WHATS_NEW.id);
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
      items: w.__omnia.view.lastRender as { iconsDrawn: number; notesDrawn: number; tethersDrawn: number },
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
      `frame interval p50 ${f(r.interval.p50)} p95 ${f(r.interval.p95)} ms, dropped ${r.interval.dropped}/${r.interval.count} | ` +
      `drawn: ${r.drawn} rooms, ${r.items.iconsDrawn} icons, ${r.items.notesDrawn} notes, ${r.items.tethersDrawn} tethers`,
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
  expect(r.items.tethersDrawn).toBeGreaterThan(500);
  check(r);
});

test('stress map: 16% zoom (the most icons drawn as glyphs, not dots), panning', async ({ page }) => {
  await openStress(page);
  await setCamera(page, { x: 6000, y: 4000, zoom: 0.16 });
  await startFrames(page);
  await wheelFrames(page, 'pan');
  const r = await stopFrames(page);
  report('16% zoom, pan', r);
  expect(r.items.iconsDrawn).toBeGreaterThan(80);
  check(r);
});

test('stress map: dragging 200 icons', async ({ page }) => {
  await openStress(page);
  await page.keyboard.press('Shift+Digit1');
  const grab = await page.evaluate(() => {
    const o = (window as any).__omnia;
    const icons = o.editor.doc.sheets[0].icons;
    o.editor.setSelection(icons.slice(0, 200).map((i: any) => i.id));
    const i = icons[0];
    const c = o.view.camera;
    const box = o.view.canvas.getBoundingClientRect();
    return { x: box.left + (i.x - c.x) * c.zoom, y: box.top + (i.y - c.y) * c.zoom };
  });
  await page.mouse.move(grab.x, grab.y);
  await page.mouse.down();
  await startFrames(page);
  for (let i = 1; i <= 150; i++) await page.mouse.move(grab.x + i * 0.5, grab.y + i * 0.3);
  const r = await stopFrames(page);
  await page.mouse.up();
  report('drag 200 icons', r);
  expect(await page.evaluate(() => (window as any).__omnia.editor.undoDepth)).toBe(1);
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

async function dragRooms(page: Page, count: number, name: string, guideMode = false) {
  await openStress(page);
  // Guide mode: no grid snapping, so every move snaps to nearby rooms' edges and alignments.
  if (guideMode) {
    await page.keyboard.press('Shift+g');
    expect(await page.evaluate(() => (window as any).__omnia.editor.doc.settings.grid.mode)).toBe('guide');
  }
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
  expect(moved).toBe(guideMode ? 2 : 1);
  expect(r.drawn).toBeGreaterThan(1500);
  check(r);
}

test('stress map: dragging 1 room', async ({ page }) => {
  await dragRooms(page, 1, 'drag 1 room');
});

test('stress map: dragging 200 rooms', async ({ page }) => {
  await dragRooms(page, 200, 'drag 200 rooms');
});

test('stress map: dragging 200 rooms with snapping to rooms (guide mode)', async ({ page }) => {
  await dragRooms(page, 200, 'drag 200 rooms, room snapping', true);
});

test('stress map: selection box across the whole map', async ({ page }) => {
  await openStress(page);
  await page.keyboard.press('Shift+Digit1');
  const box = (await page.getByTestId('canvas').boundingBox())!;
  // Start in an empty corner and sweep across everything.
  const start = { x: box.x + 4, y: box.y + 4 };
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await startFrames(page);
  for (let i = 1; i <= 150; i++) await page.mouse.move(start.x + (i / 150) * (box.width - 8), start.y + (i / 150) * (box.height - 8));
  const r = await stopFrames(page);
  await page.mouse.up();
  report('selection box, whole map', r);
  // Every room, plus the icons and notes that are in no room (zone labels).
  const { selected, loose } = await page.evaluate(() => {
    const o = (window as any).__omnia;
    const sheet = o.editor.doc.sheets[0];
    const loose = [...sheet.icons, ...sheet.notes].filter((x: any) => x.roomId === null).length;
    return { selected: o.editor.selection.size, loose };
  });
  expect(selected).toBe(2000 + loose);
  check(r);
});

test('stress map: half-transparent layer, panning', async ({ page }) => {
  await openStress(page);
  await page.evaluate(() => {
    const o = (window as any).__omnia;
    const sheet = o.editor.activeSheet;
    const rooms = sheet.layers.find((l: any) => l.name === 'Rooms');
    o.editor.dispatch({
      label: 'opacity',
      apply: (d: any) => ({ ...d, sheets: d.sheets.map((s: any) => ({ ...s, layers: s.layers.map((l: any) => (l.id === rooms.id ? { ...l, opacity: 0.5 } : l)) })) }),
      revert: (d: any) => d,
    });
  });
  await page.keyboard.press('Shift+Digit1');
  await startFrames(page);
  await wheelFrames(page, 'pan');
  const r = await stopFrames(page);
  report('whole map, layer at 50%, pan', r);
  expect(r.drawn).toBeGreaterThan(1500);
  check(r);
});

test('stress map: outliner search while typing, and scrolling 2,000 rooms', async ({ page }) => {
  await openStress(page);
  await expect(page.getByTestId('room-row').first()).toBeVisible();
  // Time from each keystroke to the next painted frame.
  const typing = await page.evaluate(async () => {
    const input = document.querySelector('[data-testid="outliner-search"]') as HTMLInputElement;
    const times: number[] = [];
    const text = 'room 1';
    for (let i = 1; i <= text.length * 3; i++) {
      const t0 = performance.now();
      input.value = text.slice(0, ((i - 1) % text.length) + 1);
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
      times.push(performance.now() - t0);
    }
    input.value = '';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    times.sort((a, b) => a - b);
    return { p95: times[Math.floor(times.length * 0.95)]!, max: times.at(-1)! };
  });
  console.log(`${'outliner search, per keystroke'.padEnd(34)} p95 ${typing.p95.toFixed(2)} ms, max ${typing.max.toFixed(2)} ms`);
  expect(typing.p95).toBeLessThanOrEqual(50); // under 50 ms feels instant while typing

  await startFrames(page);
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const list = document.querySelector('[data-testid="outliner-list"]') as HTMLDivElement;
        let i = 0;
        const tick = () => {
          list.scrollTop += 120;
          if (++i < 150) requestAnimationFrame(tick);
          else resolve();
        };
        requestAnimationFrame(tick);
      }),
  );
  const r = await stopFrames(page);
  console.log(`${'outliner scroll'.padEnd(34)} frame interval p95 ${r.interval.p95.toFixed(2)} ms, dropped ${r.interval.dropped}/${r.interval.count}`);
  expect(r.interval.dropped).toBeLessThanOrEqual(Math.ceil(r.interval.count * 0.02));
  expect(await page.getByTestId('room-row').count()).toBeLessThan(120); // only rows in view are built
});

test('stress map: autosave while panning, and the cost of writing the project', async ({ page }) => {
  await openStress(page);
  await page.keyboard.press('Shift+Digit1');
  await expect.poll(() => page.evaluate(() => (window as any).__omnia.autosaver.state)).toBe('saved');
  // An edit, then keep panning while the autosave a second later happens.
  await page.evaluate(() => {
    const o = (window as any).__omnia;
    o.editor.setSelection([o.editor.doc.sheets[0].rooms[0].id]);
  });
  await page.keyboard.press('ArrowRight');
  await startFrames(page);
  await wheelFrames(page, 'pan', 150);
  const r = await stopFrames(page);
  const saved = await page.evaluate(() => {
    const o = (window as any).__omnia;
    return { state: o.autosaver.state, ms: o.autosaver.lastSerializeMs, bytes: JSON.stringify(o.editor.doc).length };
  });
  report('pan while autosaving', r);
  console.log(`${'autosave: project as text'.padEnd(34)} ${saved.ms.toFixed(1)} ms for ${(saved.bytes / 1e6).toFixed(1)} MB`);
  expect(saved.state).toBe('saved');
  check(r);
});

test('stress map: save as a file and reopen it', async ({ page }) => {
  await openStress(page);
  const r = await page.evaluate(async () => {
    const paths = ['/src/storage/serialize.ts', '/src/model/equal.ts'];
    const { serializeProject, parseProject } = await import(/* @vite-ignore */ paths[0]!);
    const { deepEqual } = await import(/* @vite-ignore */ paths[1]!);
    const doc = (window as any).__omnia.editor.doc;
    const t0 = performance.now();
    const text = serializeProject(doc);
    const t1 = performance.now();
    const back = parseProject(text);
    const t2 = performance.now();
    return { save: t1 - t0, open: t2 - t1, mb: text.length / 1e6, same: deepEqual(back, doc) };
  });
  console.log(`${'save / reopen whole stress map'.padEnd(34)} save ${r.save.toFixed(0)} ms, open ${r.open.toFixed(0)} ms, ${r.mb.toFixed(1)} MB`);
  expect(r.same).toBe(true);
  expect(r.save + r.open).toBeLessThan(2000);
});

test('stress map: switching between two full sheets', async ({ page }) => {
  await openStress(page);
  const r = await page.evaluate(async () => {
    const o = (window as any).__omnia;
    const path = '/src/commands/sheets.ts';
    const { duplicateSheet } = await import(/* @vite-ignore */ path);
    const next = () => new Promise((res) => requestAnimationFrame(() => setTimeout(res, 0)));
    const first = o.editor.activeSheetId;
    const t0 = performance.now();
    const dup = duplicateSheet(o.editor.doc, first);
    o.editor.dispatch(dup.command);
    await next();
    const duplicate = performance.now() - t0;
    const times: number[] = [];
    for (let i = 0; i < 10; i++) {
      const t = performance.now();
      o.editor.setActiveSheet(i % 2 ? first : dup.sheetId);
      await next();
      times.push(performance.now() - t);
    }
    return { duplicate, firstShow: times[0]!, later: times.slice(2).sort((a, b) => a - b).at(-1)! };
  });
  console.log(`${'sheets: duplicate / first show / switch'.padEnd(34)} ${r.duplicate.toFixed(0)} ms / ${r.firstShow.toFixed(0)} ms / ${r.later.toFixed(1)} ms`);
  // Switching back to a sheet already shown is a redraw, not a rebuild.
  expect(r.later).toBeLessThan(50);
});

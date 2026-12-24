import { expect, type Page } from '@playwright/test';
import { LATEST_WHATS_NEW } from '../../src/tutorial/whatsNew';

/**
 * Frame-time tests on the seeded stress map (2,000 rooms, 8,000 parts, a few
 * overlaps, 2,000 doors, 3,000 icons, 225 notes, about 1,000 tethers), against the 60 fps target: drawing plus input handling per frame
 * must stay within 16.7 ms at the 95th percentile, with almost no dropped
 * frames. Run in Chrome at 1440 × 900 with a 2x pixel ratio.
 */
export const FRAME_MS = 16.7;

export type Stats = { frames: number; p50: number; p95: number; max: number };

export async function openStress(page: Page) {
  // Mark the "What's new" popup as seen so it does not cover the map.
  await page.addInitScript((seen) => {
    localStorage.setItem('omnia.prefs.v1', JSON.stringify({ whatsNewSeen: seen, tourSeen: true }));
    (window as any).__omniaNoSplash = true;
  }, LATEST_WHATS_NEW.id);
  await page.goto('/?stress');
  await page.waitForFunction(() => (window as any).__omnia?.view && (window as any).__omnia.editor.doc.sheets[0].rooms.length === 2000);
}

/** Starts recording animation-frame intervals in the page. */
export async function startFrames(page: Page) {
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

export async function stopFrames(page: Page) {
  return page.evaluate(async () => {
    const w = window as any;
    w.__recording = false;
    const f: number[] = w.__frames;
    const d = f.slice(1).map((t, i) => t - f[i]!).sort((a, b) => a - b);
    const at = (q: number) => d[Math.min(d.length - 1, Math.floor(q * d.length))]!;
    const result = {
      interval: { p50: at(0.5), p95: at(0.95), dropped: d.filter((x) => x > 25).length, count: d.length },
      render: w.__omnia.view.renderStats() as Stats,
      input: w.__omnia.view.inputStats() as Stats,
      drawn: w.__omnia.view.lastRender.roomsDrawn as number,
      items: w.__omnia.view.lastRender as { iconsDrawn: number; notesDrawn: number; tethersDrawn: number },
    };
    // Let the counter's last frame pass, or a second run would count every frame twice.
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    return result;
  });
}

/** Drives wheel events once per animation frame inside the page. */
export async function wheelFrames(page: Page, kind: 'pan' | 'zoom-sweep', frames = 180) {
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

export function report(name: string, r: Awaited<ReturnType<typeof stopFrames>>) {
  const f = (n: number) => n.toFixed(2).padStart(6);
  console.log(
    `${name.padEnd(34)} draw p95 ${f(r.render.p95)} | input p95 ${f(r.input.p95)} | ` +
      `frame interval p50 ${f(r.interval.p50)} p95 ${f(r.interval.p95)} ms, dropped ${r.interval.dropped}/${r.interval.count} | ` +
      `drawn: ${r.drawn} rooms, ${r.items.iconsDrawn} icons, ${r.items.notesDrawn} notes, ${r.items.tethersDrawn} tethers`,
  );
}

export function check(r: Awaited<ReturnType<typeof stopFrames>>) {
  expect(r.render.frames).toBeGreaterThan(60);
  expect(r.render.p95 + r.input.p95).toBeLessThanOrEqual(FRAME_MS);
  expect(r.interval.dropped).toBeLessThanOrEqual(Math.ceil(r.interval.count * 0.02));
}

export const setCamera = (page: Page, cam: { x: number; y: number; zoom: number }) =>
  page.evaluate((cam) => (window as any).__omnia.view.setCamera(cam), cam);

/** Puts about 20 pieces of terrain in every room (40,000 in all), one in ten of them curved; every tenth room has a piece left outside. */
export async function fillEveryRoom(page: Page, mixed = false): Promise<number> {
  return page.evaluate((mixed) => {
    const { editor } = (window as any).__omnia;
    const sheet = editor.doc.sheets[0];
    const t = 8;
    let count = 0;
    const rooms = sheet.rooms.map((room: any, n: number) => {
      const { x, y, width, height } = room.parts[0];
      const elements: object[] = [];
      for (let i = 0; i < 20; i++) {
        const w = Math.floor(width / t / 5);
        const px = (i % 5) * w * t;
        const py = Math.floor(i / 5) * Math.floor(height / t / 4) * t;
        const id = `${n}-${i}`;
        if (i % 10 === 3) elements.push({ id, type: 'shape', points: [[0, 2], [1, 0.4], [2, 0], [3, 1], [3, 2.6], [1.5, 3]].map(([a, b]) => ({ x: px + a! * t, y: py + b! * t, smooth: true })) });
        else if (i % 4 === 0) elements.push({ id, type: 'shape', points: [{ x: px + 3 * t, y: py + 3 * t }, { x: px, y: py + 3 * t }, { x: px + 3 * t, y: py }] });
        else if (i % 4 === 1) elements.push({ id, type: 'platform', x: px, y: py + t, width: 4 * t });
        else elements.push({ id, type: 'block', rects: [{ x: px, y: py + t, width: w * t, height: 2 * t }] });
      }
      if (n % 10 === 0) elements.push({ id: `${n}-out`, type: 'block', rects: [{ x: -6 * t, y: 0, width: 8 * t, height: 2 * t }] });
      if (mixed) {
        elements.push(
          { id: `${n}-m0`, type: 'mover', width: 24, height: 0, path: [{ x: 28, y: 40 }, { x: 60, y: 40 }] },
          { id: `${n}-m1`, type: 'roller', size: 16, path: [{ x: 20, y: 24 }, { x: 60, y: 24 }] },
          { id: `${n}-m2`, type: 'trapDoor', x: 40, y: 56, width: 16, hinge: 'left' },
          { id: `${n}-m3`, type: 'launchPad', x: 16, y: 56, width: 16, aim: { x: 0, y: -32 } },
        );
        const kinds = ['kill', 'water', 'breakable', 'crumbling', 'bumper'];
        for (const [i, e] of (elements as any[]).entries()) if (i % 2 && (e.type !== 'platform' || i % 5 === 3)) e.surface = e.type === 'platform' ? 'crumbling' : kinds[i % 5];
        for (let i = 0; i < 5; i++) elements.push({ id: `${n}-i${i}`, type: 'item', kind: 'collectible', x: 20 + i * 24, y: 12, size: t, label: '', givesRequirementId: null, requirementId: null });
      }
      count += elements.length;
      return { ...room, level: { x, y, elements } };
    });
    editor.replaceDocument({ ...editor.doc, sheets: [{ ...sheet, rooms }] });
    return count;
  }, mixed);
}

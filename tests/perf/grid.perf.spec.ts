import { expect, test } from '@playwright/test';
import { hook, openApp } from '../support/app';

/**
 * Frame-time test for step 1: the grid is the only thing drawn, so it gets a
 * small slice of the frame budget (16.7 ms at 60 fps), leaving the rest for
 * rooms, doors and icons in later steps. Each scenario drives 180 frames of
 * continuous trackpad panning or pinch zooming inside the page.
 *
 * "Render" is the time spent drawing each frame. "Interval" is the time
 * between animation frames as Chrome delivered them.
 */
const GRID_BUDGET_MS = 4;
const FRAME_TARGET_MS = 16.7;

interface Result {
  render: { frames: number; p50: number; p95: number; max: number };
  interval: { p50: number; p95: number; dropped: number };
}

async function drive(page: any, kind: 'pan' | 'zoom-sweep', frames = 180): Promise<Result> {
  await hook(page, (o) => o.view.resetRenderStats());
  const interval = await page.evaluate(
    ({ kind, frames }: { kind: string; frames: number }) =>
      new Promise<{ p50: number; p95: number; dropped: number }>((resolve) => {
        const view = (window as any).__omnia.view;
        const canvas = view.canvas as HTMLCanvasElement;
        const r = canvas.getBoundingClientRect();
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;
        const stamps: number[] = [];
        // Zoom sweep: from 40x down to 0.01x and back, crossing every grid level.
        const step = Math.log(40 / 0.01) / (frames / 2);
        let i = 0;
        const tick = (t: number) => {
          stamps.push(t);
          if (kind === 'pan') {
            canvas.dispatchEvent(
              new WheelEvent('wheel', { bubbles: true, cancelable: true, clientX: cx, clientY: cy, deltaX: 9, deltaY: 4 }),
            );
          } else {
            const dir = i < frames / 2 ? 1 : -1;
            // ctrlKey = pinch; dy such that exp(-dy * 0.01) = exp(-dir * step).
            canvas.dispatchEvent(
              new WheelEvent('wheel', { bubbles: true, cancelable: true, clientX: cx, clientY: cy, deltaY: (dir * step) / 0.01, ctrlKey: true }),
            );
          }
          if (++i < frames) requestAnimationFrame(tick);
          else {
            const d = stamps.slice(1).map((s, k) => s - stamps[k]!).sort((a, b) => a - b);
            const at = (q: number) => d[Math.min(d.length - 1, Math.floor(q * d.length))]!;
            resolve({ p50: at(0.5), p95: at(0.95), dropped: d.filter((x) => x > 25).length });
          }
        };
        requestAnimationFrame(tick);
      }),
    { kind, frames },
  );
  const render = await hook(page, (o) => o.view.renderStats());
  return { render, interval };
}

function report(name: string, r: Result) {
  const f = (n: number) => n.toFixed(2).padStart(6);
  console.log(
    `${name.padEnd(38)} render p50 ${f(r.render.p50)} p95 ${f(r.render.p95)} max ${f(r.render.max)} ms | ` +
      `interval p50 ${f(r.interval.p50)} p95 ${f(r.interval.p95)} ms, dropped ${r.interval.dropped}`,
  );
}

const scenarios: { name: string; setup: string; kind: 'pan' | 'zoom-sweep' }[] = [
  { name: 'lines, 100%, pan', setup: `o.view.setCamera({ x: 0, y: 0, zoom: 1 })`, kind: 'pan' },
  // Densest case: cells just above the 4px minimum spacing.
  { name: 'lines, densest zoom, pan', setup: `o.view.setCamera({ x: 0, y: 0, zoom: 4.05 / 32 })`, kind: 'pan' },
  { name: 'dots, densest zoom, pan', setup: `set({ style: 'dots' }); o.view.setCamera({ x: 0, y: 0, zoom: 10.1 / 32 })`, kind: 'pan' },
  { name: 'lines, zoom sweep 40x - 0.01x', setup: `o.view.setCamera({ x: 0, y: 0, zoom: 40 })`, kind: 'zoom-sweep' },
  { name: 'dots, zoom sweep 40x - 0.01x', setup: `set({ style: 'dots' }); o.view.setCamera({ x: 0, y: 0, zoom: 40 })`, kind: 'zoom-sweep' },
  { name: 'quarter-cell grid, 8-unit cells, sweep', setup: `set({ cellSize: 8, majorEvery: 8 }); o.view.setCamera({ x: 0, y: 0, zoom: 40 })`, kind: 'zoom-sweep' },
];

for (const s of scenarios) {
  test(`grid frame time: ${s.name}`, async ({ page }) => {
    await openApp(page);
    // Settings change through the editor as a command, as in the app.
    await page.evaluate(`(() => {
      const o = window.__omnia;
      const set = (patch) => {
        const grid = o.editor.doc.settings.grid;
        o.editor.setPreview({ label: 'perf', apply: (d) => ({ ...d, settings: { ...d.settings, grid: { ...grid, ...patch } } }), revert: (d) => d });
        o.editor.commitPreview();
      };
      ${s.setup};
    })()`);
    await page.waitForTimeout(100);
    await drive(page, s.kind, 30); // warm-up
    const r = await drive(page, s.kind);
    report(s.name, r);
    expect(r.render.frames).toBeGreaterThan(150);
    expect(r.render.p95).toBeLessThanOrEqual(GRID_BUDGET_MS);
    expect(r.render.max).toBeLessThan(FRAME_TARGET_MS);
  });
}

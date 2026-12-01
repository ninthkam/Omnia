import { expect, type Page } from '@playwright/test';
import { LATEST_WHATS_NEW } from '../../src/tutorial/whatsNew';

/** Shape of the development-only test hook exposed in src/main.tsx. */
export interface OmniaHook {
  editor: {
    doc: any;
    displayDoc: any;
    activeSheet: any;
    undoDepth: number;
    undoLabel: string | null;
    canRedo: boolean;
    canUndo: boolean;
    hasPreview: boolean;
    selection: ReadonlySet<string>;
  };
  prefs: { get(): { wheelMode: string }; set(p: object): void };
  view: {
    camera: { x: number; y: number; zoom: number };
    canvas: HTMLCanvasElement;
    setCamera(c: object): void;
    renderStats(): { frames: number; p50: number; p95: number; max: number };
    resetRenderStats(): void;
  };
}

/**
 * Opens the app with fresh storage, without the splash screen, and with the
 * tour and "What's new" marked as seen so they do not cover the map. Pass
 * `splash` or `tour` to keep them; `minimap: false` hides the minimap (for
 * pictures).
 */
export async function openApp(page: Page, opts: { splash?: boolean; tour?: boolean; minimap?: boolean; prefs?: Record<string, unknown> } = {}): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  const prefs = { whatsNewSeen: LATEST_WHATS_NEW.id, tourSeen: !opts.tour, minimap: opts.minimap ?? true, ...opts.prefs };
  await page.addInitScript(
    ([prefs, splash]) => {
      localStorage.clear();
      localStorage.setItem('omnia.prefs.v1', JSON.stringify(prefs));
      if (!splash) (window as any).__omniaNoSplash = true;
    },
    [prefs, !!opts.splash] as const,
  );
  await page.goto('/');
  await expect(page.getByTestId('canvas')).toBeVisible();
  await page.waitForFunction(() => (window as any).__omnia?.view);
  return errors;
}

export function hook<T>(page: Page, fn: (o: OmniaHook) => T): Promise<T> {
  return page.evaluate(`(${fn.toString()})(window.__omnia)`) as Promise<T>;
}

/** Page coordinates of a map point. */
export async function mapToPage(page: Page, x: number, y: number): Promise<{ x: number; y: number }> {
  return page.evaluate(
    ([x, y]) => {
      const o = (window as any).__omnia;
      const r = o.view.canvas.getBoundingClientRect();
      const c = o.view.camera;
      return { x: r.left + (x - c.x) * c.zoom, y: r.top + (y - c.y) * c.zoom };
    },
    [x, y],
  );
}

/** Page coordinates of the middle of the screen frame's label tab. */
export async function frameLabel(page: Page): Promise<{ x: number; y: number }> {
  const f = await hook(page, (o) => o.editor.activeSheet.screenFrame);
  const p = await mapToPage(page, f.x, f.y);
  return { x: p.x + 20, y: p.y - 9 };
}

export async function wheel(page: Page, init: Record<string, number | boolean>): Promise<void> {
  await page.evaluate((init) => {
    const c = (window as any).__omnia.view.canvas as HTMLCanvasElement;
    c.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, ...init }));
  }, init);
}

/** Rooms on the active sheet as [x, y, width, height] in cells (committed document). */
export async function roomRects(page: Page): Promise<number[][]> {
  return page.evaluate(() => {
    const o = (window as any).__omnia;
    const cell = o.editor.doc.settings.grid.cellSize;
    return o.editor.doc.sheets[0].rooms.map((r: any) => {
      const p = r.parts[0];
      return [p.x / cell, p.y / cell, p.width / cell, p.height / cell];
    });
  });
}

/** Page position of a map point given in cells (plus a small offset so it is not on a line). */
export async function cellToPage(page: Page, cx: number, cy: number, nudge = 0): Promise<{ x: number; y: number }> {
  return mapToPage(page, cx * 32 + nudge, cy * 32 + nudge);
}

export async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }, steps = 8): Promise<void> {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps });
  await page.mouse.up();
}

/** Draws a room with the Room tool between two cell corners. */
export async function drawRoom(page: Page, x0: number, y0: number, x1: number, y1: number): Promise<void> {
  await page.keyboard.press('r');
  await drag(page, await cellToPage(page, x0, y0, 3), await cellToPage(page, x1, y1, 3));
}

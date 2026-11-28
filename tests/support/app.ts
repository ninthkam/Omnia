import { expect, type Page } from '@playwright/test';

/** Shape of the development-only test hook exposed in src/main.tsx. */
export interface OmniaHook {
  editor: {
    doc: any;
    displayDoc: any;
    activeSheet: any;
    undoDepth: number;
    undoLabel: string | null;
    canRedo: boolean;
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

export async function openApp(page: Page): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.addInitScript(() => localStorage.clear());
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

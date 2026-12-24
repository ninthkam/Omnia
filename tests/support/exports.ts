import type { Page } from '@playwright/test';

/**
 * Stand-ins for Chrome's save picker (Playwright cannot click the real one).
 * What is written is kept in `window.__files` by name, as a Blob; setting
 * `window.__cancelSave` makes the picker act as if the person cancelled.
 */
export async function fakePickers(page: Page) {
  await page.addInitScript(() => {
    const w = window as any;
    w.__files = {};
    w.__picks = [];
    const handle = (name: string) => ({
      kind: 'file',
      name,
      async getFile() {
        return new File([w.__files[name] ?? ''], name);
      },
      async createWritable() {
        const parts: (string | Blob)[] = [];
        return {
          async write(d: string | Blob) {
            parts.push(d);
          },
          async close() {
            w.__files[name] = new Blob(parts);
          },
        };
      },
      async queryPermission() {
        return 'granted';
      },
    });
    w.showSaveFilePicker = async (o: any) => {
      w.__picks.push(`${o.id} ${o.suggestedName} ${JSON.stringify(o.types[0].accept)}`);
      if (w.__cancelSave) throw new DOMException('The user aborted a request.', 'AbortError');
      return handle(o.suggestedName);
    };
    w.showOpenFilePicker = async () => {
      throw new DOMException('The user aborted a request.', 'AbortError');
    };
  });
}

export const fileNames = (page: Page) => page.evaluate(() => Object.keys((window as any).__files)) as Promise<string[]>;
export const fileText = (page: Page, name: string) => page.evaluate((n) => (window as any).__files[n].text(), name) as Promise<string>;

/** Size of a written PNG, and the colour of a few pixels (fractions of its width and height). */
export async function pngInfo(page: Page, name: string, at: [number, number][]) {
  return page.evaluate(
    async ([name, at]) => {
      const blob: Blob = (window as any).__files[name];
      const head = new Uint8Array(await blob.slice(0, 8).arrayBuffer());
      const bmp = await createImageBitmap(blob);
      const c = new OffscreenCanvas(bmp.width, bmp.height);
      const ctx = c.getContext('2d')!;
      ctx.drawImage(bmp, 0, 0);
      const px = at.map(([fx, fy]) => [...ctx.getImageData(Math.floor(fx * bmp.width), Math.floor(fy * bmp.height), 1, 1).data]);
      return { signature: [...head], width: bmp.width, height: bmp.height, px };
    },
    [name, at] as const,
  );
}

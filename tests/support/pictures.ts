import type { Page } from '@playwright/test';

/** Gives the open level's Add photo box a picture drawn in the page: red on the left half and blue on the right. */
export async function givePhoto(page: Page, name = 'Sketch.png', width = 400, height = 200): Promise<void> {
  const data = await page.evaluate(
    ([w, h]) => {
      const c = document.createElement('canvas');
      c.width = w!;
      c.height = h!;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = '#ff0000';
      ctx.fillRect(0, 0, w! / 2, h!);
      ctx.fillStyle = '#0000ff';
      ctx.fillRect(w! / 2, 0, w! / 2, h!);
      return c.toDataURL('image/png').split(',')[1]!;
    },
    [width, height],
  );
  await page.getByTestId('photo-file').setInputFiles({ name, mimeType: 'image/png', buffer: Buffer.from(data, 'base64') });
}

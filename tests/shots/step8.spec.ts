import { test, type Page } from '@playwright/test';
import { openApp } from '../support/app';
import { canvasBox, H, load, place, shot as shotTo, W, type Scene } from './scene';
import { THEME_SCENE } from './themeScene';

/** Pictures for the step 8 "What's new" slides. Run with `npm run shots -- tests/shots/step8.spec.ts`. */

const OUT = 'public/whats-new/step-8';
const shot = (page: Page, name: string, clip: Parameters<typeof shotTo>[3], keepPointer = false) => shotTo(page, OUT, name, clip, keepPointer);

test.describe.configure({ mode: 'serial' });

test.beforeEach(async ({ page }) => {
  await openApp(page, { minimap: false });
});

async function setTheme(page: Page, id: string) {
  await page.evaluate(async (id) => {
    const o = (window as any).__omnia;
    const path = '/src/commands/settings.ts';
    const { setTheme } = await import(/* @vite-ignore */ path);
    o.editor.dispatch(setTheme(o.editor.doc, id));
  }, id);
}

async function themeShot(page: Page, id: string, name: string) {
  await load(page, THEME_SCENE);
  await page.evaluate(() => (window as any).__omnia.prefs.set({ minimap: false }));
  await setTheme(page, id);
  const c = await canvasBox(page);
  const clip = { x: c.x + c.width / 2 - W / 2, y: c.y + 20, width: W, height: H };
  await place(page, 13.5, 7.5, clip.x + W / 2, clip.y + H / 2, 0.78);
  await shot(page, name, clip);
}

test('classic', async ({ page }) => themeShot(page, 'classic-draft', 'classic'));
test('neon', async ({ page }) => themeShot(page, 'neon-draft', 'neon'));
test('flat', async ({ page }) => themeShot(page, 'flat-blocks', 'flat'));
test('outline', async ({ page }) => themeShot(page, 'outline', 'outline'));

test('export', async ({ page }) => {
  await load(page, THEME_SCENE);
  await page.evaluate(() => (window as any).__omnia.prefs.set({ minimap: false }));
  const c = await canvasBox(page);
  await place(page, 13.5, 7.5, c.x + c.width / 2, c.y + c.height / 2, 1.2);
  await page.getByTestId('file-menu').click();
  await page.getByTestId('file-export').click();
  await page.getByTestId('theme-flat-blocks').last().click();
  const d = (await page.getByTestId('export').boundingBox())!;
  // 16:9 around the dialog, like every other slide picture, so it fills the slide's frame.
  const height = Math.round(d.height + 40);
  const width = Math.round((height * 16) / 9);
  const clip = { x: d.x + d.width / 2 - width / 2, y: d.y + d.height / 2 - height / 2, width, height };
  await shot(page, 'export', clip);
});

test('minimap', async ({ page }) => {
  // A wider world, so the minimap has something to show.
  const rooms: NonNullable<Scene['rooms']> = [];
  const regions = THEME_SCENE.regions!;
  for (let gy = 0; gy < 5; gy++) {
    for (let gx = 0; gx < 9; gx++) {
      const region = regions[(gx + gy * 2) % 3]!.name;
      const w = 4 + ((gx * 7 + gy * 3) % 4);
      const h = 2 + ((gx * 5 + gy) % 3);
      rooms.push({ name: `R${gx}-${gy}`, parts: [[gx * 9, gy * 7, w, h], [gx * 9 + 1, gy * 7 + h, 3, 2]], region });
    }
  }
  await load(page, { regions, rooms });
  await page.evaluate(() => (window as any).__omnia.prefs.set({ minimap: true }));
  const c = await canvasBox(page);
  await place(page, 34, 16, c.x + c.width / 2, c.y + c.height / 2, 0.55);
  const m = (await page.getByTestId('minimap').boundingBox())!;
  const clip = { x: m.x + m.width + 10 - W, y: m.y + m.height + 10 - H, width: W, height: H };
  await shot(page, 'minimap', clip);
});

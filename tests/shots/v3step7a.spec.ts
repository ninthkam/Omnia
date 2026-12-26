import { expect, test, type Page } from '@playwright/test';
import { type Scene } from './scene';
import { openRoomLevel, until } from '../support/play';

/** Pictures for run trails and jump checks. Run with `npm run shots -- tests/shots/v3step7a.spec.ts`. */

const OUT = process.env.OMNIA_LOOK ?? 'public/whats-new/v3-step-7a';

const scene = (arcs: NonNullable<NonNullable<Scene['rooms'][number]['terrain']>['arcs']>): Scene => ({
  rooms: [
    {
      name: 'Broken Bridge',
      color: '#5ad1ff',
      parts: [[10, 10, 16, 5]],
      terrain: {
        blocks: [[[0, 14, 15, 6]], [[23, 14, 11, 6]], [[48, 14, 16, 6]], [[25, 7, 5, 1]]],
        surfaces: [['kill', 15, 19, 8, 1], ['kill', 34, 19, 14, 1]],
        figures: [[4, 14]],
        arcs,
      },
    },
  ],
});
const CHECKED = scene([
  [[15, 14], [19, 10.5], [23, 14]],
  [[34, 14], [41, 9], [48, 14]],
  [[23.5, 14], [22.5, 5.5], [25, 7]],
]);

const open = async (page: Page, s: Scene, theme?: string) => {
  await page.setViewportSize({ width: 1120, height: 667 });
  await openRoomLevel(page, s, 'Broken Bridge');
  if (theme) await page.evaluate((id) => { const { editor } = (window as any).__omnia; editor.replaceDocument({ ...editor.doc, settings: { ...editor.doc.settings, themeId: id } }); }, theme);
};
const checked = (page: Page) => page.waitForFunction(() => { const { jumps } = (window as any).__omnia.view; return !jumps.busy; });
const clip = { x: 0, y: 37, width: 1120, height: 630 };
const point = (page: Page, x: number, y: number) => page.evaluate(([x, y]) => {
  const { view } = (window as any).__omnia;
  const f = view.levelFrame();
  const r = view.canvas.getBoundingClientRect();
  return { x: r.x + (f.origin.x + x! * f.tile - view.camera.x) * view.camera.zoom, y: r.y + (f.origin.y + y! * f.tile - view.camera.y) * view.camera.zoom };
}, [x, y]);

test('trails', async ({ page }) => {
  await open(page, scene([]));
  await page.keyboard.press('Enter');
  const run = async (hold: number, from: number) => {
    await page.keyboard.down('Shift');
    await page.keyboard.down('ArrowRight');
    await until(page, `c.x > ${from}`);
    await page.keyboard.down('Space');
    await page.waitForTimeout(hold);
    await page.keyboard.up('Space');
  };
  const up = async () => { for (const k of ['Shift', 'ArrowRight']) await page.keyboard.up(k); };
  await run(60, 13);
  await until(page, 's.deaths === 1');
  await up();
  await run(400, 14.3);
  await until(page, 'c.grounded && c.x > 23');
  await until(page, 'c.x > 33.4');
  await page.keyboard.down('Space');
  await until(page, 's.deaths === 2');
  await page.keyboard.up('Space');
  await up();
  await run(400, 14.3);
  await until(page, 'c.grounded && c.x > 26');
  await up();
  await page.waitForTimeout(400);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${OUT}/trails.png`, clip: { x: 0, y: 0, width: 1120, height: 630 } });
});

test('checks', async ({ page }) => {
  await open(page, CHECKED);
  await checked(page);
  const p = await point(page, 41, 9);
  await page.mouse.click(p.x, p.y);
  await checked(page);
  await expect(page.getByTestId('arc-check')).toHaveAttribute('data-state', 'needs');
  await page.screenshot({ path: `${OUT}/checks.png`, clip });
});

test('reach', async ({ page }) => {
  await open(page, scene([]));
  await page.keyboard.press('j');
  const [a, b] = [await point(page, 23, 14), await point(page, 15, 14)];
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 6 });
  await page.waitForTimeout(100);
  await checked(page);
  await page.waitForTimeout(100);
  await page.screenshot({ path: `${OUT}/reach.png`, clip });
});

if (process.env.OMNIA_LOOK) {
  for (const theme of ['neon-draft', 'flat-blocks', 'outline']) {
    test(theme, async ({ page }) => {
      await open(page, CHECKED, theme);
      await page.evaluate(() => { const { editor } = (window as any).__omnia; if (editor.levelRoomId === null) editor.openLevel(editor.doc.sheets[0].rooms[0].id); });
      await page.waitForTimeout(200);
      await checked(page);
      await page.screenshot({ path: `${OUT}/${theme}.png`, clip });
    });
  }
}

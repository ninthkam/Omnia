import { expect, test, type Page } from '@playwright/test';
import { openApp } from '../support/app';
import { until } from '../support/play';

/** Pictures of the sample level. Run with `npm run shots -- tests/shots/v3step7b.spec.ts`. */

const OUT = process.env.OMNIA_LOOK ?? 'public/whats-new/v3-step-7b';
const clip = { x: 0, y: 37, width: 1120, height: 630 };

async function open(page: Page) {
  await page.setViewportSize({ width: 1120, height: 667 });
  await openApp(page, { minimap: false });
  await page.evaluate(async () => {
    const { editor, view } = (window as any).__omnia;
    const path = '/src/samples/sampleLevel.ts';
    const { createSampleLevel } = await import(/* @vite-ignore */ path);
    const doc = createSampleLevel();
    editor.replaceDocument(doc);
    editor.openLevel(doc.sheets[0].rooms[0].id);
    view.canvas.focus();
  });
  await expect(page.getByTestId('level-bar')).toBeVisible();
}

test('course', async ({ page }) => {
  await open(page);
  // Without the notes and routes, so the pieces can be seen.
  await page.keyboard.press('h');
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}/course.png`, clip: { x: 150, y: 145, width: 660, height: 371 } });
});

test('rocket', async ({ page }) => {
  // Lets the automatic run play up to the turret, and stops there.
  await open(page);
  await page.evaluate(async () => {
    const { view } = (window as any).__omnia;
    const path = '/tests/support/sampleRun.ts';
    const { steer } = await import(/* @vite-ignore */ path);
    view.play.start();
    const s = view.play.session;
    steer(s);
    const there = () => s.character.x > 68 && s.character.y > 50 && s.setup.world.hunters.turrets[0].rocket;
    // Most of the way at once.
    for (let now = performance.now(), n = 0; n < 20_000 && !there(); n++) s.advance((now += 8.4));
    s.pause();
  });
  await until(page, 'true', true);
  await page.waitForTimeout(150);
  await page.screenshot({ path: `${OUT}/rocket.png`, clip });
});

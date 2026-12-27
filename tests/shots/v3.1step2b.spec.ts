import { expect, test, type Page } from '@playwright/test';
import { openApp } from '../support/app';

/** Pictures of the sample world with levels. Run with `npm run shots -- tests/shots/v3.1step2b.spec.ts`. */

const OUT = process.env.OMNIA_LOOK ?? 'public/whats-new/v3.1-step-2b';

/** Opens Lantern Hollow and lets the automatic player go on until it is somewhere, or to the end. */
async function play(page: Page, room: string | null, x = 0) {
  await openApp(page, { minimap: false });
  const failed = await page.evaluate(
    async ([room, x]) => {
      const { editor, view } = (window as any).__omnia;
      const from = (path: string) => import(/* @vite-ignore */ path);
      const { createSampleWorld } = await from('/src/samples/sampleWorld.ts');
      const { CourseRunner, steer } = await from('/tests/support/sampleRun.ts');
      const { worldRun } = await from('/tests/support/worldRun.ts');
      const doc = createSampleWorld();
      const { rooms } = doc.sheets[0];
      editor.replaceDocument(doc);
      editor.openLevel(rooms[0].id);
      view.canvas.focus();
      view.play.start();
      const s = view.play.session;
      const runner = steer(s, new CourseRunner(worldRun(doc)));
      const id = rooms.find((r: any) => r.name === room)?.id;
      const there = () => s.room.id === id && s.character.grounded && s.character.y < 2.1 && s.character.x < x!;
      for (let now = performance.now(), n = 0; n < 60_000 && !runner.done && !runner.failed && !there(); n++) s.advance((now += 8.4));
      s.pause();
      return runner.failed;
    },
    [room, x] as const,
  );
  expect(failed).toBeNull();
}

test('map', async ({ page }) => {
  await page.setViewportSize({ width: 1700, height: 1000 });
  await play(page, null);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.evaluate(() => {
    const { editor, view } = (window as any).__omnia;
    editor.setSelection([]);
    Object.assign(view.camera, { x: -40, y: -170, zoom: 0.58 });
    view.requestRender?.();
  });
  await page.mouse.move(700, 900);
  await page.waitForTimeout(6000);
  const box = (await page.getByTestId('canvas').boundingBox())!;
  await page.screenshot({ path: `${OUT}/map.png`, clip: { x: box.x, y: box.y + 12, width: 1000, height: 562 } });
});

test('ledge', async ({ page }) => {
  await page.setViewportSize({ width: 1120, height: 667 });
  await play(page, 'Moss Corridor', 16.9);
  await page.evaluate(() => {
    const { play } = (window as any).__omnia.view;
    play.paused = true;
  });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT}/ledge.png`, clip: { x: 0, y: 37, width: 1120, height: 630 } });
});

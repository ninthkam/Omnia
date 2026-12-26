import { expect, test, type Page } from '@playwright/test';
import { check, openStress, report, startFrames, stopFrames } from './stress';

/** The sample level, and a level 35 times as large made of copies of it, both with every kind of piece at work. */

/** Opens the course, or many of them side by side in one room with ground between them. */
const openCourse = (page: Page, across = 1, down = 1) =>
  page.evaluate(
    async ([across, down]) => {
      const { editor, view } = (window as any).__omnia;
      const from = (path: string) => import(/* @vite-ignore */ path);
      const { createSampleLevel } = await from('/src/samples/sampleLevel.ts');
      const { copyElements } = await from('/src/model/logic.ts');
      const { translateElement } = await from('/src/model/terrain.ts');
      const doc = createSampleLevel();
      const sheet = doc.sheets[0];
      const room = sheet.rooms[0];
      const [w, h] = [31 * 32, 16 * 32];
      let { elements } = room.level;
      for (let i = 1; i < across! * down!; i++) {
        const [x, y] = [(i % across!) * w, Math.floor(i / across!) * h];
        elements = [...elements, ...copyElements(room.level.elements).map((e: any) => (e.type === 'wire' ? e : translateElement(e, x, y)))];
      }
      if (across! * down! > 1) {
        const beside = Array.from({ length: across! }, (_, i) => ({ x: i * w + 960, y: 0, width: 32, height: down! * h }));
        const below = Array.from({ length: across! * down! }, (_, i) => ({ x: (i % across!) * w, y: Math.floor(i / across!) * h + 480, width: 960, height: 32 }));
        elements = [...elements, { id: 'between', type: 'block', rects: [...beside, ...below] }];
        const big = { ...room, parts: [{ ...room.parts[0], width: across! * w, height: down! * h }], level: { ...room.level, elements } };
        editor.replaceDocument({ ...doc, sheets: [{ ...sheet, rooms: [big], doors: [] }] });
      } else editor.replaceDocument(doc);
      editor.openLevel(room.id);
      view.canvas.focus();
      return elements.length;
    },
    [across, down] as const,
  );

/** Starts play with the controls of the automatic run, which the unit tests check too. */
const playCourse = (page: Page) =>
  page.evaluate(async () => {
    const { view } = (window as any).__omnia;
    const path = '/tests/support/sampleRun.ts';
    const { steer } = await import(/* @vite-ignore */ path);
    view.canvas.focus();
    const t0 = performance.now();
    view.play.start();
    (window as any).__run = steer(view.play.session);
    return performance.now() - t0;
  });
const failed = (page: Page) => page.evaluate(() => (window as any).__run.failed as string | null);

test('playing the sample level from start to finish is smooth', async ({ page }) => {
  test.setTimeout(120_000);
  await openStress(page);
  await openCourse(page);
  await playCourse(page);
  await startFrames(page);
  await page.waitForFunction(() => (window as any).__run.done || (window as any).__run.failed, undefined, { timeout: 100_000 });
  const r = await stopFrames(page);
  report('the sample level, played from start to finish', r);
  expect(await failed(page)).toBeNull();
  check(r);
});

test('a level of 35 courses, every kind of piece at work: it starts quickly, plays smoothly, and pans smoothly with trails and checks', async ({ page }) => {
  test.setTimeout(120_000);
  await openStress(page);
  const pieces = await openCourse(page, 5, 7);
  expect(pieces).toBeGreaterThan(3500);
  const start = await playCourse(page);
  console.log(`${pieces} pieces: play starts in ${start.toFixed(0)} ms`);
  expect(start).toBeLessThan(1000);
  await page.waitForTimeout(300);
  await startFrames(page);
  await page.waitForTimeout(25_000);
  const playing = await stopFrames(page);
  report(`playing a level of ${pieces} pieces of every kind`, playing);
  expect(await failed(page)).toBeNull();
  check(playing);

  await page.keyboard.press('Escape');
  const seen = await page.evaluate(() => ({ trails: (window as any).__omnia.view.play.trails?.attempts.length, playing: (window as any).__omnia.view.play.active }));
  expect(seen).toEqual({ trails: 1, playing: false });
  const box = (await page.getByTestId('canvas').boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForTimeout(300);
  await startFrames(page);
  for (let i = 0; i < 90; i++) {
    await page.mouse.wheel(i % 30 < 15 ? 12 : -12, 6);
    await page.waitForTimeout(16);
  }
  const busy = await page.evaluate(() => (window as any).__omnia.view.jumps.busy);
  const panning = await stopFrames(page);
  report(`panning it with a trail and jump checks (${busy ? 'still checking' : 'done'})`, panning);
  check(panning);
});

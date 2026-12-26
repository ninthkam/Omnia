import { expect, test, type Page } from '@playwright/test';
import type { Scene } from '../shots/scene';
import { openRoomLevel, until } from '../support/play';

/** A cracked wall drawn over a solid one, a crumbling bridge over a pit, a bumper and a cracked floor. */
const SCENE: Scene = {
  rooms: [
    {
      name: 'Quarry',
      color: '#ffb35c',
      parts: [[10, 10, 16, 5]],
      terrain: {
        blocks: [[[0, 16, 26, 4]], [[40, 16, 24, 4]], [[12, 0, 4, 16]]],
        surfaces: [['breakable', 12, 12, 4, 4], ['crumbling', 26, 16, 14, 1], ['bumper', 46, 15, 5, 1]],
        platforms: [[54, 10, 8, 'breakable']],
        figures: [[8, 16]],
      },
    },
  ],
};

const place = (page: Page, x: number, y: number) => page.evaluate(([x, y]) => (window as any).__omnia.view.play.session.place({ x, y }), [x, y] as const);
const gone = (page: Page) => page.evaluate(() => [...(window as any).__omnia.view.play.session.setup.world.changed].filter((p: any) => p.gone).length);
/** The colour drawn at a place in the level, in tiles. */
const colourAt = (page: Page, x: number, y: number) =>
  page.evaluate(
    ([x, y]) => {
      const { view, editor } = (window as any).__omnia;
      const { camera } = view.play;
      const room = editor.activeSheet.rooms[0].parts[0];
      const k = camera.zoom * devicePixelRatio;
      const { data } = view.canvas.getContext('2d').getImageData(Math.round((x! * 8 + room.x - camera.x) * k), Math.round((y! * 8 + room.y - camera.y) * k), 1, 1);
      return [...data].slice(0, 3);
    },
    [x, y],
  );

/** Whether two colours look the same: rounding may differ by a step. */
const alike = (a: number[], b: number[]) => a.every((v, i) => Math.abs(v - b[i]!) <= 3);

test('a dash breaks a cracked wall and leaves a hole, respawning mends it, and the world never changes', async ({ page }) => {
  const errors = await openRoomLevel(page, SCENE, 'Quarry', { characterInPlay: true });
  await page.keyboard.press('Enter');
  await page.getByTestId('ability-dash').check();
  await page.getByTestId('character-dashLength').fill('12');
  await page.keyboard.press('Enter');
  await page.getByTestId('canvas').focus();
  const before = await page.evaluate(() => JSON.stringify((window as any).__omnia.editor.doc));
  await until(page, 'c.grounded');
  await page.waitForTimeout(100);
  const cracked = await colourAt(page, 14.1, 12.8);
  const open = await colourAt(page, 6.5, 8.5);
  expect(alike(cracked, open)).toBe(false);

  await page.keyboard.down('ArrowRight');
  await until(page, 'c.x > 11.4 && c.vx === 0');
  await page.keyboard.press('x', { delay: 60 });
  await until(page, 'c.x > 17');
  await page.keyboard.up('ArrowRight');
  expect(await gone(page)).toBe(1);
  // Once the bits have gone the open room is seen through it, not the wall behind.
  await page.waitForTimeout(900);
  expect(alike(await colourAt(page, 14.1, 12.8), open)).toBe(true);
  expect(alike(await colourAt(page, 14.1, 8.5), open)).toBe(false);

  await page.keyboard.press('r');
  await page.waitForTimeout(100);
  expect(await gone(page)).toBe(0);
  expect(alike(await colourAt(page, 14.1, 12.8), cracked)).toBe(true);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('level-bar')).toBeVisible();
  expect(await page.evaluate(() => JSON.stringify((window as any).__omnia.editor.doc))).toBe(before);
  expect(errors).toEqual([]);
});

test('crumbling ground falls, and a platform breaks under a long fall', async ({ page }) => {
  await openRoomLevel(page, SCENE, 'Quarry');
  await page.keyboard.press('Enter');
  await place(page, 33, 15.9);
  await until(page, 'c.grounded');
  expect(await gone(page)).toBe(0);
  await until(page, 'c.y > 19');
  expect(await gone(page)).toBe(1);
  // From 3 tiles up it holds, and from 6 it does not.
  await place(page, 58, 7);
  await until(page, 'c.grounded && c.y < 10.1');
  expect(await gone(page)).toBe(0);
  await place(page, 58, 3.9);
  await until(page, 'c.grounded && c.y > 15.9');
  expect(await gone(page)).toBe(1);
});

test('a bumper throws the character, lower when its weight is set higher', async ({ page }) => {
  await openRoomLevel(page, SCENE, 'Quarry', { characterInPlay: true });
  await page.keyboard.press('Enter');
  await place(page, 48.5, 13);
  await until(page, 'c.y < 9.3');
  await page.getByTestId('character-weight').fill('4');
  await page.keyboard.press('Enter');
  await page.getByTestId('character-breakHeight').fill('2');
  await page.keyboard.press('Enter');
  await place(page, 48.5, 13);
  await until(page, 'c.vy < 0');
  await until(page, 'c.vy > 0');
  expect(await page.evaluate(() => (window as any).__omnia.view.play.session.character.peak)).toBeCloseTo(13.5, 0);
  await place(page, 58, 7);
  await until(page, 'c.y > 11');
  expect(await gone(page)).toBe(1);
  // Both are ordinary settings of the character, and undo like the others.
  await page.keyboard.press('Escape');
  await page.getByTestId('canvas').focus();
  await page.keyboard.press('ControlOrMeta+z');
  await page.keyboard.press('ControlOrMeta+z');
  expect(await page.evaluate(() => { const [c] = (window as any).__omnia.editor.doc.characters; return [c.weight, c.breakHeight]; })).toEqual([1, 6]);
});

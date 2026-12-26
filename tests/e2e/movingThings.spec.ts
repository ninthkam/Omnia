import { expect, test, type Page } from '@playwright/test';
import type { Scene } from '../shots/scene';
import { character, openRoomLevel, until } from '../support/play';

/** A platform over a pit, a ball, a trap door, and a launch pad to a ledge. */
const SCENE: Scene = {
  rooms: [
    {
      name: 'Works',
      color: '#5ad1ff',
      parts: [[10, 10, 24, 5]],
      terrain: {
        blocks: [[[0, 16, 8, 4]], [[24, 16, 20, 4]], [[48, 16, 48, 4]], [[84, 8, 12, 8]]],
        moving: [{ mover: [[10, 16], [22, 16]], size: [4, 0] }, { roller: [[42, 15], [28, 15]] }, { trapDoor: [44, 16, 4] }, { launchPad: [70, 16], aim: [16, -8] }],
        figures: [[6, 16]],
      },
    },
  ],
};

const place = (page: Page, x: number, y: number) => page.evaluate(([x, y]) => (window as any).__omnia.view.play.session.place({ x, y }), [x, y] as const);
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
const alike = (a: number[], b: number[]) => a.every((v, i) => Math.abs(v - b[i]!) <= 3);

test('a platform carries the character over a pit, is drawn where it is, and the world never changes', async ({ page }) => {
  const errors = await openRoomLevel(page, SCENE, 'Works');
  const before = await page.evaluate(() => JSON.stringify((window as any).__omnia.editor.doc));
  await page.keyboard.press('Enter');
  await place(page, 10, 15.9);
  await until(page, 'c.ride && c.x > 16', true);
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  const x = await page.evaluate(() => (window as any).__omnia.view.play.session.setup.world.travel.movers[0].x);
  const bar = await colourAt(page, x + 1.6, 16.12);
  // It has left the place it started at.
  expect(alike(await colourAt(page, 9, 16.12), bar)).toBe(false);
  await page.evaluate(() => { delete (window as any).__omnia.view.play.session.advance; });
  // Over the rest of the pit in one jump, with a second to spare before the platform turns back.
  await until(page, 'c.x > 18');
  await page.keyboard.down('ArrowRight');
  await page.keyboard.press('Space', { delay: 200 });
  await until(page, 'c.grounded && !c.ride && c.x > 24.5');
  await page.keyboard.up('ArrowRight');
  await page.keyboard.press('r');
  await until(page, 's.setup.world.travel.movers[0].x < 11 && s.setup.world.travel.movers[0].gone < 1');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('level-bar')).toBeVisible();
  expect(await page.evaluate(() => JSON.stringify((window as any).__omnia.editor.doc))).toBe(before);
  expect(errors).toEqual([]);
});

test('a ball kills, a trap door drops open and closes, and a launch pad reaches its ledge', async ({ page }) => {
  await openRoomLevel(page, SCENE, 'Works');
  await page.keyboard.press('Enter');
  await place(page, 34, 16);
  await until(page, 's.deaths === 1');
  await place(page, 46, 15.9);
  await until(page, 'c.y > 19 && s.setup.world.travel.doors[0].open');
  await until(page, '!s.setup.world.travel.doors[0].open');
  await place(page, 66, 16);
  await page.keyboard.down('ArrowRight');
  await until(page, 'c.thrown > 0');
  await page.keyboard.up('ArrowRight');
  await until(page, 'c.grounded && c.y < 8.1');
  expect((await character(page))!.x).toBeGreaterThan(84);
});

test('speed is set in the inspector, for several at once, and undone in one step', async ({ page }) => {
  await openRoomLevel(page, SCENE, 'Works');
  const speeds = () => page.evaluate(() => (window as any).__omnia.editor.levelContents.filter((e: any) => e.path).map((e: any) => e.speed ?? null));
  const select = (types: string[]) => page.evaluate((types) => { const { editor } = (window as any).__omnia; editor.setElementSelection(editor.levelContents.filter((e: any) => types.includes(e.type)).map((e: any) => e.id)); }, types);
  await select(['trapDoor']);
  await expect(page.getByTestId('moving-width')).toBeVisible();
  await expect(page.getByTestId('moving-speed')).toHaveCount(0);
  await select(['mover']);
  await expect(page.getByTestId('moving-speed')).toHaveValue('4');
  await select(['mover', 'roller']);
  await expect(page.getByTestId('moving-speed')).toHaveValue('');
  await page.getByTestId('moving-speed').fill('12');
  await page.keyboard.press('Enter');
  expect(await speeds()).toEqual([12, 12]);
  await page.getByTestId('canvas').focus();
  await page.keyboard.press('ControlOrMeta+z');
  expect(await speeds()).toEqual([null, null]);
});

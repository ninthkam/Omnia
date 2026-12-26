import { expect, test, type Page } from '@playwright/test';
import type { Scene } from '../shots/scene';
import { character, openRoomLevel, until } from '../support/play';

/** A lever that runs a platform over a pit, a plate for the door and a key, and an area that lets a ball go. */
const SCENE: Scene = {
  rooms: [
    {
      name: 'Pump House',
      color: '#7ddf8e',
      parts: [[10, 10, 16, 5]],
      terrain: {
        blocks: [[[0, 16, 8, 4]], [[24, 16, 40, 4]]],
        moving: [{ mover: [[10, 16], [22, 16]], size: [4, 0] }, { roller: [[30, 15], [44, 15]] }],
        triggers: [['lever', 4, 15], ['plate', 56, 15.75], ['area', 36, 8, 4, 8]],
        items: [['key', 60, 10]],
        wires: [['trigger:0', 'mover:0'], ['trigger:1', 'door:0'], ['trigger:1', 'item:0'], ['trigger:2', 'roller:0']],
        figures: [[4.5, 16]],
      },
    },
    { name: 'Garden', color: '#5ad1ff', parts: [[26, 10, 8, 5]] },
  ],
  doors: [{ room: 'Pump House', side: 'e', offset: 3 }],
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

test('a lever sets a platform going and stops it again, and the world never changes', async ({ page }) => {
  const errors = await openRoomLevel(page, SCENE, 'Pump House');
  const before = await page.evaluate(() => JSON.stringify((window as any).__omnia.editor.doc));
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('play-hints')).toContainText('Use');
  await until(page, 'c.grounded && s.ticks > 60');
  expect(await page.evaluate(() => (window as any).__omnia.view.play.session.setup.world.travel.movers[0].x)).toBe(10);
  const waiting = await colourAt(page, 10, 16.12);
  await page.keyboard.press('e', { delay: 60 });
  await until(page, 's.setup.world.travel.movers[0].x > 11');
  // It was dim while it waited.
  expect(alike(await colourAt(page, 12, 16.12), waiting)).toBe(false);
  await page.keyboard.press('e', { delay: 60 });
  await until(page, '!s.setup.world.signals.triggers[0].on');
  const at = await page.evaluate(() => (window as any).__omnia.view.play.session.setup.world.travel.movers[0].x);
  await page.waitForTimeout(200);
  expect(await page.evaluate(() => (window as any).__omnia.view.play.session.setup.world.travel.movers[0].x)).toBeCloseTo(at, 0);
  await page.keyboard.press('r');
  await until(page, 's.setup.world.travel.movers[0].x === 10');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('level-bar')).toBeVisible();
  expect(await page.evaluate(() => JSON.stringify((window as any).__omnia.editor.doc))).toBe(before);
  expect(errors).toEqual([]);
});

test('a plate opens a door and brings a key, and an area lets a ball go', async ({ page }) => {
  await openRoomLevel(page, SCENE, 'Pump House');
  await page.keyboard.press('Enter');
  await place(page, 50, 16);
  await until(page, 'c.grounded && s.ticks > 60');
  const bar = await colourAt(page, 64, 14);
  const states = () => page.evaluate(() => [...(window as any).__omnia.view.play.session.setup.world.signals.links.values()].map((l: any) => l.on));
  expect(await states()).toEqual([false, false, false, false]);
  await page.keyboard.down('ArrowRight');
  await until(page, 'c.x > 56.8');
  await page.keyboard.up('ArrowRight');
  await page.waitForTimeout(150);
  expect(await states()).toEqual([false, true, true, false]);
  expect(alike(await colourAt(page, 64, 14), bar)).toBe(false);
  await page.keyboard.down('ArrowRight');
  await until(page, 'c.x > 60');
  await page.keyboard.up('ArrowRight');
  await page.waitForTimeout(100);
  // Off the plate the door is shut again, and the key is still there.
  expect(await states()).toEqual([false, false, true, false]);

  await place(page, 38, 16);
  await until(page, 's.deaths === 1');
  expect(await character(page)).toMatchObject({ deaths: 1 });
});

test('Y on a gamepad pulls a lever', async ({ page }) => {
  await page.addInitScript(() => {
    const pad = { connected: true, mapping: 'standard', id: 'Test pad', index: 0, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })) };
    (window as any).__pad = pad;
    navigator.getGamepads = () => [null, pad] as any;
  });
  await openRoomLevel(page, SCENE, 'Pump House');
  await page.keyboard.press('Enter');
  await until(page, 'c.grounded');
  await page.evaluate(() => { (window as any).__pad.buttons[3] = { pressed: true, touched: true, value: 1 }; });
  await until(page, 's.setup.world.signals.triggers[0].on && s.setup.world.travel.movers[0].x > 10.5');
});

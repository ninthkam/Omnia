import { expect, test, type Page } from '@playwright/test';
import type { Scene } from '../shots/scene';
import { character, openRoomLevel, until } from '../support/play';

/** A key, a save point, a lock that starts a platform, and the locked door the key is for. */
const SCENE: Scene = {
  requirements: [
    { name: 'Red Key', color: '#ff5a5a', kind: 'key' },
    { name: 'Dash Belt', color: '#5ad1ff', kind: 'ability' },
  ],
  rooms: [
    {
      name: 'Old Hall',
      color: '#b79cff',
      parts: [[10, 10, 16, 5]],
      terrain: {
        blocks: [[[0, 16, 64, 4]]],
        moving: [{ mover: [[30, 6], [40, 6]], size: [4, 0] }],
        items: [['lock', 6, 15.4, '', 'Red Key'], ['key', 14, 15.4, '', 'Red Key'], ['upgrade', 18, 15.4, '', 'Dash Belt'], ['save', 24, 15.4], ['currency', 30, 15.4]],
        wires: [['item:0', 'mover:0']],
        figures: [[10, 16]],
      },
    },
    { name: 'Garden', color: '#7ddf8e', parts: [[26, 10, 8, 5]] },
  ],
  doors: [{ room: 'Old Hall', side: 'e', offset: 3, type: 'locked', requirement: 'Red Key' }],
};

/** What is said at the foot of the view, caught as it is drawn. */
const listen = (page: Page) =>
  page.evaluate(() => {
    const said = new Set<string>();
    (window as any).__said = said;
    const ctx = (window as any).__omnia.view.canvas.getContext('2d');
    const fill = ctx.fillText.bind(ctx);
    ctx.fillText = (t: string, ...rest: number[]) => {
      said.add(t);
      return fill(t, ...rest);
    };
  });
const heard = (page: Page, text: string) => expect.poll(() => page.evaluate((t) => (window as any).__said.has(t), text)).toBe(true);
const items = (page: Page) => page.evaluate(() => (window as any).__omnia.view.play.session.setup.world.items.list.map((i: any) => i.on));
const walk = async (page: Page, way: 'ArrowLeft' | 'ArrowRight', until_: string) => {
  await page.keyboard.down('Shift');
  await page.keyboard.down(way);
  await until(page, until_);
  await page.keyboard.up(way);
  await page.keyboard.up('Shift');
};

test('a key opens its lock and its door, a save point keeps it, and the world never changes', async ({ page }) => {
  const errors = await openRoomLevel(page, SCENE, 'Old Hall');
  await page.evaluate(async () => {
    const { editor } = (window as any).__omnia;
    const { setAbility, setPlayerHas } = await import(/* @vite-ignore */ ['', 'src', 'commands', 'characters.ts'].join('/'));
    const belt = editor.doc.requirements[1].id;
    editor.dispatch(setAbility(editor.doc, editor.doc.characters[0].id, 'dash', { on: true, requirementId: belt }));
    editor.dispatch(setPlayerHas(editor.doc, belt, false));
  });
  const before = await page.evaluate(() => JSON.stringify((window as any).__omnia.editor.doc));
  await listen(page);
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('play-hints')).not.toContainText('Dash');

  await walk(page, 'ArrowLeft', 'c.x < 6.5');
  await heard(page, 'Needs Red Key');
  expect(await items(page)).toEqual([false, false, false, false, false]);
  await walk(page, 'ArrowRight', 'c.x > 15');
  await heard(page, 'Got Red Key');
  await walk(page, 'ArrowLeft', 'c.x < 6.5');
  await heard(page, 'Opened with Red Key');
  await until(page, 's.setup.world.travel.movers[0].x > 30.5');

  await walk(page, 'ArrowRight', 'c.x > 19');
  await heard(page, 'Got Dash Belt. You can now use: Dash');
  await expect(page.getByTestId('play-hints')).toContainText('Dash');
  await walk(page, 'ArrowRight', 'c.x > 31');
  await heard(page, 'Saved here');
  expect(await items(page)).toEqual([true, true, true, true, true]);
  await page.keyboard.press('r');
  await until(page, 'Math.abs(c.x - 24) < 0.1');
  expect(await items(page)).toEqual([true, true, true, true, false]);

  await walk(page, 'ArrowRight', 's.room !== s.rooms.first');
  expect(await page.evaluate(() => (window as any).__said.has('To Garden: needs Red Key'))).toBe(false);
  expect(await character(page)).toMatchObject({ deaths: 0 });

  await page.keyboard.press('Escape');
  await expect(page.getByTestId('level-bar')).toBeVisible();
  expect(await page.evaluate(() => JSON.stringify((window as any).__omnia.editor.doc))).toBe(before);
  // Playing the hall again starts afresh.
  await page.evaluate(() => {
    const { editor } = (window as any).__omnia;
    editor.switchLevel(editor.activeSheet.rooms[0].id);
  });
  await page.keyboard.press('Enter');
  await until(page, 'c.grounded && Math.abs(c.x - 10) < 0.1');
  expect(await items(page)).toEqual([false, false, false, false, false]);
  expect(errors).toEqual([]);
});

test('without its key a door says what it needs, and Player has lists keys', async ({ page }) => {
  await openRoomLevel(page, SCENE, 'Old Hall');
  await listen(page);
  await page.keyboard.press('Enter');
  await page.evaluate(() => (window as any).__omnia.view.play.session.place({ x: 62, y: 16 }));
  await walk(page, 'ArrowRight', 's.frame().exit');
  await heard(page, 'To Garden: needs Red Key');
  await page.getByTestId('play-bar').getByRole('button', { name: 'Character' }).click();
  await expect(page.getByTestId('player-has')).toContainText('Red Key');
});

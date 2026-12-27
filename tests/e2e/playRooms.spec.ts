import { expect, test, type Page } from '@playwright/test';
import type { Scene } from '../shots/scene';
import { character, openRoomLevel, until } from '../support/play';

/** A hall that leads right to a garden and down to a cellar, which has no level. */
const SCENE: Scene = {
  rooms: [
    {
      name: 'Old Hall',
      color: '#b79cff',
      parts: [[10, 10, 16, 5]],
      terrain: { blocks: [[[0, 16, 30, 4], [34, 16, 30, 4]]], items: [['currency', 50, 15.4]], figures: [[44, 16]] },
    },
    { name: 'Garden', color: '#7ddf8e', parts: [[26, 9, 12, 6]], terrain: { blocks: [[[0, 20, 48, 4]]], items: [['save', 20, 19.4]] } },
    { name: 'Cellar', color: '#ffb84d', parts: [[14, 15, 8, 4]] },
  ],
  doors: [
    { room: 'Old Hall', side: 'e', offset: 3 },
    { room: 'Old Hall', side: 's', offset: 7.5 },
  ],
};

const inside = (page: Page) => page.evaluate(() => { const { editor, view } = (window as any).__omnia; return editor.index.room(view.play.session.room.id).name; });
const openLevel = (page: Page) => page.evaluate(() => { const { editor } = (window as any).__omnia; return editor.index.room(editor.levelRoomId)?.name ?? null; });
const world = (page: Page) => page.evaluate(() => JSON.stringify((window as any).__omnia.editor.doc));
const run = async (page: Page, way: 'ArrowLeft' | 'ArrowRight', until_: string) => {
  await page.keyboard.down('Shift');
  await page.keyboard.down(way);
  await until(page, until_);
  await page.keyboard.up(way);
  await page.keyboard.up('Shift');
};
const MOVES_AGAIN = '!s.crossing';

test('walks into the next room through a fade, and Stop opens the level it is in', async ({ page }) => {
  const errors = await openRoomLevel(page, SCENE, 'Old Hall');
  const before = await world(page);
  const canUndo = await page.evaluate(() => (window as any).__omnia.editor.canUndo);
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('play-bar')).toContainText('Old Hall');
  // Its darkest moment, seen as it is drawn.
  await page.evaluate(() => {
    const s = (window as any).__omnia.view.play.session;
    const frame = s.frame.bind(s);
    (window as any).__dark = 0;
    s.frame = () => {
      const f = frame();
      (window as any).__dark = Math.max((window as any).__dark, f.fade);
      return f;
    };
  });
  await run(page, 'ArrowRight', `s.rooms.doors.size === 1 && ${MOVES_AGAIN} && c.x > 3`);
  expect(await inside(page)).toBe('Garden');
  await expect(page.getByTestId('play-bar')).toContainText('Garden');
  expect(await page.evaluate(() => (window as any).__dark)).toBeGreaterThan(0.7);
  // The level behind stays open until play stops.
  expect(await openLevel(page)).toBe('Old Hall');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('play-bar')).toHaveCount(0);
  expect(await openLevel(page)).toBe('Garden');
  // The whole room is in view, once the side panels are back.
  const shown = () => page.evaluate(() => {
    const { view, editor } = (window as any).__omnia;
    const { x, y, width, height } = editor.index.room(editor.levelRoomId).parts[0];
    const c = view.camera;
    const r = view.canvas.getBoundingClientRect();
    return (x - c.x) * c.zoom >= 0 && (y - c.y) * c.zoom >= 0 && (x + width - c.x) * c.zoom <= r.width && (y + height - c.y) * c.zoom <= r.height;
  });
  await expect.poll(shown).toBe(true);
  // The way it went in that room is over it, and nothing was changed.
  expect(await page.evaluate(() => { const { view, editor } = (window as any).__omnia; return view.play.trails?.room === editor.levelRoomId; })).toBe(true);
  expect(await world(page)).toBe(before);
  expect(await page.evaluate(() => (window as any).__omnia.editor.canUndo)).toBe(canUndo);
  await page.keyboard.press('Escape');
  expect(await openLevel(page)).toBeNull();
  expect(errors).toEqual([]);
});

test('coming back finds what was done, and Stop there leaves the same level open', async ({ page }) => {
  await openRoomLevel(page, SCENE, 'Old Hall');
  await page.keyboard.press('Enter');
  await run(page, 'ArrowRight', `s.rooms.doors.size === 1 && ${MOVES_AGAIN} && c.x > 2`);
  await run(page, 'ArrowLeft', `s.rooms.doors.size === 2 && ${MOVES_AGAIN} && c.x < 60`);
  expect(await inside(page)).toBe('Old Hall');
  expect(await page.evaluate(() => (window as any).__omnia.view.play.session.room.world.items.list[0].on)).toBe(true);
  await page.getByTestId('play-stop').click();
  expect(await openLevel(page)).toBe('Old Hall');
});

test('falls through a floor into a room without a level, and dies back to the door', async ({ page }) => {
  await openRoomLevel(page, SCENE, 'Old Hall');
  await page.keyboard.press('Enter');
  await page.keyboard.down('ArrowLeft');
  await until(page, `s.rooms.doors.size === 1 && ${MOVES_AGAIN}`);
  await page.keyboard.up('ArrowLeft');
  expect(await inside(page)).toBe('Cellar');
  await until(page, 'c.grounded');
  const { y } = (await character(page))!;
  expect(y).toBeCloseTo(16, 1);
  await page.keyboard.press('r');
  await until(page, 'c.y < 6');
  expect(await inside(page)).toBe('Cellar');
  // Stop there opens the empty level, ready to draw in.
  await page.keyboard.press('Escape');
  expect(await openLevel(page)).toBe('Cellar');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('play-bar')).toContainText('Cellar');
});

test('undoing the character still works in the next room, and an edit elsewhere stops play without opening another level', async ({ page }) => {
  await openRoomLevel(page, SCENE, 'Old Hall');
  await page.keyboard.press('Enter');
  await run(page, 'ArrowRight', `s.rooms.doors.size === 1 && ${MOVES_AGAIN}`);
  await page.evaluate(async () => {
    const { editor } = (window as any).__omnia;
    const { setCharacterNumber } = await import(/* @vite-ignore */ ['', 'src', 'commands', 'characters.ts'].join('/'));
    editor.dispatch(setCharacterNumber(editor.doc, editor.doc.characters[0].id, 'jumpHeight', 9));
  });
  await expect(page.getByTestId('play-bar')).toContainText('Garden');
  expect(await page.evaluate(() => (window as any).__omnia.view.play.session.can.jumpHeight)).toBe(9);
  await page.keyboard.press('ControlOrMeta+z');
  expect(await page.evaluate(() => (window as any).__omnia.view.play.session.can.jumpHeight)).not.toBe(9);
  await page.evaluate(() => (window as any).__omnia.editor.exitContext());
  await expect(page.getByTestId('play-bar')).toHaveCount(0);
  expect(await openLevel(page)).toBeNull();
});

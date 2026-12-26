import { expect, test, type Page } from '@playwright/test';
import type { Scene } from '../shots/scene';
import { character, openRoomLevel, until } from '../support/play';

const MOD = process.platform === 'darwin' ? 'Meta' : 'Control';
const editor = <R>(page: Page, fn: (e: any) => R): Promise<R> => page.evaluate(`(${fn})(window.__omnia.editor)`) as Promise<R>;
const session = <R>(page: Page, fn: (s: any) => R): Promise<R> => page.evaluate(`(${fn})(window.__omnia.view.play.session)`) as Promise<R>;
const profile = (page: Page) => editor(page, (e) => e.doc.characters.find((c: any) => c.id === e.doc.play.characterId));
const world = (page: Page) => editor(page, (e) => JSON.stringify([e.doc.sheets, e.doc.settings]));

const SCENE: Scene = {
  requirements: [{ name: 'Jump Boots', color: '#b48cff', kind: 'ability' }, { name: 'Moss Key', color: '#ffd166', kind: 'key' }],
  rooms: [{ name: 'Shaft', color: '#5ad1ff', parts: [[10, 10, 12, 10]], terrain: { blocks: [[[0, 36, 48, 4]]], platforms: [[4, 22, 6], [4, 10, 6]], figures: [[2, 36]] } }],
};

async function drag(page: Page, id: string, share: number, release = true) {
  const box = (await page.getByTestId(id).boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * share, box.y + box.height / 2, { steps: 5 });
  if (release) await page.mouse.up();
}

test('K opens the panel in a level in place of the inspector; numbers save, undo, and stay in range', async ({ page }) => {
  const errors = await openRoomLevel(page, SCENE, 'Shaft');
  const panel = page.getByTestId('character-panel');
  await page.keyboard.press('k');
  await expect(panel).toBeVisible();
  await expect(page.getByLabel('Inspector', { exact: true })).toHaveCount(0);
  await expect(page.getByTestId('character-toggle')).toHaveAttribute('aria-pressed', 'true');
  const jump = page.getByTestId('character-jumpHeight');
  await jump.fill('6.5');
  await jump.press('Enter');
  expect((await profile(page)).jumpHeight).toBe(6.5);
  await jump.fill('999');
  await jump.press('Enter');
  await expect(jump).toHaveValue('6.5');
  await page.getByTestId('canvas').focus();
  await page.keyboard.press(`${MOD}+z`);
  expect((await profile(page)).jumpHeight).toBe(4);
  await expect(jump).toHaveValue('4');

  // Profiles: copy, name, change, pick the first again.
  await page.getByTestId('character-copy').click();
  await page.getByTestId('character-name').fill('Heavy');
  await page.getByTestId('character-name').press('Enter');
  await drag(page, 'character-walkSpeed-slider', 0);
  expect(await profile(page)).toMatchObject({ name: 'Heavy', walkSpeed: 1 });
  await page.getByTestId('character-pick').selectOption({ label: 'Default' });
  expect(await profile(page)).toMatchObject({ name: 'Default', walkSpeed: 6 });
  await page.getByTestId('character-pick').selectOption({ label: 'Heavy' });
  await page.getByTestId('character-reset').click();
  expect((await profile(page)).walkSpeed).toBe(6);
  await page.getByTestId('character-delete').click();
  expect(await profile(page)).toMatchObject({ name: 'Default' });
  await expect(page.getByTestId('character-delete')).toBeDisabled();

  await page.keyboard.press('k');
  await expect(panel).toHaveCount(0);
  await expect(page.getByLabel('Inspector', { exact: true })).toBeVisible();
  // On the map K does nothing.
  await page.keyboard.press('Escape');
  await page.keyboard.press('k');
  await expect(panel).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('while playing: a slider changes the run live and saves one step; the keys stay with the character; undo never reaches the level', async ({ page }) => {
  const errors = await openRoomLevel(page, SCENE, 'Shaft');
  // An edit of the level to undo, from before play.
  await editor(page, (e) => e.dispatch({ label: 'Mark', apply: (d: any) => ({ ...d, name: 'Marked' }), revert: (d: any) => ({ ...d, name: 'Untitled world' }) }));
  const before = await world(page);
  const depth = await editor(page, (e) => e.undoDepth);
  await page.keyboard.press('Enter');
  await page.keyboard.press('k');
  await expect(page.getByTestId('character-panel')).toBeVisible();
  await until(page, 'c.grounded');

  await page.keyboard.down('d');
  await until(page, 'c.vx > 5.9');
  await drag(page, 'character-walkSpeed-slider', 1, false);
  // Still dragging: already faster, nothing saved yet.
  await until(page, 'c.vx > 12');
  expect((await profile(page)).walkSpeed).toBe(6);
  await page.mouse.up();
  expect((await profile(page)).walkSpeed).toBe(20);
  expect(await editor(page, (e) => e.undoDepth)).toBe(depth + 1);
  await page.keyboard.up('d');
  // The arrows move the character, not the slider just used.
  await page.keyboard.down('ArrowLeft');
  await until(page, 'c.vx < -12');
  await page.keyboard.up('ArrowLeft');
  expect((await profile(page)).walkSpeed).toBe(20);

  // Typing is not for the character, in a number or in a name.
  await until(page, 'c.vx === 0 && c.grounded');
  const x = (await character(page))!.x;
  await page.getByTestId('character-name').fill('');
  await page.getByTestId('character-name').pressSequentially('Dart wasp k');
  await page.waitForTimeout(150);
  expect(await character(page)).toMatchObject({ x, grounded: true });
  await page.getByTestId('character-name').press('Enter');
  expect((await profile(page)).name).toBe('Dart wasp k');
  await page.keyboard.press('Space', { delay: 60 });
  await until(page, '!c.grounded');

  await page.keyboard.press(`${MOD}+z`);
  await page.keyboard.press(`${MOD}+z`);
  await page.keyboard.press(`${MOD}+z`);
  await page.keyboard.press(`${MOD}+z`);
  expect(await profile(page)).toMatchObject({ name: 'Default', walkSpeed: 6 });
  expect(await editor(page, (e) => e.doc.name)).toBe('Marked');
  await page.keyboard.press(`${MOD}+Shift+z`);
  expect((await profile(page)).walkSpeed).toBe(20);
  expect(await character(page)).not.toBeNull();

  await page.keyboard.press('Escape');
  await expect(page.getByTestId('level-bar')).toBeVisible();
  // The panel was opened for playing only.
  await expect(page.getByTestId('character-panel')).toHaveCount(0);
  expect(await world(page)).toBe(before);
  expect(errors).toEqual([]);
});

test('abilities switch off, and follow what the player has', async ({ page }) => {
  await openRoomLevel(page, SCENE, 'Shaft', { characterInPlay: true });
  await page.keyboard.press('Enter');
  await until(page, 'c.grounded');
  await expect(page.getByTestId('player-has').getByRole('listitem')).toHaveText(['Jump Boots', 'Moss Key']);
  await page.getByTestId('ability-jump-link').selectOption({ label: 'Jump Boots' });
  await page.keyboard.press('Space', { delay: 60 });
  await until(page, '!c.grounded');
  await until(page, 'c.grounded');
  await page.getByTestId('player-has').getByRole('checkbox', { name: 'Jump Boots' }).uncheck();
  await page.keyboard.press('Space', { delay: 60 });
  await page.waitForTimeout(100);
  expect((await character(page))!.grounded).toBe(true);
  await page.getByTestId('ability-run').uncheck();
  await page.keyboard.down('Shift');
  await page.keyboard.down('d');
  await until(page, 'c.vx > 5.9');
  await page.waitForTimeout(150);
  expect((await character(page))!.vx).toBeLessThan(6.1);
  await page.keyboard.up('d');
  await page.keyboard.up('Shift');
  // A new ability can be made and linked from here, and play goes on.
  await page.getByTestId('ability-run-link').selectOption({ label: 'New ability…' });
  await expect(page.getByTestId('player-has').getByRole('listitem')).toHaveCount(3);
  expect(await character(page)).not.toBeNull();
});

test('fall damage: a health bar, half gone after 14 tiles, and a respawn when it is empty', async ({ page }) => {
  await openRoomLevel(page, SCENE, 'Shaft', { characterInPlay: true });
  await page.keyboard.press('Enter');
  await until(page, 'c.grounded');
  await expect(page.getByTestId('character-safeFall')).toHaveCount(0);
  expect(await session(page, (s) => s.frame().health)).toBeNull();
  await page.getByTestId('character-fallDamage').check();
  await expect(page.getByTestId('character-safeFall')).toHaveValue('8');
  const bar = () =>
    page.evaluate(() => {
      const { view } = (window as any).__omnia;
      const f = view.play.session.frame().view;
      const cam = view.play.camera;
      const level = view.editor.index.room(view.editor.levelRoomId).level;
      const k = window.devicePixelRatio;
      const [x, y] = [(level.x + f.x * 8 - cam.x) * cam.zoom, (level.y + f.y * 8 - cam.y) * cam.zoom];
      const at = (share: number) => [...view.canvas.getContext('2d').getImageData(Math.round((x + 16 + 160 * share) * k), Math.round((y + 21) * k), 1, 1).data].slice(0, 3).join();
      return [at(0.1), at(0.9)];
    });
  await page.waitForTimeout(50);
  const [left, right] = await bar();
  expect(left).toBe(right);
  // 14 tiles above the floor.
  await session(page, (s) => s.place({ x: 20, y: 22 }));
  await until(page, 'c.grounded');
  expect(await session(page, (s) => s.character.health)).toBeCloseTo(0.5, 1);
  await page.waitForTimeout(900);
  const after = await bar();
  expect(after[0]).toBe(left);
  expect(after[1]).not.toBe(right);
  // 26 tiles: too far, again and again.
  await session(page, (s) => s.place({ x: 20, y: 10 }));
  await until(page, 's.deaths > 0');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('level-bar')).toBeVisible();
});

test('in a narrow window the level bar stays clear of the panel', async ({ page }) => {
  await openRoomLevel(page, SCENE, 'Shaft', { characterInLevel: true });
  for (const width of [1280, 1100, 1000]) {
    await page.setViewportSize({ width, height: 720 });
    const bar = (await page.getByTestId('level-bar').boundingBox())!;
    const panel = (await page.getByTestId('character-panel').boundingBox())!;
    const last = (await page.getByTestId('level-bar').locator('button').last().boundingBox())!;
    expect(bar.x + bar.width, `${width}`).toBeLessThan(panel.x);
    expect(last.x + last.width, `${width}`).toBeLessThanOrEqual(bar.x + bar.width);
  }
});

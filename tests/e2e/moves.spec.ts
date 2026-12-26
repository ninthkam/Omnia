import { expect, test, type Page } from '@playwright/test';
import type { Scene } from '../shots/scene';
import { character, openRoomLevel, until } from '../support/play';

const world = (page: Page) => page.evaluate(() => { const { doc } = (window as any).__omnia.editor; return JSON.stringify([doc.sheets, doc.settings]); });
const place = (page: Page, x: number, y: number) => page.evaluate(([x, y]) => (window as any).__omnia.view.play.session.place({ x, y }), [x, y] as const);
const ability = (page: Page, id: string) => page.getByTestId(`ability-${id}`);

/** A tall shaft 4 tiles wide between two walls, and open air to the right of it. */
const SCENE: Scene = {
  requirements: [{ name: 'Dash', color: '#5ef0e0', kind: 'ability' }],
  rooms: [{ name: 'Shaft', color: '#5ad1ff', parts: [[10, 10, 16, 10]], terrain: { blocks: [[[0, 36, 64, 4]], [[8, 6, 4, 30]], [[16, 6, 4, 30]]], figures: [[14, 36]] } }],
};

test('slides down a wall and jumps up between two of them, on the settings a world starts with', async ({ page }) => {
  const errors = await openRoomLevel(page, SCENE, 'Shaft');
  const before = await world(page);
  await page.keyboard.press('Enter');
  await place(page, 12.6, 16);
  await page.keyboard.down('ArrowLeft');
  await until(page, "c.pose === 'slide' && Math.abs(c.vy - 4) < 0.01");
  await page.keyboard.up('ArrowLeft');
  await place(page, 14, 36);
  await until(page, 'c.grounded');
  // Up the shaft: across and up, off one wall and then the other.
  await page.keyboard.down('ArrowRight');
  await page.keyboard.press('Space', { delay: 120 });
  let side = 1;
  const start = (await character(page))!.y;
  for (let i = 0; i < 5; i++) {
    await until(page, `c.wallTime > 0 && c.wallSide === ${side} && !c.grounded`);
    await page.keyboard.up(side === 1 ? 'ArrowRight' : 'ArrowLeft');
    await page.keyboard.down(side === 1 ? 'ArrowLeft' : 'ArrowRight');
    await page.keyboard.press('Space', { delay: 150 });
    side = -side;
  }
  expect((await character(page))!.y).toBeLessThan(start - 5);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('level-bar')).toBeVisible();
  expect(await world(page)).toBe(before);
  expect(errors).toEqual([]);
});

test('double jump, dash and glide switch on in the panel, with their numbers, keys and links', async ({ page }) => {
  await openRoomLevel(page, SCENE, 'Shaft', { characterInPlay: true });
  await page.keyboard.press('Enter');
  const hints = page.getByTestId('play-hints');
  await expect(ability(page, 'wallSlide')).toBeChecked();
  await expect(ability(page, 'dash')).not.toBeChecked();
  await expect(page.getByTestId('character-dashLength')).toHaveCount(0);
  await expect(hints).not.toContainText('Dash');
  await place(page, 40, 36);
  await until(page, 'c.grounded');
  await page.keyboard.press('x', { delay: 50 });
  expect((await character(page))!.x).toBeCloseTo(40, 1);

  await ability(page, 'dash').check();
  await expect(hints).toContainText('Dash');
  await page.getByTestId('character-dashLength').fill('8');
  await page.getByTestId('character-dashLength').press('Enter');
  for (const [key, x] of [['x', 48], ['j', 56]] as const) {
    await page.keyboard.press(key, { delay: 50 });
    await until(page, `c.dash === 0 && c.x > ${x - 1}`);
    expect((await character(page))!.x).toBeCloseTo(x, 0);
    await page.waitForTimeout(250);
  }
  // Without the ability it is linked to there is no dash.
  await page.getByTestId('ability-dash-link').selectOption({ label: 'Dash' });
  await page.getByTestId('player-has').getByRole('checkbox').uncheck();
  await expect(hints).not.toContainText('Dash');

  await ability(page, 'doubleJump').check();
  await ability(page, 'glide').check();
  await place(page, 40, 36);
  await until(page, 'c.grounded');
  await page.keyboard.press('Space', { delay: 150 });
  await until(page, 'c.vy > 0');
  await page.keyboard.down('Space');
  await until(page, 'c.doubled && c.vy < 0');
  await until(page, "c.pose === 'glide' && Math.abs(c.vy - 3) < 0.01");
  await page.keyboard.up('Space');
  await until(page, 'c.vy > 5 || c.grounded');
  await page.keyboard.press('Escape');
});

/** A plain wall with a climbable strip on its left side, and a plain one further right. */
const CLIFF: Scene = {
  requirements: [{ name: 'Wall Climb', color: '#ffd166', kind: 'ability' }],
  rooms: [{ name: 'Cliff', color: '#5ad1ff', parts: [[10, 10, 16, 6]], terrain: { blocks: [[[0, 20, 64, 4]], [[21, 10, 6, 10]], [[40, 10, 6, 10]]], surfaces: [['climbable', 20, 10, 1, 10]], figures: [[5, 20]] } }],
};

test('climbs climbable ground on to the ledge, kicks off it, and leaves plain walls alone', async ({ page }) => {
  const errors = await openRoomLevel(page, CLIFF, 'Cliff');
  const before = await world(page);
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('play-hints')).toContainText('Grab');
  await place(page, 19, 20);
  await until(page, 'c.grounded');
  await page.keyboard.down('ArrowRight');
  await page.keyboard.down('c');
  await page.keyboard.down('ArrowUp');
  await until(page, "c.pose === 'climb' && c.y < 16");
  await page.keyboard.press('Space', { delay: 60 });
  await until(page, 'c.hold === 0 && c.x < 19');
  await until(page, 'c.grounded && c.y < 10.1 && c.x > 20');
  for (const key of ['c', 'ArrowUp', 'ArrowRight']) await page.keyboard.up(key);
  // Held beside a plain wall, grab does nothing.
  await place(page, 39, 15);
  await page.keyboard.down('ArrowRight');
  await page.keyboard.down('l');
  await until(page, 'c.grounded');
  expect((await character(page))!.y).toBeCloseTo(20, 1);
  await page.keyboard.up('l');
  await page.keyboard.up('ArrowRight');
  await page.keyboard.press('Escape');
  expect(await world(page)).toBe(before);
  expect(errors).toEqual([]);
});

test('running empties the bar, and stamina and Climb are set in the panel', async ({ page }) => {
  await openRoomLevel(page, CLIFF, 'Cliff', { characterInPlay: true });
  await page.keyboard.press('Enter');
  const drain = page.getByTestId('character-runDrain');
  await drain.fill('100');
  await drain.press('Enter');
  await place(page, 2, 20);
  await until(page, 'c.grounded');
  await page.keyboard.down('Shift');
  await page.keyboard.down('ArrowRight');
  await until(page, 'c.tired');
  await until(page, 'c.stamina > 0.25 || c.vx < 6.1');
  await page.keyboard.up('ArrowRight');
  await page.keyboard.up('Shift');
  await until(page, 'c.stamina === 1');
  await page.getByTestId('character-infiniteStamina').check();
  await expect(drain).toHaveCount(0);
  expect(await page.evaluate(() => (window as any).__omnia.view.play.session.frame().stamina)).toBeNull();
  await page.getByTestId('ability-climb-link').selectOption({ label: 'Wall Climb' });
  await page.getByTestId('player-has').getByRole('checkbox').uncheck();
  await expect(page.getByTestId('play-hints')).not.toContainText('Grab');
  await page.keyboard.press('Escape');
});

/** A pool between two banks. */
const POOL: Scene = {
  requirements: [{ name: 'Swimming Fins', color: '#5ad1ff', kind: 'ability' }],
  rooms: [{ name: 'Pool', color: '#5ad1ff', parts: [[10, 10, 16, 6]], terrain: { blocks: [[[0, 22, 64, 2]], [[0, 10, 16, 12]], [[40, 10, 24, 12]]], surfaces: [['water', 16, 11, 24, 11]], figures: [[12, 10]] } }],
};

test('walks into water, swims, loses air under it, breathes at the surface and leaps out', async ({ page }) => {
  await openRoomLevel(page, POOL, 'Pool');
  const before = await page.evaluate(() => JSON.stringify((window as any).__omnia.editor.doc));
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('play-bar')).toContainText('Swim');
  await page.keyboard.down('ArrowRight');
  await until(page, "c.pose === 'swim'");
  await page.keyboard.down('ArrowDown');
  await until(page, 'c.under && c.y > 18 && c.stamina < 0.95');
  await page.keyboard.up('ArrowDown');
  await page.keyboard.down('w');
  await until(page, '!c.under && c.stamina === 1 && c.x > 39');
  await page.keyboard.up('w');
  await page.keyboard.press('Space', { delay: 400 });
  await until(page, 'c.grounded && c.x > 41 && c.y < 10.1');
  await page.keyboard.up('ArrowRight');
  await page.keyboard.press('Escape');
  expect(await page.evaluate(() => JSON.stringify((window as any).__omnia.editor.doc))).toBe(before);
});

test('without Swim the character sinks and walks the bottom, and its settings are in the panel', async ({ page }) => {
  await openRoomLevel(page, POOL, 'Pool', { characterInPlay: true });
  await page.keyboard.press('Enter');
  await page.getByTestId('ability-swim-link').selectOption({ label: 'Swimming Fins' });
  await page.getByTestId('character-buoyancy').fill('-3');
  await page.keyboard.press('Enter');
  await page.getByTestId('character-airDrain').fill('5');
  await page.keyboard.press('Enter');
  expect(await page.evaluate(() => { const { moves } = (window as any).__omnia.view.play.session; return [moves.canSwim, moves.buoyancy, moves.stamina.air]; })).toEqual([true, -3, 5]);
  await page.getByLabel('Swimming Fins').last().uncheck();
  await expect(page.getByTestId('play-bar')).not.toContainText('Swim');
  await page.getByTestId('canvas').focus();
  await page.evaluate(() => (window as any).__omnia.view.play.session.place({ x: 28, y: 14 }));
  await until(page, 'c.grounded && c.under && c.y > 21.9');
});

/** A pool with a strong current to the right, and a gentle one that was drawn without a strength. */
const DRAIN: Scene = {
  rooms: [{ name: 'Drain', color: '#5ad1ff', parts: [[10, 10, 16, 6]], terrain: { blocks: [[[0, 22, 64, 2]]], surfaces: [['water', 0, 8, 40, 14, 'e', 10], ['water', 40, 8, 24, 14, 'w']], figures: [[12, 22]] } }],
};

test('currents carry the character, and their strength is set in the inspector', async ({ page }) => {
  await openRoomLevel(page, DRAIN, 'Drain');
  const flows = () => page.evaluate(() => (window as any).__omnia.editor.levelContents.filter((e: any) => e.flow).map((e: any) => e.flowSpeed ?? null));
  await page.evaluate(() => { const { editor } = (window as any).__omnia; editor.setElementSelection([editor.levelContents.find((e: any) => e.flow === 'w').id]); });
  await expect(page.getByTestId('flow-speed')).toHaveValue('3');
  await expect(page.getByTestId('flow-hint')).toContainText('can swim against');
  await page.getByTestId('flow-speed').fill('8');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('flow-hint')).toContainText('Too strong');
  expect(await flows()).toEqual([10, 8]);
  await page.getByTestId('canvas').focus();
  await page.keyboard.press('ControlOrMeta+z');
  expect(await flows()).toEqual([10, null]);

  await page.evaluate(() => (window as any).__omnia.editor.setElementSelection([]));
  await page.keyboard.press('Enter');
  await page.evaluate(() => (window as any).__omnia.view.play.session.place({ x: 12, y: 16 }));
  await page.keyboard.down('ArrowLeft');
  await until(page, 'c.x > 16');
  await page.keyboard.up('ArrowLeft');
});

test('swim dash leaps out of the water, water breath keeps the bar full, and both are set in the panel', async ({ page }) => {
  await openRoomLevel(page, POOL, 'Pool', { characterInPlay: true });
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('play-bar')).not.toContainText('Dash');
  await page.getByTestId('ability-swimDash').check();
  await expect(page.getByTestId('play-bar')).toContainText('Dash');
  await page.getByTestId('character-leapHeight').fill('8');
  await page.keyboard.press('Enter');
  await page.getByTestId('ability-waterBreath').check();
  await page.getByTestId('canvas').focus();
  await page.evaluate(() => (window as any).__omnia.view.play.session.place({ x: 28, y: 18 }));
  await until(page, 'c.under');
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => (window as any).__omnia.view.play.session.character.stamina)).toBe(1);
  await page.keyboard.down('ArrowUp');
  await until(page, 'c.y < 14');
  await page.keyboard.press('x', { delay: 60 });
  // 8 tiles above the surface at 11.
  await until(page, 'c.y < 3.6');
  await page.keyboard.up('ArrowUp');
  await until(page, "c.pose === 'swim'");
});

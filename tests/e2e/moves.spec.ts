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

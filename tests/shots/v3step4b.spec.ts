import { test } from '@playwright/test';
import { type Scene } from './scene';
import { openRoomLevel, until } from '../support/play';

/** Pictures for currents, the swim dash and water breath. Run with `npm run shots -- tests/shots/v3step4b.spec.ts`. */

const OUT = process.env.OMNIA_LOOK ?? 'public/whats-new/v3-step-4b';

const SCENE: Scene = {
  requirements: [{ name: 'Deep Breath', color: '#5ad1ff', kind: 'ability' }],
  rooms: [
    {
      name: 'Storm Drain',
      color: '#5ad1ff',
      parts: [[10, 10, 12, 6]],
      terrain: {
        blocks: [[[0, 21, 48, 3]], [[0, 7, 6, 14]], [[42, 7, 6, 14]], [[16, 13, 16, 2]]],
        surfaces: [['water', 6, 8, 10, 13], ['water', 32, 8, 10, 13, 'n'], ['water', 16, 8, 16, 5, 'w', 3], ['water', 16, 15, 16, 6, 'e', 12]],
        items: [['collectible', 45, 6.5]],
        figures: [[3, 7]],
      },
    },
  ],
};

const place = (x: number, y: number) => (window as any).__omnia.view.play.session.place({ x, y });

test('currents', async ({ page }) => {
  await page.setViewportSize({ width: 1120, height: 630 });
  await openRoomLevel(page, SCENE, 'Storm Drain');
  await page.evaluate(() => {
    const { editor } = (window as any).__omnia;
    editor.setElementSelection([editor.levelContents.find((e: any) => e.flowSpeed === 12).id]);
  });
  await page.getByTestId('flow-speed').scrollIntoViewIfNeeded();
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${OUT}/currents.png` });
});

test('dash', async ({ page }) => {
  await page.setViewportSize({ width: 1120, height: 667 });
  await openRoomLevel(page, SCENE, 'Storm Drain', { characterInPlay: true });
  await page.keyboard.press('Enter');
  await page.getByTestId('ability-swimDash').check();
  await page.getByTestId('character-close').click();
  await page.evaluate(`(${place})(34, 18)`);
  await page.keyboard.down('ArrowRight');
  await page.keyboard.down('ArrowUp');
  await page.waitForTimeout(100);
  await page.keyboard.down('x');
  await until(page, 'c.burst > 0 && c.burst < 8', true);
  await page.screenshot({ path: `${OUT}/dash.png`, clip: { x: 0, y: 37, width: 1120, height: 630 } });
});

test('breath', async ({ page }) => {
  await page.setViewportSize({ width: 1120, height: 630 });
  await openRoomLevel(page, SCENE, 'Storm Drain', { characterInPlay: true });
  await page.keyboard.press('Enter');
  await page.getByTestId('ability-swimDash').check();
  await page.getByTestId('ability-waterBreath').check();
  await page.getByTestId('ability-waterBreath-link').selectOption({ label: 'Deep Breath' });
  await page.getByTestId('character-panel').evaluate((e) => { e.scrollTop = document.querySelector<HTMLElement>('[data-testid=ability-swimDash]')!.offsetTop - 140; });
  await page.evaluate(`(${place})(19, 19)`);
  await until(page, "c.pose === 'swim' && c.x > 23", true);
  await page.screenshot({ path: `${OUT}/breath.png` });
});

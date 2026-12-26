import { test } from '@playwright/test';
import { type Scene } from './scene';
import { openRoomLevel, until } from '../support/play';

/** Pictures for climbing and stamina. Run with `npm run shots -- tests/shots/v3step3b.spec.ts`. */

const OUT = process.env.OMNIA_LOOK ?? 'public/whats-new/v3-step-3b';

const SCENE: Scene = {
  requirements: [{ name: 'Wall Climb', color: '#ffd166', kind: 'ability' }],
  rooms: [
    {
      name: 'Mossy Cliff',
      color: '#5ad1ff',
      parts: [[10, 10, 12, 6]],
      terrain: {
        blocks: [[[0, 21, 48, 3]], [[13, 8, 9, 13]], [[40, 4, 8, 17]]],
        shapes: [[[30, 21], [29, 17, 1], [32, 14, 1], [36, 16.5, 1], [36, 21]]],
        surfaces: [['climbable', 12, 8, 1, 13], ['climbable', 39, 4, 1, 11]],
        platforms: [[23, 12, 4]],
        items: [['collectible', 17.5, 7], ['save', 44, 3.5]],
        figures: [[4, 21]],
      },
    },
  ],
};

const place = (x: number, y: number) => (window as any).__omnia.view.play.session.place({ x, y });
/** The boulder is climbable too. */
const moss = () => {
  const { editor } = (window as any).__omnia;
  const rock = editor.levelContents.find((e: any) => e.type === 'shape');
  editor.setElementSelection([rock.id]);
};

test('ground', async ({ page }) => {
  await page.setViewportSize({ width: 1120, height: 630 });
  await openRoomLevel(page, SCENE, 'Mossy Cliff');
  await page.evaluate(moss);
  await page.keyboard.press('7');
  await page.evaluate(() => (window as any).__omnia.editor.setElementSelection([]));
  await page.keyboard.press('b');
  await page.keyboard.press('7');
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${OUT}/ground.png` });
  if (!process.env.OMNIA_THEMES) return;
  for (const themeId of ['outline', 'flat-blocks', 'neon-draft']) {
    await page.evaluate((themeId) => { const { editor } = (window as any).__omnia; editor.dispatch({ label: 'Theme', apply: (d: any) => ({ ...d, settings: { ...d.settings, themeId } }), revert: (d: any) => d }); }, themeId);
    await page.waitForTimeout(200);
    await page.screenshot({ path: `${process.env.OMNIA_THEMES}/${themeId}.png` });
  }
});

test('climb', async ({ page }) => {
  await page.setViewportSize({ width: 1120, height: 667 });
  await openRoomLevel(page, SCENE, 'Mossy Cliff');
  await page.keyboard.press('Enter');
  await page.evaluate(`(${place})(11.5, 18)`);
  await page.keyboard.down('c');
  await page.keyboard.down('ArrowRight');
  await page.keyboard.down('ArrowUp');
  await until(page, "c.pose === 'climb' && c.y < 13.4", true);
  await page.screenshot({ path: `${OUT}/climb.png`, clip: { x: 0, y: 37, width: 1120, height: 630 } });
});

test('stamina', async ({ page }) => {
  await page.setViewportSize({ width: 1120, height: 630 });
  await openRoomLevel(page, SCENE, 'Mossy Cliff', { characterInPlay: true });
  await page.keyboard.press('Enter');
  await page.getByTestId('character-refill-slider').scrollIntoViewIfNeeded();
  await page.getByTestId('character-panel').evaluate((e) => { e.scrollTop += 90; });
  await page.evaluate(`(${place})(38.5, 13)`);
  await page.keyboard.down('c');
  await page.keyboard.down('ArrowRight');
  await page.evaluate(() => { (window as any).__omnia.view.play.session.character.stamina = 0.62; });
  await page.keyboard.down('ArrowUp');
  await until(page, "c.pose === 'climb' && c.y < 9", true);
  await page.screenshot({ path: `${OUT}/stamina.png` });
});

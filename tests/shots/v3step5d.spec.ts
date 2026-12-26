import { test, type Page } from '@playwright/test';
import { type Scene } from './scene';
import { openRoomLevel, until } from '../support/play';

/** Pictures for pickups, save points and doors. Run with `npm run shots -- tests/shots/v3step5d.spec.ts`. */

const OUT = process.env.OMNIA_LOOK ?? 'public/whats-new/v3-step-5d';

const SCENE: Scene = {
  requirements: [
    { name: 'Jump Boots', color: '#5ad1ff', kind: 'ability' },
    { name: 'Red Key', color: '#ff5a5a', kind: 'key' },
  ],
  rooms: [
    {
      name: 'Old Hall',
      color: '#b79cff',
      parts: [[10, 10, 16, 5]],
      terrain: {
        blocks: [[[0, 16, 64, 4]], [[17, 12, 6, 4]], [[50, 13, 5, 3]]],
        platforms: [[6, 11, 5]],
        items: [['upgrade', 8.5, 10.2, '', 'Jump Boots'], ['currency', 19, 11.4], ['currency', 21, 11.4], ['save', 33, 15.3], ['key', 44, 7, '', 'Red Key']],
        figures: [[4, 16]],
      },
    },
    { name: 'Garden', color: '#7ddf8e', parts: [[26, 10, 8, 5]] },
  ],
  doors: [{ room: 'Old Hall', side: 'e', offset: 3, type: 'locked', requirement: 'Red Key' }],
};

const place = (page: Page, x: number, y: number) => page.evaluate(([x, y]) => (window as any).__omnia.view.play.session.place({ x, y }), [x, y] as const);
const open = async (page: Page) => {
  await page.setViewportSize({ width: 1120, height: 667 });
  await openRoomLevel(page, SCENE, 'Old Hall');
  await page.evaluate(async () => {
    const { editor } = (window as any).__omnia;
    const { setAbility, setPlayerHas } = await import(/* @vite-ignore */ ['', 'src', 'commands', 'characters.ts'].join('/'));
    const boots = editor.doc.requirements[0].id;
    editor.dispatch(setAbility(editor.doc, editor.doc.characters[0].id, 'doubleJump', { on: true, requirementId: boots }));
    editor.dispatch(setPlayerHas(editor.doc, boots, false));
  });
  await page.keyboard.press('Enter');
};
const clip = { x: 0, y: 37, width: 1120, height: 630 };

test('pickup', async ({ page }) => {
  await open(page);
  await place(page, 8.5, 11);
  await until(page, 's.frame().touched && c.grounded');
  await page.keyboard.down('ArrowRight');
  await until(page, 'c.x > 12.2', true);
  await page.screenshot({ path: `${OUT}/pickup.png`, clip });
});

test('save', async ({ page }) => {
  await open(page);
  await place(page, 32.2, 16);
  await until(page, 's.frame().savedAt && c.grounded && s.ticks > 30', true);
  await page.screenshot({ path: `${OUT}/save.png`, clip });
});

test('door', async ({ page }) => {
  await open(page);
  await place(page, 63.5, 16);
  await until(page, 's.frame().exit && c.grounded && s.ticks > 30', true);
  await page.screenshot({ path: `${OUT}/door.png`, clip });
});

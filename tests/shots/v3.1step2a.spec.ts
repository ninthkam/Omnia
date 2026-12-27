import { test, type Page } from '@playwright/test';
import { openRoomLevel, until } from '../support/play';
import type { Scene } from './scene';

/** Pictures of the trails in every room. Run with `npm run shots -- tests/shots/v3.1step2a.spec.ts`. */

const OUT = process.env.OMNIA_LOOK ?? 'public/whats-new/v3.1-step-2a';

const SCENE: Scene = {
  rooms: [
    {
      name: 'Gatehouse',
      color: '#b79cff',
      parts: [[0, 0, 16, 9]],
      terrain: {
        blocks: [[[0, 32, 28, 4], [32, 32, 32, 4]], [[0, 0, 64, 3]], [[40, 29, 7, 3]]],
        shapes: [[[14, 32], [17, 30.6, 1], [20, 30, 1], [23, 30.6, 1], [26, 32]]],
        platforms: [[48, 22, 6], [6, 24, 6]],
        items: [['npc', 6, 31.2, 'Guide'], ['collectible', 51, 20.8]],
        figures: [[36, 32]],
      },
    },
    {
      name: 'Sunken Garden',
      color: '#7ddf8e',
      parts: [[16, 2, 16, 9]],
      terrain: {
        blocks: [[[0, 24, 14, 12], [14, 30, 7, 6], [21, 24, 13, 12], [42, 24, 22, 12]]],
        shapes: [[[24, 24], [28, 21.5, 1], [30, 21.3, 1], [34, 24]]],
        surfaces: [['water', 14, 25, 7, 5], ['kill', 34, 34, 8, 2]],
        platforms: [[7, 17, 5], [48, 17, 6]],
        items: [['currency', 51, 16.2], ['save', 56, 23.2]],
      },
    },
    {
      name: 'Old Well',
      color: '#5ad1ff',
      parts: [[4, 9, 12, 9]],
      terrain: { blocks: [[[0, 32, 48, 4]], [[0, 12, 6, 20]], [[18, 26, 8, 6]]], platforms: [[28, 20, 5]], surfaces: [['water', 26, 29, 22, 3]], items: [['collectible', 30.5, 18.8]] },
    },
    { name: 'Vault', color: '#ffc857', parts: [[32, 5, 8, 6]] },
  ],
  doors: [
    { room: 'Gatehouse', side: 'e', offset: 7 },
    { room: 'Gatehouse', side: 's', offset: 7 },
    { room: 'Sunken Garden', side: 'e', offset: 5 },
  ],
};

/** Right through the garden, into the spikes once and over them the second time, and back again down into the well. */
async function goRound(page: Page) {
  await page.setViewportSize({ width: 1120, height: 667 });
  await openRoomLevel(page, SCENE, 'Gatehouse');
  await page.keyboard.press('Enter');
  await until(page, 'c.grounded');
  await page.evaluate(() => {
    const s = (window as any).__omnia.view.play.session;
    const none = { move: 0, run: true, jump: false, down: false, dash: false, grab: false, up: false, upJumps: false, use: false, tilt: 0 };
    let back = false;
    s.takeControls = () => {
      const c = s.character;
      const at = Math.round(s.room.origin.x);
      if (at === 64) {
        if (c.x > 58) back = true;
        const over = back ? (c.x < 43.5 && c.x > 34) || (c.x < 22.5 && c.x > 14) : (c.x > 12.5 && c.x < 21) || (s.deaths > 0 && c.x > 32.5 && c.x < 42);
        s.controls = { ...none, move: back ? -1 : 1, jump: over };
      } else if (at === 0) s.controls = { ...none, move: back ? -1 : 1, jump: back ? c.x < 50 && c.x > 42 : c.x > 37 && c.x < 43 };
      else s.controls = c.y > 30 && c.x > 12 ? none : { ...none, move: 0.6 };
    };
  });
  await page.waitForFunction(() => { const s = (window as any).__omnia.view.play.session; return s.room.origin.y > 30 && s.character.y > 20 && s.character.grounded; }, null, { timeout: 25000 });
}

test('level', async ({ page }) => {
  await goRound(page);
  await page.keyboard.press('Escape');
  await page.evaluate(() => {
    const { editor, view } = (window as any).__omnia;
    editor.switchLevel(editor.activeSheet.rooms[1].id);
    view.toggleNeighbours();
    view.fitLevel();
  });
  await page.mouse.move(400, 640);
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${OUT}/level.png`, clip: { x: 56, y: 100, width: 768, height: 432 } });
});

test('map', async ({ page }) => {
  await goRound(page);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.evaluate(() => {
    const { editor, view } = (window as any).__omnia;
    editor.setSelection([]);
    view.fitToContent();
  });
  await page.mouse.move(400, 640);
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${OUT}/map.png`, clip: { x: 304, y: 156, width: 512, height: 288 } });
});

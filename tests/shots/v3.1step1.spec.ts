import { test, type Page } from '@playwright/test';
import { openRoomLevel, until } from '../support/play';
import type { Scene } from './scene';

/** Pictures of walking between levels. Run with `npm run shots -- tests/shots/v3.1step1.spec.ts`. */

const OUT = process.env.OMNIA_LOOK ?? 'public/whats-new/v3.1-step-1';
const clip = { x: 0, y: 37, width: 1120, height: 630 };

const SCENE: Scene = {
  requirements: [{ name: 'Red Key', color: '#ff5a5a', kind: 'key' }],
  rooms: [
    {
      name: 'Gatehouse',
      color: '#b79cff',
      parts: [[0, 0, 16, 9]],
      terrain: {
        blocks: [[[0, 32, 28, 4], [32, 32, 32, 4]], [[0, 0, 64, 3]], [[36, 24, 8, 8]]],
        shapes: [[[14, 32], [17, 30.6, 1], [20, 30, 1], [23, 30.6, 1], [26, 32]]],
        platforms: [[48, 22, 6]],
        surfaces: [['climbable', 44, 24, 2, 8]],
        items: [['npc', 10, 31.2, 'Guide'], ['collectible', 51, 20.8, 'Old coin']],
        figures: [[40, 24]],
      },
    },
    {
      name: 'Sunken Garden',
      color: '#7ddf8e',
      parts: [[16, 2, 16, 9]],
      terrain: {
        blocks: [[[0, 24, 14, 12], [14, 30, 10, 6], [24, 24, 12, 12], [44, 24, 20, 12]]],
        shapes: [[[24, 24], [28, 21.5, 1], [32, 21, 1], [36, 24]]],
        surfaces: [['water', 14, 25, 10, 5], ['kill', 36, 34, 8, 2]],
        platforms: [[7, 17, 5], [48, 17, 6]],
        items: [['save', 11, 23.2], ['currency', 51, 16.2], ['key', 9.5, 15.9, 'Red Key', 'Red Key']],
        drones: [{ path: [[40, 14], [40, 30]] }],
      },
    },
    {
      name: 'Old Well',
      color: '#5ad1ff',
      parts: [[4, 9, 12, 9]],
      terrain: { blocks: [[[0, 32, 48, 4]], [[0, 12, 6, 20]], [[18, 26, 8, 6]]], platforms: [[10, 4, 5], [28, 20, 5]], surfaces: [['water', 26, 29, 22, 3]], items: [['collectible', 30.5, 18.8]], figures: [[14, 4]] },
    },
    { name: 'Vault', color: '#ffc857', parts: [[32, 5, 8, 6]] },
  ],
  doors: [
    { room: 'Gatehouse', side: 'e', offset: 7 },
    { room: 'Gatehouse', side: 's', offset: 7 },
    { room: 'Sunken Garden', side: 'e', offset: 5, type: 'locked', requirement: 'Red Key' },
  ],
};

async function play(page: Page, room: string) {
  await page.setViewportSize({ width: 1120, height: 667 });
  await openRoomLevel(page, SCENE, room);
  await page.evaluate(async () => {
    const { editor } = (window as any).__omnia;
    const { setPlayerHas } = await import(/* @vite-ignore */ ['', 'src', 'commands', 'characters.ts'].join('/'));
    editor.dispatch(setPlayerHas(editor.doc, editor.doc.requirements[0].id, false));
  });
  await page.keyboard.press('Enter');
  await until(page, 'c.grounded');
}
const take = async (page: Page, name: string) => {
  await until(page, 'true', true);
  await page.waitForTimeout(150);
  await page.screenshot({ path: `${OUT}/${name}.png`, clip });
};

test('door', async ({ page }) => {
  await play(page, 'Gatehouse');
  await page.keyboard.down('Shift');
  await page.keyboard.down('ArrowRight');
  await until(page, 'c.x > 60.5');
  await take(page, 'door');
});

test('garden', async ({ page }) => {
  await play(page, 'Gatehouse');
  await page.keyboard.down('Shift');
  await page.keyboard.down('ArrowRight');
  await until(page, 's.room !== s.rooms.first && !s.crossing && c.x > 3.2');
  await take(page, 'garden');
});

test('opening', async ({ page }) => {
  await play(page, 'Old Well');
  await page.keyboard.down('Space');
  await until(page, 's.room !== s.rooms.first && !s.crossing && c.grounded');
  await page.keyboard.up('Space');
  await take(page, 'opening');
});

test('locked', async ({ page }) => {
  await play(page, 'Sunken Garden');
  await page.evaluate(() => (window as any).__omnia.view.play.session.place({ x: 58, y: 24 }));
  await page.keyboard.down('ArrowRight');
  await until(page, 's.frame().exit');
  await take(page, 'locked');
});

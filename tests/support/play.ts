import { expect, type Page } from '@playwright/test';
import { load, type Scene } from '../shots/scene';
import { openApp } from './app';

/** Helpers for playing a level in the browser. */

/** Opens a scene's room and its level. */
export async function openRoomLevel(page: Page, scene: Scene, name: string, prefs: Record<string, unknown> = {}): Promise<string[]> {
  const errors = await openApp(page, { minimap: false, prefs });
  const ids = await load(page, scene);
  await page.evaluate((id) => (window as any).__omnia.editor.setSelection([id]), ids.rooms[name]!);
  await page.getByTestId('canvas').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('level-bar')).toBeVisible();
  // The level is fitted again once the panels around it have closed.
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  return errors;
}

export interface Seen {
  x: number;
  y: number;
  vx: number;
  vy: number;
  grounded: boolean;
  deaths: number;
  ticks: number;
}

/** The character now, or null when nothing is played. */
export const character = (page: Page): Promise<Seen | null> =>
  page.evaluate(() => {
    const s = (window as any).__omnia.view.play.session;
    if (!s) return null;
    const { x, y, vx, vy, grounded } = s.character;
    return { x, y, vx, vy, grounded, deaths: s.deaths, ticks: s.ticks };
  });

/** Waits until something is so of the character `c`, written as an expression, and freezes play there if asked. */
export async function until(page: Page, expression: string, freeze = false): Promise<void> {
  await page.waitForFunction(
    ([expression, freeze]) => {
      const s = (window as any).__omnia.view.play.session;
      if (!s || !new Function('c', 's', `return ${expression}`)(s.character, s)) return false;
      if (freeze) s.advance = () => undefined;
      return true;
    },
    [expression, freeze] as const,
    { timeout: 10_000 },
  );
}

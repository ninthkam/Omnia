import { expect, test, type Page } from '@playwright/test';
import { check, openStress, report, startFrames, stopFrames } from './stress';

/** Walking back and forth between a small hall and a level of 35 courses, with every kind of piece at work behind the door. */

const LARGE = [5, 7] as const;

const openRooms = (page: Page) =>
  page.evaluate(async ([across, down]) => {
    const { editor, view } = (window as any).__omnia;
    const from = (path: string) => import(/* @vite-ignore */ path);
    const { createSampleLevel } = await from('/src/samples/sampleLevel.ts');
    const { copyElements } = await from('/src/model/logic.ts');
    const { translateElement } = await from('/src/model/terrain.ts');
    const { createDoor } = await from('/src/commands/doors.ts');
    const { syncDoors } = await from('/src/geometry/doors.ts');
    const doc = createSampleLevel();
    const sheet = doc.sheets[0];
    const [room, end] = sheet.rooms;
    const [w, h] = [31 * 32, 16 * 32];
    const own = room.level.elements.filter((e: any) => e.type !== 'wire' || e.to !== sheet.doors[0].id);
    let elements = own;
    for (let i = 1; i < across * down; i++) {
      const [x, y] = [(i % across) * w, Math.floor(i / across) * h];
      elements = [...elements, ...copyElements(own).map((e: any) => (e.type === 'wire' ? e : translateElement(e, x, y)))];
    }
    const large = { ...room, parts: [{ ...room.parts[0], width: across * w, height: down * h }], level: { ...room.level, elements } };
    // The hall is on the left, level with the start of the first course.
    const [x, y, floor] = [-960, 0, 16 * 8];
    const hall = { ...end, parts: [{ ...end.parts[0], x, y, width: 960, height: 512 }], level: { x, y, elements: [{ id: 'floor', type: 'block', rects: [{ x: 0, y: floor, width: 960, height: 384 }] }, { id: 'who', type: 'figure', x: 900, y: floor }] } };
    const door = createDoor({ layerId: sheet.doors[0].layerId, roomId: hall.id, partId: hall.parts[0].id, side: 'e', offset: floor - 32, width: 32 });
    const next = { ...sheet, rooms: [large, hall], doors: [door] };
    editor.replaceDocument({ ...doc, sheets: [{ ...next, doors: syncDoors(null, next, 'stay') ?? next.doors }] });
    editor.openLevel(hall.id);
    view.canvas.focus();
    return elements.length;
  }, LARGE);

test('going through a door into a level of 35 courses is quick, and going back and forth stays smooth', async ({ page }) => {
  test.setTimeout(90_000);
  await openStress(page);
  const pieces = await openRooms(page);
  expect(pieces).toBeGreaterThan(3500);
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => (window as any).__omnia.view.play.session?.character.grounded);
  // Runs to and fro, and notes how long each change of rooms holds things up.
  await page.evaluate(() => {
    const { play } = (window as any).__omnia.view;
    const s = play.session;
    const w = window as any;
    w.__held = [] as number[];
    const { behind } = s.rooms;
    s.rooms.behind = (...args: unknown[]) => {
      const t0 = performance.now();
      const to = behind.apply(s.rooms, args);
      w.__held.push(performance.now() - t0);
      return to;
    };
    const none = { move: 0, run: false, jump: false, down: false, dash: false, grab: false, up: false, upJumps: false, use: false, tilt: 0 };
    let way = 1;
    s.takeControls = () => {
      const c = s.character;
      if (s.room === s.rooms.first ? c.x < 112 : c.x > 6) way = s.room === s.rooms.first ? 1 : -1;
      s.controls = { ...none, move: way, run: true };
    };
  });
  await page.waitForFunction(() => (window as any).__held.length >= 1);
  await page.waitForTimeout(600);
  await startFrames(page);
  await page.waitForTimeout(15_000);
  const r = await stopFrames(page);
  const held: number[] = await page.evaluate(() => (window as any).__held);
  console.log(`${pieces} pieces: the first time through the door takes ${held[0]!.toFixed(0)} ms, later ones up to ${Math.max(...held.slice(1)).toFixed(1)} ms (${held.length} in all)`);
  report('running to and fro between a hall and a level of 35 courses', r);
  expect(held[0]!).toBeLessThan(300);
  expect(held.length).toBeGreaterThan(6);
  expect(Math.max(...held.slice(1))).toBeLessThan(16);
  check(r);
});

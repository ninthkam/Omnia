import { expect, test, type Page } from '@playwright/test';
import { IS_MAC } from '../../src/input/platform';
import { type Scene } from '../shots/scene';
import { character, openRoomLevel, until } from '../support/play';

const editor = <R>(page: Page, fn: (e: any) => R): Promise<R> => page.evaluate(`(${fn})(window.__omnia.editor)`) as Promise<R>;
const view = <R>(page: Page, fn: (v: any) => R): Promise<R> => page.evaluate(`(${fn})(window.__omnia.view)`) as Promise<R>;
const MOD = IS_MAC || process.platform === 'darwin' ? 'Meta' : 'Control';

/** A hall of 48 × 24 tiles with a floor at 20, a ramp, a thin platform, spikes, and one of the things that do nothing yet. */
const SCENE: Scene = {
  rooms: [
    {
      name: 'Hall',
      color: '#5ad1ff',
      parts: [[10, 10, 12, 6]],
      terrain: {
        blocks: [[[0, 20, 48, 4]]],
        shapes: [[[14, 20], [20, 16], [20, 20]]],
        platforms: [[4, 17, 5]],
        surfaces: [['kill', 30, 19, 3, 1], ['water', 36, 18, 4, 2]],
        items: [['enemy', 26, 19.5]],
        moving: [{ mover: [[24, 10], [30, 10]], size: [3, 1] }],
        figures: [[2, 20], [44, 20]],
        routes: [{ points: [[1, 19], [9, 18, 1], [21, 18]] }],
        zones: [['fixed', 40, 0, 8, 24, 'End']],
      },
    },
    { name: 'Full', parts: [[24, 10, 4, 4]], terrain: { blocks: [[[0, 0, 16, 16]]] } },
  ],
  doors: [{ room: 'Hall', side: 'w', offset: 4 }],
};

const everything = (page: Page) =>
  page.evaluate(() => {
    const o = (window as any).__omnia;
    const e = o.editor;
    return JSON.stringify([e.doc, e.undoDepth, e.canRedo, [...e.elementSelection], e.levelRoomId, o.view.camera, o.view.toolId, o.prefs.get()]);
  });

test('Enter plays the level; Esc brings it back exactly as it was, with nothing to undo', async ({ page }) => {
  const errors = await openRoomLevel(page, SCENE, 'Hall');
  await page.keyboard.press('p');
  const before = await everything(page);
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('play-bar')).toContainText('Hall');
  for (const id of ['level-bar', 'status']) await expect(page.getByTestId(id)).toHaveCount(0);
  await until(page, 'c.grounded');
  expect((await character(page))!.x).toBeCloseTo(2, 1);

  // Walk, run, jump, drop, die, and press every key that edits a level.
  await page.keyboard.down('d');
  await until(page, 'c.x > 5');
  await page.keyboard.down('Shift');
  await until(page, 'c.vx > 9');
  await page.keyboard.down('Space');
  await until(page, '!c.grounded');
  await page.keyboard.up('Space');
  // Just before the spikes, so that no jump can clear them.
  await view(page, (v) => v.play.session.place({ x: 28, y: 20 }));
  await until(page, 's.deaths > 0');
  await page.keyboard.up('d');
  await page.keyboard.up('Shift');
  for (const key of ['b', 'e', 'Delete', 'h', 'n', 'g', 'Shift+G', '2', `${MOD}+a`, `${MOD}+d`, `${MOD}+z`, `${MOD}+c`, `${MOD}+x`, `${MOD}+v`, 'Enter']) await page.keyboard.press(key);
  const box = (await page.getByTestId('canvas').boundingBox())!;
  await page.mouse.move(box.x + 300, box.y + 300);
  await page.mouse.down();
  await page.mouse.move(box.x + 500, box.y + 400, { steps: 4 });
  await page.mouse.up();
  await page.mouse.wheel(0, 200);
  expect(await character(page)).not.toBeNull();

  await page.keyboard.press('Escape');
  await expect(page.getByTestId('level-bar')).toBeVisible();
  await expect(page.getByTestId('play-bar')).toHaveCount(0);
  expect(await everything(page)).toBe(before);
  // Esc still steps out of the level, as before.
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  expect(await editor(page, (e) => e.levelRoomId)).toBeNull();
  expect(errors).toEqual([]);
});

test('the Play and Stop buttons do the same, and the keyboard goes to the character at once', async ({ page }) => {
  const errors = await openRoomLevel(page, SCENE, 'Hall');
  await page.getByTestId('level-play').click();
  await until(page, 'c.grounded');
  await page.keyboard.press('Space', { delay: 60 });
  await until(page, 'c.y < 19');
  expect(await character(page)).not.toBeNull();
  await page.getByTestId('play-stop').click();
  await expect(page.getByTestId('level-bar')).toBeVisible();
  await page.keyboard.press('b');
  expect(await view(page, (v) => v.toolId)).toBe('block');
  expect(errors).toEqual([]);
});

test('a click puts the character there and respawning goes back to it; the selected figure is where play starts', async ({ page }) => {
  await openRoomLevel(page, SCENE, 'Hall');
  await editor(page, (e) => {
    const room = e.doc.sheets[0].rooms.find((r: any) => r.id === e.levelRoomId);
    e.setElementSelection([room.level.elements.filter((x: any) => x.type === 'figure')[1].id]);
  });
  await page.keyboard.press('Enter');
  await until(page, 'c.grounded');
  expect((await character(page))!.x).toBeCloseTo(44, 1);
  // In the Fixed zone the camera holds still on its middle.
  const middle = await view(page, (v) => { const f = v.play.session.frame().view; return [f.x + f.width / 2, f.y + f.height / 2]; });
  expect(middle[0]).toBeCloseTo(44, 1);
  expect(middle[1]).toBeCloseTo(12, 1);

  // A quarter of the way in from the left of the view, up in the air.
  const box = (await page.getByTestId('canvas').boundingBox())!;
  const want = await view(page, (v) => { const f = v.play.session.frame().view; return { x: f.x + f.width * 0.25, k: f.width }; });
  const scale = Math.min(box.width / 32, box.height / 18);
  await page.mouse.click(box.x + box.width / 2 - 8 * scale, box.y + box.height / 2);
  const spawn = await view(page, (v) => v.play.session.spawn);
  expect(spawn.x).toBeCloseTo(want.x, 1);
  expect(Math.abs(spawn.y - 13)).toBeLessThan(0.1);
  // It is over the water, where it swims.
  await until(page, "c.pose === 'swim'");
  await page.keyboard.down('ArrowLeft');
  await until(page, 's.deaths === 1 || c.x < 33.9');
  await page.keyboard.up('ArrowLeft');
  await page.keyboard.press('r');
  const back = (await character(page))!;
  expect(back.x).toBeCloseTo(spawn.x, 1);
  expect(back.y).toBeLessThan(18);
});

test('Down drops through a thin platform, and the arrows never scroll or nudge', async ({ page }) => {
  await openRoomLevel(page, SCENE, 'Hall');
  await page.keyboard.press('Enter');
  await view(page, (v) => v.play.session.place({ x: 6, y: 16.9 }));
  await until(page, 'c.grounded');
  expect((await character(page))!.y).toBe(17);
  await page.keyboard.down('ArrowDown');
  await until(page, 'c.grounded && c.y > 19');
  await page.keyboard.up('ArrowDown');
});

test('losing the keyboard pauses, and a key or a click carries on', async ({ page }) => {
  await openRoomLevel(page, SCENE, 'Hall');
  await page.keyboard.press('Enter');
  await page.keyboard.down('ArrowRight');
  await until(page, 'c.x > 4');
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await expect(page.getByTestId('play-paused')).toBeVisible();
  const at = await character(page);
  await page.waitForTimeout(250);
  expect(await character(page)).toEqual(at);
  await page.getByTestId('canvas').click();
  await expect(page.getByTestId('play-paused')).toHaveCount(0);
  await until(page, 'c.vx === 0 && c.grounded');
  // It carried on where it was, not where the click was.
  expect((await character(page))!.x).toBeLessThan(at!.x + 1);
  await page.keyboard.up('ArrowRight');
});

test('a gamepad moves, runs, jumps, respawns and stops', async ({ page }) => {
  await page.addInitScript(() => {
    const pad = { connected: true, mapping: 'standard', id: 'Test pad', index: 0, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })) };
    (window as any).__pad = pad;
    navigator.getGamepads = () => [null, pad] as any;
  });
  const set = (axes: number[], pressed: number[]) =>
    page.evaluate(([axes, pressed]) => {
      const p = (window as any).__pad;
      p.axes = axes;
      p.buttons = p.buttons.map((_: unknown, i: number) => ({ pressed: pressed!.includes(i), touched: false, value: pressed!.includes(i) ? 1 : 0 }));
    }, [axes, pressed]);
  const errors = await openRoomLevel(page, SCENE, 'Hall');
  // Held when play starts: it does not count until it is let go.
  await set([0, 0], [0]);
  await page.keyboard.press('Enter');
  await until(page, 'c.grounded && s.ticks > 20');
  await set([0, 0], []);
  await expect(page.getByTestId('play-hints')).toContainText('Shift');
  await set([0.5, 0], []);
  await until(page, 'c.vx > 2');
  await expect(page.getByTestId('play-hints')).toContainText('RT');
  expect((await character(page))!.vx).toBeLessThan(4);
  await set([1, 0], [7]);
  await until(page, 'c.vx > 9');
  await set([0, 0], [0]);
  await until(page, 'c.vy < 0');
  await set([0, 0], []);
  await until(page, 'c.grounded');
  await set([0, 0], [8]);
  await until(page, 'Math.abs(c.x - 2) < 0.1');
  await set([0, 0], [9]);
  await expect(page.getByTestId('level-bar')).toBeVisible();
  expect(errors).toEqual([]);
});

test('a level with no space for the character says so', async ({ page }) => {
  await openRoomLevel(page, SCENE, 'Full');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('notice')).toContainText('no space for the character');
  expect(await character(page)).toBeNull();
});

test('one camera view is shown, whatever the shape of the window, and what is past it is covered', async ({ page }) => {
  await openRoomLevel(page, SCENE, 'Hall');
  await page.keyboard.press('Enter');
  for (const size of [{ width: 1400, height: 500 }, { width: 700, height: 900 }]) {
    await page.setViewportSize(size);
    await page.waitForTimeout(100);
    const seen = await view(page, (v) => {
      const k = window.devicePixelRatio;
      const { width, height } = v.canvas;
      const ctx = v.canvas.getContext('2d');
      const px = (x: number, y: number) => [...ctx.getImageData(Math.round(x), Math.round(y), 1, 1).data].slice(0, 3).join();
      const scale = Math.min(width / 32, height / 18);
      return { corner: px(2, 2), middle: px(width / 2 + 7, height / 2 + 7), zoom: v.play.camera.zoom * 8 * k, scale };
    });
    expect(seen.corner).toBe('0,0,0');
    expect(seen.middle).not.toBe('0,0,0');
    expect(seen.zoom).toBeCloseTo(seen.scale, 0);
  }
});

test('two keys for the same thing: letting one go does not let go of the other, and Cmd lets go of everything', async ({ page }) => {
  await openRoomLevel(page, SCENE, 'Hall');
  await page.keyboard.press('Enter');
  await page.keyboard.down('ArrowRight');
  await page.keyboard.down('d');
  await until(page, 'c.vx > 4');
  await page.keyboard.up('d');
  await until(page, 'c.x > 6');
  expect((await character(page))!.vx).toBeGreaterThan(4);
  await page.keyboard.down('Meta');
  await until(page, 'c.vx === 0');
  await page.keyboard.up('Meta');
});

test('the level fills the window while playing, whichever panels are open', async ({ page }) => {
  await openRoomLevel(page, SCENE, 'Hall');
  const { width } = page.viewportSize()!;
  for (const leftPanel of [true, false]) for (const rightPanel of [true, false]) for (const characterInPlay of [true, false]) {
    await page.evaluate((p) => (window as any).__omnia.prefs.set(p), { leftPanel, rightPanel, characterInPlay });
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('play-bar')).toBeVisible();
    const box = (await page.getByTestId('canvas').boundingBox())!;
    expect(box, JSON.stringify({ leftPanel, rightPanel, characterInPlay })).toMatchObject({ x: 0, width: characterInPlay ? width - 292 : width });
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('level-bar')).toBeVisible();
  }
});

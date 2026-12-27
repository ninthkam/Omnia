import { expect, test, type Page } from '@playwright/test';
import { hook, openApp } from '../support/app';
import { load } from '../shots/scene';
import { THEME_SCENE } from '../shots/themeScene';

/** Stand-in for Chrome's open picker: `window.__nextOpen` is the text of the file chosen (none: cancelled). */
async function fakeOpen(page: Page) {
  await page.addInitScript(() => {
    const w = window as any;
    w.showOpenFilePicker = async () => {
      if (w.__nextOpen === undefined) throw new DOMException('The user aborted a request.', 'AbortError');
      const text = w.__nextOpen;
      return [{ kind: 'file', name: 'Chosen.omnia.json', getFile: async () => new File([text], 'Chosen.omnia.json'), createWritable: async () => ({ write: async () => {}, close: async () => {} }) }];
    };
    w.showSaveFilePicker = async () => {
      throw new DOMException('The user aborted a request.', 'AbortError');
    };
  });
}

const mainMenu = async (page: Page) => {
  await page.getByTestId('file-menu').click();
  await page.getByTestId('file-main-menu').click();
  await expect(page.getByTestId('start-menu')).toBeVisible();
  // Keys go to the menu once its first item has the keyboard (the world menu has closed by then).
  await expect(page.getByTestId('start-menu').getByRole('menuitem').first()).toBeFocused();
};
const roomCount = (page: Page) => hook(page, (o) => o.editor.doc.sheets.reduce((n: number, s: any) => n + s.rooms.length, 0)) as Promise<number>;

test('the splash flows into the menu; a key skips to the menu without reaching the map', async ({ page }) => {
  const errors = await openApp(page, { splash: true });
  await expect(page.getByTestId('start')).toBeVisible();
  await expect(page.getByTestId('start-menu')).toHaveCount(0);
  await page.keyboard.press('r');
  await expect(page.getByTestId('start-menu')).toBeVisible();
  expect(await hook(page, (o: any) => o.view.toolId)).toBe('select');
  // An empty world: nothing to continue, so New world comes first.
  await expect(page.getByTestId('start-continue')).toHaveCount(0);
  await expect(page.getByTestId('start-menu').getByRole('menuitem')).toHaveText(['New world', /Load world…/, 'Sample world', 'Sample level', 'Recover…', 'Tour of Omnia', 'Keyboard shortcuts', 'Settings']);
  await expect(page.getByTestId('start-new')).toBeFocused();
  // The arrow keys move through the items; the card describes the one picked.
  await page.keyboard.press('ArrowDown');
  await expect(page.getByTestId('start-load')).toBeFocused();
  await expect(page.getByTestId('start-card')).toContainText('.omnia.json');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  await expect(page.getByTestId('start-settings')).toBeFocused();
  expect(errors).toEqual([]);
});

test('the splash becomes the menu by itself', async ({ page }) => {
  await openApp(page, { splash: true });
  await expect(page.getByTestId('start-menu')).toBeVisible({ timeout: 4000 });
});

test('Continue shows the world and Enter goes back to it; Main menu in the world menu returns here', async ({ page }) => {
  const errors = await openApp(page);
  await load(page, THEME_SCENE);
  await mainMenu(page);
  await expect(page.getByTestId('start-continue')).toBeFocused();
  await expect(page.getByTestId('start-continue')).toContainText('Untitled world');
  const card = page.getByTestId('start-card');
  await expect(card).toContainText('1 sheet · 8 rooms');
  expect(await card.locator('img').evaluate((img: HTMLImageElement) => img.src.startsWith('data:image/png') && img.naturalWidth > 0)).toBe(true);
  // Map shortcuts do not fire while the menu is up.
  await page.keyboard.press('r');
  expect(await hook(page, (o: any) => o.view.toolId)).toBe('select');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('start')).toHaveCount(0);
  expect(await roomCount(page)).toBe(8);
  // Esc continues too.
  await mainMenu(page);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('start')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('New world, then Recover brings the old one back', async ({ page }) => {
  const errors = await openApp(page);
  await load(page, THEME_SCENE);
  await mainMenu(page);
  await page.getByTestId('start-new').click();
  await expect(page.getByTestId('start')).toHaveCount(0);
  expect(await roomCount(page)).toBe(0);
  await expect(page.getByTestId('notice')).toContainText('New world');

  // An empty world opened from the map can still be continued.
  await mainMenu(page);
  await expect(page.getByTestId('start-continue')).toBeVisible();
  await page.getByTestId('start-recover').click();
  await expect(page.getByTestId('recover')).toContainText('Before starting a new world');
  await page.getByTestId('recover-restore').first().click();
  await expect(page.getByTestId('start')).toHaveCount(0);
  expect(await roomCount(page)).toBe(8);
  expect(errors).toEqual([]);
});

test('Load world: cancelling stays on the menu, a bad file says why, a good file opens', async ({ page }) => {
  await fakeOpen(page);
  const errors = await openApp(page);
  await mainMenu(page);
  await page.getByTestId('start-load').click();
  await expect(page.getByTestId('start-menu')).toBeVisible();
  await expect(page.getByTestId('start-message')).toHaveCount(0);

  await page.evaluate(() => ((window as any).__nextOpen = 'not a world'));
  await page.getByTestId('start-load').click();
  await expect(page.getByTestId('start-message')).toContainText('Could not open Chosen.omnia.json');
  await expect(page.getByTestId('start-menu')).toBeVisible();

  const world = await page.evaluate(async () => {
    const paths = ['/src/samples/sampleWorld.ts', '/src/storage/serialize.ts'];
    const { createSampleWorld } = await import(/* @vite-ignore */ paths[0]!);
    const { serializeProject } = await import(/* @vite-ignore */ paths[1]!);
    return serializeProject({ ...createSampleWorld(), name: 'Chosen world' });
  });
  await page.evaluate((w) => ((window as any).__nextOpen = w), world);
  await page.getByTestId('start-load').click();
  await expect(page.getByTestId('start')).toHaveCount(0);
  expect(await hook(page, (o) => o.editor.doc.name)).toBe('Chosen world');
  expect(errors.filter((e) => !e.includes('Unexpected token'))).toEqual([]);
});

test('Sample world opens Lantern Hollow; the world before it is kept in Recover', async ({ page }) => {
  const errors = await openApp(page);
  await load(page, THEME_SCENE);
  await mainMenu(page);
  await page.getByTestId('start-sample').click();
  await expect(page.getByTestId('start')).toHaveCount(0);
  expect(await hook(page, (o) => o.editor.doc.name)).toBe('Lantern Hollow (sample)');
  expect(await hook(page, (o) => o.editor.doc.sheets.map((s: any) => s.name))).toEqual(['Surface', 'Undercroft']);
  expect(await roomCount(page)).toBe(27);
  await expect(page.getByTestId('sheet-tab')).toHaveCount(2);
  expect(await hook(page, (o: any) => o.view.lastRender.roomsDrawn)).toBeGreaterThan(10);
  const snaps = await page.evaluate(async () => (await (window as any).__omnia.autosaver.listSnapshots()).map((s: any) => s.reason));
  expect(snaps).toContain('Before opening the sample world');
  expect(errors).toEqual([]);
});

test('Lantern Hollow can be walked through from Lantern Gate, and the map then shows the way through all 19 rooms', async ({ page }) => {
  const errors = await openApp(page);
  await mainMenu(page);
  await page.getByTestId('start-sample').click();
  await expect(page.getByTestId('start')).toHaveCount(0);
  // Click the room, open its level, and play, as the card in the menu says.
  const gate = await page.evaluate(() => {
    const { editor, view } = (window as any).__omnia;
    const { x, y, width, height } = editor.activeSheet.rooms.find((r: any) => r.name === 'Lantern Gate').parts[0];
    const { camera } = view;
    const box = view.canvas.getBoundingClientRect();
    return { x: box.left + (x + width * 0.3 - camera.x) * camera.zoom, y: box.top + (y + height * 0.3 - camera.y) * camera.zoom };
  });
  await page.mouse.click(gate.x, gate.y);
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('level-bar')).toContainText('Lantern Gate');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => (window as any).__omnia.view.play.session?.character.grounded);
  // The automatic player goes the whole way, quicker than in real time.
  const failed = await page.evaluate(async () => {
    const { editor, view } = (window as any).__omnia;
    const from = (path: string) => import(/* @vite-ignore */ path);
    const { CourseRunner, steer } = await from('/tests/support/sampleRun.ts');
    const { worldRun } = await from('/tests/support/worldRun.ts');
    const s = view.play.session;
    const runner = steer(s, new CourseRunner(worldRun(editor.doc)));
    for (let now = performance.now(), n = 0; n < 60_000 && !runner.done && !runner.failed; n++) s.advance((now += 8.4));
    s.pause();
    return runner.done ? null : runner.failed;
  });
  expect(failed).toBeNull();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('status')).toContainText('in 19 rooms');
  await expect(page.getByTestId('level-bar')).toContainText('Bellows Stair');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('level-trails')).toBeVisible();
  expect(await hook(page, (o: any) => o.editor.canUndo)).toBe(false);
  expect(errors).toEqual([]);
});

test('Sample level opens the course, one press plays it, and the world before it is kept in Recover', async ({ page }) => {
  const errors = await openApp(page);
  await load(page, THEME_SCENE);
  await mainMenu(page);
  await page.getByTestId('start-sampleLevel').click();
  await expect(page.getByTestId('start')).toHaveCount(0);
  expect(await hook(page, (o) => o.editor.doc.name)).toBe('Proving Grounds (sample)');
  await expect(page.getByTestId('level-bar')).toContainText('The Course');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => ((window as any).__omnia.view.play.session?.ticks ?? 0) > 30);
  await page.keyboard.press('Escape');
  expect(await hook(page, (o: any) => o.editor.canUndo)).toBe(false);
  // The arcs are checked, as the notes beside them say.
  await page.waitForFunction(() => !(window as any).__omnia.view.jumps.busy);
  // Esc goes back to the map, with both rooms.
  await page.keyboard.press('Escape');
  expect(await roomCount(page)).toBe(2);
  const snaps = await page.evaluate(async () => (await (window as any).__omnia.autosaver.listSnapshots()).map((s: any) => s.reason));
  expect(snaps).toContain('Before opening the sample level');
  expect(errors).toEqual([]);
});

test('Settings: preferences for this computer, including turning the splash off', async ({ page }) => {
  const errors = await openApp(page);
  await mainMenu(page);
  await page.getByTestId('start-settings').click();
  const settings = page.getByTestId('settings');
  await expect(settings).toBeVisible();
  await settings.getByTestId('wheel-mode').getByText('Zoom').click();
  await settings.getByTestId('settings-minimap').uncheck();
  await settings.getByTestId('settings-tethers').uncheck();
  await settings.getByTestId('settings-splash').uncheck();
  await settings.getByTestId('settings-tour-reset').click();
  await expect(settings).toContainText('The tour will open the next time you go to the map.');
  const prefs = await hook(page, (o) => o.prefs.get()) as any;
  expect(prefs).toMatchObject({ wheelMode: 'zoom', minimap: false, showTethers: false, splash: false, tourSeen: false });
  await page.getByTestId('settings-close').click();
  await expect(settings).toBeHidden();
  // Back on the menu; going to the map opens the tour, since it was reset.
  await expect(page.getByTestId('start-menu')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('tour')).toBeVisible();
  // The inspector no longer has its own input section.
  await page.getByTestId('tour-close').click();
  await expect(page.getByTestId('wheel-mode')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('with the splash turned off, the menu shows straight away', async ({ page }) => {
  await openApp(page, { splash: true, prefs: { splash: false } });
  await expect(page.getByTestId('start-menu')).toBeVisible({ timeout: 800 });
  await expect(page.getByTestId('start')).toHaveClass(/no-intro/);
});

test('the tour and shortcuts open over the menu, and closing them goes back to it', async ({ page }) => {
  await openApp(page);
  await mainMenu(page);
  await page.getByTestId('start-tour').click();
  await expect(page.getByTestId('tour')).toBeVisible();
  await page.getByTestId('tour-close').click();
  await expect(page.getByTestId('tour')).toBeHidden();
  await expect(page.getByTestId('start-menu')).toBeVisible();
  await page.getByTestId('start-shortcuts').click();
  await expect(page.getByTestId('shortcut-table')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('start-menu')).toBeVisible();
});

test('on a first visit the tour opens when the map is first shown, not over the menu', async ({ page }) => {
  await openApp(page, { splash: true, tour: true });
  await page.keyboard.press('Enter'); // skip the splash
  await expect(page.getByTestId('start-menu')).toBeVisible();
  await expect(page.getByTestId('tour')).toHaveCount(0);
  await page.getByTestId('start-new').click();
  await expect(page.getByTestId('tour')).toBeVisible();
  await expect(page.getByTestId('tour-slide-title')).toHaveText('Welcome to Omnia');
});

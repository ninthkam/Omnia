import { expect, test, type Page } from '@playwright/test';
import { drag, hook, mapToPage, openApp } from '../support/app';
import { load, type Scene } from '../shots/scene';

const C = 32;
const T = 8;
type Terrain = NonNullable<Scene['rooms'][number]['terrain']>;
const settle = (page: Page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

const SCENE: Terrain = {
  blocks: [[[0, 14, 32, 2]]],
  moving: [{ trapDoor: [14, 10, 3] }, { mover: [[22, 8], [22, 4]] }],
  items: [['enemy', 10, 6]],
};

/** A hall of 32 × 16 tiles at (10, 10) with a door in its right wall, opened as a level. */
async function openHall(page: Page, terrain: Terrain = SCENE) {
  const errors = await openApp(page, { minimap: false });
  const ids = await load(page, {
    rooms: [
      { name: 'Hall', parts: [[10, 10, 8, 4]], color: '#5ad1ff', terrain },
      { name: 'Vault', parts: [[18, 10, 4, 4]] },
    ],
    doors: [{ room: 'Hall', side: 'e', offset: 1 }],
  });
  await page.evaluate((id) => (window as any).__omnia.editor.setSelection([id]), ids.rooms.Hall!);
  await page.getByTestId('canvas').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('level-bar')).toBeVisible();
  await settle(page);
  return errors;
}

const at = (page: Page, col: number, row: number) => mapToPage(page, 10 * C + col * T, 10 * C + row * T);
const elements = (page: Page): Promise<any[]> => page.evaluate(() => (window as any).__omnia.editor.doc.sheets[0].rooms[0].level?.elements ?? []);
const wires = async (page: Page) => (await elements(page)).filter((e) => e.type === 'wire');
const triggers = async (page: Page) => (await elements(page)).filter((e) => e.type === 'trigger');
const selection = (page: Page): Promise<string[]> => page.evaluate(() => [...(window as any).__omnia.editor.elementSelection]);
const depth = (page: Page) => hook(page, (o) => o.editor.undoDepth);
const tool = (page: Page) => page.evaluate(() => (window as any).__omnia.view.toolId);
async function click(page: Page, col: number, row: number) {
  const p = await at(page, col, row);
  await page.mouse.click(p.x, p.y);
}
async function dragTiles(page: Page, a: [number, number], b: [number, number]) {
  await drag(page, await at(page, ...a), await at(page, ...b));
}

test('W places levers, plates and areas, and 1 to 3 pick which', async ({ page }) => {
  const errors = await openHall(page);
  await page.keyboard.press('w');
  expect(await tool(page)).toBe('logic');
  await expect(page.getByTestId('logic-toolbar')).toBeVisible();
  const was = await depth(page);
  await click(page, 4.4, 13.5);
  await page.keyboard.press('2');
  await expect(page.getByTestId('trigger-plate')).toHaveAttribute('aria-pressed', 'true');
  await click(page, 6.4, 13.5);
  await page.keyboard.press('3');
  await dragTiles(page, [26.5, 9.5], [29.5, 12.5]);
  const made = (await triggers(page)).map((e) => [e.kind, e.x / T, e.y / T, e.width / T, e.height / T]);
  expect(made).toEqual([
    ['lever', 4, 13, 1, 1],
    ['plate', 6, 13.75, 2, 0.25],
    ['area', 26, 9, 4, 4],
  ]);
  expect(await depth(page)).toBe(was + 3);
  expect(await selection(page)).toEqual([(await triggers(page))[2].id]);
  await expect(page.getByTestId('trigger-kind')).toBeVisible();
  // A click that does not drag out an area adds nothing.
  await click(page, 2.5, 3.5);
  expect(await triggers(page)).toHaveLength(3);
  expect(errors).toEqual([]);
});

test('dragging joins a trigger to what moves, an item and a door, each in one undo step', async ({ page }) => {
  await openHall(page, { ...SCENE, triggers: [['lever', 4, 13]] });
  await page.keyboard.press('w');
  const was = await depth(page);
  await dragTiles(page, [4.5, 13.5], [15.5, 10]);
  await expect(page.getByTestId('wire-ends')).toContainText('Lever');
  await expect(page.getByTestId('wire-ends')).toContainText('opens');
  await dragTiles(page, [4.5, 13.5], [22, 8]);
  await expect(page.getByTestId('wire-ends')).toContainText('starts moving');
  await dragTiles(page, [4.5, 13.5], [10, 6]);
  await expect(page.getByTestId('wire-ends')).toContainText('appears');
  await dragTiles(page, [4.5, 13.5], [32, 6]);
  await expect(page.getByTestId('wire-ends')).toContainText('Door to Vault');
  expect(await wires(page)).toHaveLength(4);
  expect(await depth(page)).toBe(was + 4);
  // The same again is not added twice, and ground cannot be wired.
  await dragTiles(page, [4.5, 13.5], [22, 8]);
  await dragTiles(page, [4.5, 13.5], [18, 15]);
  await dragTiles(page, [4.5, 13.5], [18, 2]);
  expect(await wires(page)).toHaveLength(4);
  expect(await depth(page)).toBe(was + 4);
  await page.keyboard.press('ControlOrMeta+z');
  expect(await wires(page)).toHaveLength(3);
});

test('an item sets things off too, and Escape stops a wire being drawn', async ({ page }) => {
  await openHall(page);
  await page.keyboard.press('w');
  await dragTiles(page, [10, 6], [15.5, 10]);
  const [w] = await wires(page);
  const all = await elements(page);
  expect([all.find((e) => e.id === w.from).type, all.find((e) => e.id === w.to).type]).toEqual(['item', 'trapDoor']);
  const from = await at(page, 10, 6);
  const to = await at(page, 22, 8);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 5 });
  await page.keyboard.press('Escape');
  await page.mouse.up();
  expect(await wires(page)).toHaveLength(1);
});

test('the inspector lists both ways, takes a text, and deletes a wire', async ({ page }) => {
  await openHall(page, { ...SCENE, triggers: [['lever', 4, 13]], wires: [['trigger:0', 'trapDoor:0'], ['trigger:0', 'door:0']] });
  await click(page, 4.5, 13.5);
  await expect(page.getByTestId('sets-off').locator('li')).toHaveCount(2);
  await page.getByTestId('sets-off-text-1').fill('after 3 seconds');
  await page.getByTestId('sets-off-text-1').press('Enter');
  expect((await wires(page))[0].text).toBe('after 3 seconds');
  await page.getByTestId('sets-off-1').click();
  await expect(page.getByTestId('set-off-by').locator('li')).toHaveCount(1);
  await expect(page.getByTestId('set-off-by')).toContainText('Lever');
  await page.getByTestId('set-off-by-delete-1').click();
  expect(await wires(page)).toHaveLength(1);
  await page.evaluate(() => (window as any).__omnia.editor.setElementSelection([]));
  await expect(page.getByTestId('opening-wired')).toHaveCount(1);
});

test('wires follow what is dragged, and go when an end is deleted', async ({ page }) => {
  await openHall(page, { ...SCENE, triggers: [['lever', 4, 13]], wires: [['trigger:0', 'trapDoor:0'], ['item:0', 'mover:0']] });
  const lineEnd = () => page.evaluate(() => {
    const { editor } = (window as any).__omnia;
    return editor.levelIndex.wirePath(editor.levelIndex.allWires[0].id).line.at(-1).x;
  });
  const before = await lineEnd();
  await dragTiles(page, [15.5, 10], [19.5, 10]);
  expect(await lineEnd()).toBeGreaterThan(before + 2 * T);
  await click(page, 4.5, 13.5);
  const was = await depth(page);
  await page.keyboard.press('Delete');
  expect(await wires(page)).toHaveLength(1);
  expect(await depth(page)).toBe(was + 1);
  await page.keyboard.press('ControlOrMeta+z');
  expect(await wires(page)).toHaveLength(2);
});

test('copies keep the wires between them', async ({ page }) => {
  await openHall(page, { ...SCENE, triggers: [['lever', 4, 13]], wires: [['trigger:0', 'trapDoor:0'], ['trigger:0', 'mover:0']] });
  await click(page, 4.5, 13.5);
  await page.keyboard.down('Shift');
  await click(page, 15.5, 10);
  await page.keyboard.up('Shift');
  await page.keyboard.press('ControlOrMeta+d');
  const all = await elements(page);
  const made = (await wires(page)).at(-1);
  expect(await wires(page)).toHaveLength(3);
  expect(all.filter((e) => [made.from, made.to].includes(e.id)).map((e) => e.type).sort()).toEqual(['trapDoor', 'trigger']);
  expect(await triggers(page)).toHaveLength(2);
});

test('an area is picked by its edge or a click on nothing in it, and what is in it stays easy to pick', async ({ page }) => {
  await openHall(page, { ...SCENE, triggers: [['area', 6, 3, 8, 6]] });
  const area = (await triggers(page))[0].id;
  const item = (await elements(page)).find((e) => e.type === 'item').id;
  await click(page, 10, 6);
  expect(await selection(page)).toEqual([item]);
  await click(page, 7.5, 7.5);
  expect(await selection(page)).toEqual([area]);
  // Once selected, its inside drags it.
  await dragTiles(page, [7.5, 7.5], [9.5, 7.5]);
  expect((await triggers(page))[0].x).toBe(8 * T);
  await click(page, 2.5, 2.5);
  expect(await selection(page)).toEqual([]);
  await click(page, 12, 3);
  expect(await selection(page)).toEqual([area]);
});

test('H hides wires and areas but not levers, and the Logic tool shows them again', async ({ page }) => {
  await openHall(page, { ...SCENE, triggers: [['lever', 4, 13], ['area', 20, 9, 4, 4]], wires: [['trigger:0', 'trapDoor:0']] });
  await page.keyboard.press('h');
  await click(page, 20, 11);
  expect(await selection(page)).toEqual([]);
  await click(page, 4.5, 13.5);
  expect(await selection(page)).toHaveLength(1);
  await page.keyboard.press('w');
  await page.keyboard.press('v');
  await click(page, 20, 11);
  expect(await selection(page)).toEqual([(await triggers(page))[1].id]);
});

test('a level with logic saves, reopens and shows on the map without errors', async ({ page }) => {
  const errors = await openHall(page, { ...SCENE, triggers: [['lever', 4, 13], ['plate', 8, 13.75], ['area', 20, 9, 4, 4]], wires: [['trigger:0', 'trapDoor:0', 'after 3 seconds'], ['trigger:2', 'item:0']] });
  const same = await page.evaluate(async () => {
    const path = '/src/storage/serialize.ts';
    const { parseProject, serializeProject } = await import(/* @vite-ignore */ path);
    const { editor } = (window as any).__omnia;
    return [JSON.parse(JSON.stringify(parseProject(serializeProject(editor.doc)))), JSON.parse(JSON.stringify(editor.doc))];
  });
  expect(same[0]).toEqual(same[1]);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('level-bar')).toBeHidden();
  await settle(page);
  expect(errors).toEqual([]);
});

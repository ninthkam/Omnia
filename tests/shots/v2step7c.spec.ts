import { test, type Page } from '@playwright/test';
import { openApp } from '../support/app';
import { canvasBox, load, place, select, type Scene } from './scene';

/** Pictures for the "neighbours and export" slides. Run with `npm run shots -- tests/shots/v2step7c.spec.ts`. */

const OUT = 'public/whats-new/v2-step-7c';
const LOOK = process.env.OMNIA_LOOK;
const WIDTH = 860;
const HEIGHT = (WIDTH * 9) / 16;

/** Three rooms whose floors carry on through their doors, and one that no door leads to. */
const SCENE: Scene = {
  requirements: [{ name: 'Moss Key', color: '#ffd166', kind: 'key' }],
  rooms: [
    {
      name: 'Moss Gallery',
      color: '#7cf29c',
      parts: [[24, 16, 12, 7]],
      terrain: {
        blocks: [[[0, 22, 16, 6]], [[28, 22, 20, 6]], [[16, 26, 12, 2]], [[38, 12, 10, 2]]],
        shapes: [[[0, 0], [17, 0], [15, 3, 1], [9, 5, 1], [3, 4, 1], [0, 6]]],
        surfaces: [['water', 16, 24, 12, 2]],
        platforms: [[19, 19, 3], [24, 16, 3], [31, 14, 4]],
        items: [['save', 7, 21.5], ['collectible', 43, 11.4]],
        moving: [{ roller: [[33, 21], [42, 21]], size: 2 }],
        figures: [[4, 22]],
        routes: [{ points: [[1, 21], [14, 21], [20, 17.5, 1], [26, 14.5, 1], [33, 12.5, 1], [44, 11]], beats: [[2.4, 'Cross the pool']] }],
        callouts: [[27, 23, 30, 7.5, 'Calm water: a fall here is forgiven']],
        zones: [['follow', 0, 0, 48, 28, 'Gallery']],
      },
    },
    {
      name: 'Stair',
      color: '#5ad1ff',
      parts: [[36, 13, 6, 13]],
      terrain: {
        blocks: [[[0, 24, 6, 28]], [[6, 44, 18, 8]], [[18, 20, 6, 24]]],
        surfaces: [['kill', 6, 42, 12, 2]],
        platforms: [[10, 20, 5], [13, 29, 5], [7, 35, 4]],
        items: [['key', 21, 19.2, undefined, 'Moss Key']],
        moving: [{ mover: [[9, 12], [15, 6]], size: [4, 1] }],
      },
    },
    {
      name: 'Cellar',
      color: '#b48cff',
      parts: [[17, 18, 7, 8]],
      terrain: {
        blocks: [[[14, 14, 14, 18]], [[0, 26, 14, 6]]],
        slopes: [[8, 14, 6, 12, 'se']],
        items: [['currency', 4, 25.4]],
        platforms: [[2, 8, 6]],
      },
    },
    { name: 'Loft', color: '#ff9f6b', parts: [[24, 11, 9, 5]], terrain: { blocks: [[[0, 16, 36, 4]]] } },
  ],
  doors: [
    { room: 'Moss Gallery', side: 'e', offset: 1, width: 2 },
    { room: 'Moss Gallery', side: 'w', offset: 3, width: 2, type: 'locked', requirement: 'Moss Key' },
  ],
};

const settle = (page: Page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

async function open(page: Page) {
  await openApp(page, { minimap: false });
  await page.setViewportSize({ width: 1240, height: 720 });
  const ids = await load(page, SCENE);
  await select(page, [ids.rooms['Moss Gallery']!]);
  await page.getByTestId('canvas').focus();
  await page.keyboard.press('Enter');
  await settle(page);
}

/** A window of the canvas with the map point (col, row) at its middle. */
async function frame(page: Page, col: number, row: number, zoom: number) {
  const c = await canvasBox(page);
  const clip = { x: c.x, y: c.y, width: WIDTH, height: HEIGHT };
  await place(page, col - WIDTH / zoom / 64, row - HEIGHT / zoom / 64, c.x, c.y, zoom);
  await page.mouse.move(c.x + 300, c.y + c.height - 6);
  await settle(page);
  return clip;
}

test('neighbours', async ({ page }) => {
  await open(page);
  await page.keyboard.press('h');
  await page.keyboard.press('n');
  await page.screenshot({ path: `${OUT}/neighbours.png`, clip: await frame(page, 30, 19.3, 1.12) });
  if (!LOOK) return;
  for (const theme of ['classic-draft', 'neon-draft', 'flat-blocks', 'outline']) {
    await page.evaluate((t) => {
      const { editor } = (window as any).__omnia;
      editor.dispatch({ label: 'Theme', touched: [], apply: (d: any) => ({ ...d, settings: { ...d.settings, themeId: t } }) });
    }, theme);
    await settle(page);
    await page.screenshot({ path: `${LOOK}/${theme}-neighbours.png`, clip: { x: 0, y: 0, width: 1240, height: 720 } });
  }
});

test('switch', async ({ page }) => {
  await open(page);
  await page.keyboard.press('h');
  await page.keyboard.press('n');
  const clip = await frame(page, 34, 19.3, 1.12);
  await page.evaluate(() => {
    const { editor } = (window as any).__omnia;
    editor.switchLevel(editor.doc.sheets[0].rooms.find((r: any) => r.name === 'Stair').id);
  });
  await settle(page);
  await page.screenshot({ path: `${OUT}/switch.png`, clip });
});

test('export', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as any;
    w.__files = {};
    w.showSaveFilePicker = async (o: any) => ({
      kind: 'file',
      name: o.suggestedName,
      createWritable: async () => {
        const parts: any[] = [];
        return { write: async (d: any) => void parts.push(d), close: async () => void (w.__files[o.suggestedName] = new Blob(parts)) };
      },
      queryPermission: async () => 'granted',
      getFile: async () => new File([w.__files[o.suggestedName]], o.suggestedName),
    });
  });
  await open(page);
  await frame(page, 30, 19.3, 1.6);
  await page.keyboard.press('ControlOrMeta+Shift+e');
  await page.getByTestId('export').waitFor();
  await settle(page);
  const box = (await page.getByTestId('export').boundingBox())!;
  const height = box.height + 24;
  const width = (height * 16) / 9;
  await page.screenshot({ path: `${OUT}/export.png`, clip: { x: box.x + box.width / 2 - width / 2, y: box.y - 12, width, height } });
  if (!LOOK) return;
  const { writeFileSync } = await import('node:fs');
  const save = async (as: string) => {
    await page.getByTestId('export-go').click();
    await page.getByTestId('export').waitFor({ state: 'hidden' });
    const [name, data] = await page.evaluate(async () => {
      const files = (window as any).__files;
      const name = Object.keys(files)[0]!;
      const bytes = new Uint8Array(await files[name].arrayBuffer());
      delete files[name];
      let s = '';
      for (const b of bytes) s += String.fromCharCode(b);
      return [name, btoa(s)] as const;
    });
    writeFileSync(`${LOOK}/${as}${name.slice(name.lastIndexOf('.'))}`, Buffer.from(data, 'base64'));
    await page.getByTestId('canvas').focus();
    await page.keyboard.press('ControlOrMeta+Shift+e');
    await page.getByTestId('export').waitFor();
  };
  const seg = (group: string, label: string) => page.getByTestId(group).getByRole('button', { name: label, exact: true }).click();
  await seg('export-scale', '1×');
  await save('whole');
  await page.getByTestId('export-neighbours').check();
  await page.getByTestId('export-transparent').check();
  await save('whole-neighbours-clear');
  await page.getByTestId('export-neighbours').check();
  await seg('export-format', 'SVG');
  await save('whole-neighbours');
});

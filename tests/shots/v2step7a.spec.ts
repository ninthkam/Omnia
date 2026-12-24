import { test, type Page } from '@playwright/test';
import { openApp } from '../support/app';
import { canvasBox, load, place, select, type Scene } from './scene';

/** Pictures for the "trace photos" slides. Run with `npm run shots -- tests/shots/v2step7a.spec.ts`. */

const OUT = 'public/whats-new/v2-step-7a';
const LOOK = process.env.OMNIA_LOOK;
const ROOM = { x: 24, y: 16 };

type Terrain = NonNullable<Scene['rooms'][number]['terrain']>;

/** A room of 48 × 28 tiles, the left half of it already drawn over the sketch. */
const GROUND: Terrain = {
  shapes: [
    [[0, 28], [0, 21], [9, 21], [13, 23.5, 1], [19, 24.5, 1], [23, 22], [23, 28]],
    [[0, 0], [22, 0], [22, 2], [14, 3.6, 1], [7, 2.6, 1], [0, 5]],
  ],
  blocks: [[[0, 12, 7, 2]]],
  platforms: [[12, 17, 6]],
  figures: [[4, 21]],
};

const scene = (terrain: Terrain): Scene => ({
  rooms: [
    { name: 'Moss Gallery', color: '#7cf29c', parts: [[24, 16, 12, 7]], terrain },
    { name: 'Stair', color: '#5ad1ff', parts: [[36, 14, 5, 12]] },
    { name: 'Cellar', color: '#b48cff', parts: [[18, 18, 6, 4]] },
  ],
});

/** A page of pencil lines: the whole room, 48 × 28 squares of 40 pixels with a margin. */
async function addSketch(page: Page): Promise<void> {
  const data = await page.evaluate(() => {
    const k = 40;
    const m = 50;
    const c = document.createElement('canvas');
    c.width = 48 * k + m * 2;
    c.height = 28 * k + m * 2;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#efeadb';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.strokeStyle = 'rgba(90,130,170,0.22)';
    for (let x = 0; x < c.width; x += k) ctx.strokeRect(x, -5, k, c.height + 10);
    for (let y = 0; y < c.height; y += k) ctx.strokeRect(-5, y, c.width + 10, k);
    ctx.translate(m, m);
    ctx.lineCap = ctx.lineJoin = 'round';
    let seed = 7;
    const wobble = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 7;
    const line = (pts: number[][], w = 6) => {
      for (let pass = 0; pass < 2; pass++) {
        ctx.strokeStyle = `rgba(45,45,55,${pass ? 0.45 : 0.85})`;
        ctx.lineWidth = w;
        ctx.beginPath();
        pts.forEach(([x, y], i) => {
          const p = [x! * k + wobble(), y! * k + wobble()] as const;
          if (i === 0) return ctx.moveTo(...p);
          const q = pts[i - 1]!;
          ctx.quadraticCurveTo(((q[0]! + x!) / 2) * k + wobble(), ((q[1]! + y!) / 2) * k + wobble(), ...p);
        });
        ctx.stroke();
      }
    };
    line([[0, 0], [48, 0], [48, 28], [0, 28], [0, 0]], 8);
    line([[0, 21], [9, 21], [11, 22.3], [13, 23.5], [16, 24.4], [19, 24.5], [21, 23.6], [23, 22], [30, 22], [30, 18], [38, 18], [38, 21], [48, 21]]);
    line([[0, 5], [3, 3.4], [7, 2.6], [11, 3.3], [14, 3.6], [18, 3], [22, 2], [28, 4], [33, 5.5], [40, 4], [48, 3]]);
    line([[0, 12], [7, 12], [7, 14], [0, 14]]);
    line([[12, 17], [18, 17]]);
    line([[25, 13], [32, 13]]);
    line([[37, 11], [44, 11], [44, 13], [37, 13], [37, 11]]);
    ctx.fillStyle = 'rgba(45,45,55,0.85)';
    ctx.font = 'italic 44px "Bradley Hand", "Marker Felt", cursive';
    ctx.fillText('jump!', 24.6 * k, 11.8 * k);
    ctx.fillText('chest?', 38.6 * k, 10.2 * k);
    ctx.fillText('dip with water', 12 * k, 27 * k);
    return c.toDataURL('image/png').split(',')[1]!;
  });
  await page.getByTestId('photo-file').setInputFiles({ name: 'Gallery sketch.png', mimeType: 'image/png', buffer: Buffer.from(data, 'base64') });
  await page.waitForFunction(() => (window as any).__omnia.editor.doc.pictures.length === 1);
  // The page has a margin, so the drawing is lined up by hand.
  await page.evaluate(() => {
    const { editor } = (window as any).__omnia;
    const { doc } = editor;
    const t = 8;
    const k = t / 40;
    const sheet = doc.sheets[0];
    const rooms = sheet.rooms.map((r: any) => (r.level ? { ...r, level: { ...r.level, elements: r.level.elements.map((e: any) => (e.type === 'trace' ? { ...e, x: -50 * k, y: -50 * k, width: 2020 * k, height: 1220 * k } : e)) } } : r));
    const [id] = editor.elementSelection;
    const roomId = editor.levelRoomId;
    editor.replaceDocument({ ...doc, sheets: [{ ...sheet, rooms }] });
    editor.openLevel(roomId);
    editor.setElementSelection([id]);
  });
  await page.waitForTimeout(300);
}

const settle = (page: Page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
const quiet = (page: Page) => page.mouse.move(5, 5).then(() => settle(page));

async function open(page: Page, terrain = GROUND) {
  await openApp(page, { minimap: false });
  const ids = await load(page, scene(terrain));
  await select(page, [ids.rooms['Moss Gallery']!]);
  await page.getByTestId('canvas').focus();
  await page.keyboard.press('Enter');
  await settle(page);
  return ids;
}

/** A 16:9 picture of the canvas round a tile. */
async function frame(page: Page, col: number, row: number, zoom: number, width = 800, top = 90) {
  const c = await canvasBox(page);
  const height = (width * 9) / 16;
  const clip = { x: c.x + (c.width - width) / 2, y: c.y + top, width, height };
  await place(page, ROOM.x + col / 4, ROOM.y + row / 4, clip.x + width / 2, clip.y + height / 2, zoom);
  await settle(page);
  return clip;
}

if (LOOK) {
  for (const theme of ['neon-draft', 'classic-draft', 'flat-blocks', 'outline']) {
    test(`look ${theme}`, async ({ page }) => {
      await open(page);
      await page.evaluate((themeId) => {
        const { editor } = (window as any).__omnia;
        editor.replaceDocument({ ...editor.doc, settings: { ...editor.doc.settings, themeId } });
        editor.openLevel(editor.doc.sheets[0].rooms[0].id);
      }, theme);
      await addSketch(page);
      await page.evaluate(() => (window as any).__omnia.editor.setElementSelection([]));
      let clip = await frame(page, 24, 14, 1.9, 860, 60);
      await quiet(page);
      await page.screenshot({ path: `${LOOK}/${theme}-level.png`, clip });
      clip = await frame(page, 24, 14, 0.8, 860, 60);
      await page.screenshot({ path: `${LOOK}/${theme}-far.png`, clip: { ...clip, x: clip.x + 215, y: clip.y + 120, width: 430, height: 242 } });
    });
  }
}

/** The right end of the canvas with the inspector beside it. */
async function beside(page: Page, col: number, row: number, zoom: number, canvas = 430) {
  await page.setViewportSize({ width: 1100, height: 760 });
  await settle(page);
  const c = await canvasBox(page);
  const x = c.x + c.width - canvas;
  await place(page, ROOM.x + col / 4, ROOM.y + row / 4, x, c.y, zoom);
  await settle(page);
  const width = 1100 - x;
  return { x, y: c.y, width, height: (width * 9) / 16 };
}

/** Half drawn over, the photo behind. */
test('level', async ({ page }) => {
  await open(page);
  await addSketch(page);
  await page.evaluate(() => (window as any).__omnia.editor.setElementSelection([]));
  const clip = await frame(page, 24, 14, 1.98, 860, 60);
  await quiet(page);
  await page.screenshot({ path: `${OUT}/level.png`, clip });
});

/** Being lined up, with its controls. */
test('adjust', async ({ page }) => {
  await open(page, { figures: [[4, 21]] });
  await addSketch(page);
  const clip = await beside(page, -4, -7, 1.2, 560);
  await quiet(page);
  await page.getByTestId('photo-row').scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${OUT}/adjust.png`, clip });
});

/** In front of the ground, to check it. */
test('front', async ({ page }) => {
  await open(page);
  await addSketch(page);
  await page.getByTestId('photo-front').click();
  await page.evaluate(() => (window as any).__omnia.editor.setElementSelection([]));
  const clip = await frame(page, 14, 18, 2.9, 860, 60);
  await quiet(page);
  await page.screenshot({ path: `${OUT}/front.png`, clip });
});

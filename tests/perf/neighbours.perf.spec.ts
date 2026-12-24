import { expect, test, type Page } from '@playwright/test';
import { check, openStress, report, setCamera, startFrames, stopFrames, wheelFrames } from './stress';

/**
 * The final v2 speed check: the stress map (2,000 rooms) with full levels in
 * 400 rooms, about 150 pieces of every type in each, three of them with a
 * trace photo; then drawing, the neighbour view, going from level to level,
 * saving, opening the file and exporting.
 */

const settle = (page: Page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

/** Levels in 400 rooms, starting with the room that has the most doors to others and the rooms next to it. Returns that room and those it is joined to. */
async function fillWorld(page: Page, photos: number) {
  return page.evaluate(async (photos) => {
    const { editor } = (window as any).__omnia;
    const paths = ['/src/editor/neighbours.ts'];
    const { joinedRooms } = await import(/* @vite-ignore */ paths[0]!);
    const t = 8;
    // The stress map's doors lead nowhere, so each room gets doors to the three nearest to it.
    {
      const { doc, activeSheet } = editor;
      const at = activeSheet.rooms.map((r: any) => ({ id: r.id, part: r.parts[0], layerId: r.layerId, x: r.parts[0].x + r.parts[0].width / 2, y: r.parts[0].y + r.parts[0].height / 2 }));
      const base = activeSheet.doors[0];
      const doors = at.flatMap((a: any) =>
        at
          .filter((b: any) => b !== a)
          .map((b: any) => ({ b, d: Math.hypot(b.x - a.x, b.y - a.y) }))
          .sort((p: any, q: any) => p.d - q.d)
          .slice(0, 3)
          .map(({ b }: any, i: number) => ({ ...base, id: `${a.id}-to-${i}`, layerId: a.layerId, roomId: a.id, partId: a.part.id, side: Math.abs(b.x - a.x) > Math.abs(b.y - a.y) ? (b.x > a.x ? 'e' : 'w') : b.y > a.y ? 's' : 'n', offset: i * 16, width: 16, type: 'open', requirementId: null, direction: 'out', toRoomId: b.id })),
      );
      editor.replaceDocument({ ...doc, sheets: [{ ...activeSheet, doors }] });
    }
    const sheet = editor.activeSheet;
    const joined = (id: string): string[] => joinedRooms(editor.index, id).map((r: any) => r.id);
    const middle = [...sheet.rooms].sort((a: any, b: any) => joined(b.id).length - joined(a.id).length)[0].id as string;
    // Outwards from the middle room, door by door, then any others.
    const order = new Set<string>([middle]);
    for (const id of order) {
      if (order.size >= 400) break;
      joined(id).forEach((n) => order.add(n));
    }
    for (const r of sheet.rooms) if (order.size < 400) order.add(r.id);
    const filled = new Set([...order].slice(0, 400));

    // Pencil-like noise, so the pictures are as large as real photos.
    const pictures: any[] = [];
    const c = document.createElement('canvas');
    c.width = 2000;
    c.height = 1500;
    const ctx = c.getContext('2d')!;
    for (let i = 0; i < photos; i++) {
      ctx.fillStyle = '#e8e4d8';
      ctx.fillRect(0, 0, 2000, 1500);
      for (let n = 0; n < 30000; n++) {
        ctx.fillStyle = `rgba(40,40,60,${((n * 7 + i) % 10) / 20})`;
        ctx.fillRect((n * 7919 + i * 31) % 2000, (n * 104729) % 1500, 3 + (n % 9), 2);
      }
      pictures.push({ id: `pic${i}`, name: `Page ${i}`, width: 2000, height: 1500, data: c.toDataURL('image/webp', 0.8) });
    }

    let count = 0;
    let nth = 0;
    const rooms = sheet.rooms.map((room: any) => {
      if (!filled.has(room.id)) return room;
      const n = nth++;
      const { x, y, width, height } = room.parts[0];
      const [cols, rows] = [Math.floor(width / t), Math.floor(height / t)];
      const elements: any[] = [];
      const kinds = [undefined, 'kill', undefined, 'water', undefined, 'breakable', undefined, 'crumbling', 'bumper'];
      for (let i = 0; i < 120; i++) {
        const px = ((i * 5) % Math.max(1, cols - 3)) * t;
        const py = ((i * 3 + Math.floor((i * 5) / cols)) % Math.max(1, rows - 2)) * t;
        const id = `${n}-${i}`;
        const surface = kinds[i % kinds.length];
        if (i % 10 === 3) elements.push({ id, type: 'shape', points: [[0, 2], [1, 0.4], [2, 0], [3, 1], [3, 2.6], [1.5, 3]].map(([a, b]) => ({ x: px + a! * t, y: py + b! * t, smooth: true })) });
        else if (i % 10 === 7) elements.push({ id, type: 'platform', x: px, y: py + t, width: 3 * t });
        else elements.push({ id, type: 'block', rects: [{ x: px, y: py + t, width: 2 * t, height: t }], ...(surface && { surface }) });
      }
      for (let i = 0; i < 6; i++) elements.push({ id: `${n}-i${i}`, type: 'item', kind: 'collectible', x: 12 + i * 16, y: 12, size: t, label: '', givesRequirementId: null, requirementId: null });
      for (let i = 0; i < 6; i++) elements.push({ id: `${n}-t${i}`, type: 'trigger', kind: i % 2 ? 'lever' : 'plate', x: 8 + i * 16, y: 24, width: t, height: t });
      for (let i = 0; i < 4; i++) elements.push({ id: `${n}-m${i}`, type: 'mover', width: 24, height: 0, path: [{ x: 28, y: 32 + i * 8 }, { x: 60, y: 32 + i * 8 }] });
      for (let i = 0; i < 6; i++) elements.push({ id: `${n}-w${i}`, type: 'wire', from: `${n}-t${i}`, to: i < 4 ? `${n}-m${i}` : `${n}-i${i}`, text: '' });
      for (let i = 0; i < 4; i++) elements.push({ id: `${n}-a${i}`, type: 'arc', from: { x: 8 + i * 8, y: 56 }, top: { x: 24 + i * 8, y: 30 }, to: { x: 40 + i * 8, y: 56 } });
      elements.push({ id: `${n}-z`, type: 'zone', kind: 'follow', x: 0, y: 0, width, height, name: '' });
      elements.push({ id: `${n}-f`, type: 'figure', x: 16, y: 56 });
      if (n < photos) elements.push({ id: `${n}-p`, type: 'trace', pictureId: `pic${n}`, x: 0, y: 0, width: 128, height: 96, opacity: 0.5 });
      count += elements.length;
      return { ...room, level: { x, y, elements } };
    });
    editor.replaceDocument({ ...editor.doc, pictures, sheets: [{ ...editor.doc.sheets[0], rooms }] });
    return { middle, next: joined(middle), count, pieces: count / 400 };
  }, photos);
}

const openLevel = (page: Page, id: string) => page.evaluate((id) => (window as any).__omnia.editor.openLevel(id), id);
const neighbours = (page: Page, on: boolean) => page.evaluate((on) => (window as any).__omnia.prefs.set({ showNeighbours: on }), on);

test('400 full levels: the map, a level with its neighbours, and going from one to the next', async ({ page }) => {
  await openStress(page);
  const { middle, next, count, pieces } = await fillWorld(page, 0);
  console.log(`${count.toLocaleString('en-US')} pieces in 400 levels (${pieces} each); the open room is joined to ${next.length} others`);
  expect(next.length).toBeGreaterThan(1);
  const results: Awaited<ReturnType<typeof stopFrames>>[] = [];
  const run = async (name: string, go: () => Promise<unknown>) => {
    await startFrames(page);
    await go();
    const r = await stopFrames(page);
    report(name, r);
    results.push(r);
  };
  await page.keyboard.press('Shift+Digit1');
  await settle(page);
  await run('400 levels, whole map, pan', () => wheelFrames(page, 'pan'));
  await run('400 levels, map, zoom', () => wheelFrames(page, 'zoom-sweep'));
  await openLevel(page, middle);
  await settle(page);
  await run('level, neighbours off, pan', () => wheelFrames(page, 'pan'));
  await neighbours(page, true);
  // Zoomed out enough for the rooms next door to be in view.
  const cam = await page.evaluate(() => (window as any).__omnia.view.camera);
  const size = await page.evaluate(() => (window as any).__omnia.view.size);
  await setCamera(page, { x: cam.x - size.width / cam.zoom / 2, y: cam.y - size.height / cam.zoom / 2, zoom: cam.zoom / 2 });
  await settle(page);
  await run('level, neighbours on, pan', () => wheelFrames(page, 'pan'));
  await run('level, neighbours on, zoom', () => wheelFrames(page, 'zoom-sweep'));

  const switched = await page.evaluate(
    async ({ middle, next }) => {
      const { editor, view } = (window as any).__omnia;
      const drawn = () => new Promise((res) => requestAnimationFrame(() => setTimeout(res, 0)));
      const times: number[] = [];
      for (let i = 0; i < 12; i++) {
        const t0 = performance.now();
        editor.switchLevel(i % 2 ? middle : next[(i / 2) % next.length]);
        view.render?.();
        const ms = performance.now() - t0;
        await drawn();
        times.push(Math.max(ms, view.renderStats().max));
        view.resetRenderStats();
      }
      return times;
    },
    { middle, next },
  );
  console.log(`${'going to the level next door'.padEnd(34)} slowest ${Math.max(...switched).toFixed(1)} ms, first ${switched[0]!.toFixed(1)} ms`);
  expect(Math.max(...switched)).toBeLessThan(50);
  results.forEach(check);
});

test('400 full levels and three photos: autosave while panning, save as a file and open it again', async ({ page }) => {
  await openStress(page);
  const { middle, next } = await fillWorld(page, 3);
  expect(next.length).toBeGreaterThan(2);
  await openLevel(page, middle);
  await neighbours(page, true);
  await settle(page);
  await page.evaluate(() => (window as any).__omnia.autosaver.flush());
  await page.evaluate(() => {
    const { editor } = (window as any).__omnia;
    editor.setElementSelection([editor.levelContents[0].id]);
  });
  await page.getByTestId('canvas').focus();
  await page.keyboard.press('ArrowRight');
  await startFrames(page);
  await wheelFrames(page, 'pan', 150);
  const r = await stopFrames(page);
  report('400 levels, pan while autosaving', r);
  await expect.poll(() => page.evaluate(() => (window as any).__omnia.autosaver.state)).toBe('saved');
  const file = await page.evaluate(async () => {
    const paths = ['/src/storage/serialize.ts', '/src/model/equal.ts'];
    const { serializeProject, parseProject } = await import(/* @vite-ignore */ paths[0]!);
    const { deepEqual } = await import(/* @vite-ignore */ paths[1]!);
    const { editor, autosaver } = (window as any).__omnia;
    const t0 = performance.now();
    const text = serializeProject(editor.doc);
    const t1 = performance.now();
    const back = parseProject(text);
    const t2 = performance.now();
    return { autosave: autosaver.lastSerializeMs as number, save: t1 - t0, open: t2 - t1, mb: text.length / 1e6, same: deepEqual(back, editor.doc) };
  });
  console.log(`${'400 levels, 3 photos'.padEnd(34)} autosave ${file.autosave.toFixed(0)} ms, save ${file.save.toFixed(0)} ms, open ${file.open.toFixed(0)} ms, ${file.mb.toFixed(1)} MB`);
  expect(file.same).toBe(true);
  expect(file.save + file.open).toBeLessThan(3000);
  check(r);
});

test('400 full levels: export a level with its neighbours, and the whole map', async ({ page }) => {
  await openStress(page);
  const { middle, next } = await fillWorld(page, 0);
  expect(next.length).toBeGreaterThan(2);
  await openLevel(page, middle);
  await settle(page);
  const times = await page.evaluate(async () => {
    const { editor } = (window as any).__omnia;
    const paths = ['/src/export/exportLevel.ts', '/src/export/exportMap.ts'];
    const { planLevel, drawLevelPicture } = await import(/* @vite-ignore */ paths[0]!);
    const { planExport, pngOf, svgOf, renderPng, renderSvg } = await import(/* @vite-ignore */ paths[1]!);
    const out: Record<string, { ms: number; mb: number }> = {};
    const time = async (name: string, make: () => Promise<Blob> | string) => {
      const t0 = performance.now();
      const made = await make();
      out[name] = { ms: performance.now() - t0, mb: (typeof made === 'string' ? made.length : made.size) / 1e6 };
    };
    for (const format of ['png', 'svg']) {
      const opts = { format, area: 'map', themeId: 'neon-draft', grid: true, scale: 2, transparent: false, level: { markup: true, zones: true, neighbours: true } };
      const { plan } = planLevel(editor, opts, { view: null });
      const draw = (ctx: any) => drawLevelPicture(ctx, editor, plan, opts);
      await time(`level, ${format}`, () => (format === 'png' ? pngOf(plan, opts, draw) : svgOf(plan, '', draw)));
      const whole = planExport(editor.doc, editor.activeSheet, { ...opts, scale: 1 }, { selectionSheet: null, view: null }).plan;
      const show = { tethers: 'all', levels: true };
      await time(`map, ${format}`, () => (format === 'png' ? renderPng(editor.doc, whole, opts, show) : renderSvg(editor.doc, whole, opts, show)));
    }
    return out;
  });
  for (const [name, t] of Object.entries(times)) console.log(`${`export ${name}`.padEnd(34)} ${t.ms.toFixed(0)} ms, ${t.mb.toFixed(1)} MB`);
  expect(times['level, png']!.ms).toBeLessThan(3000);
  expect(times['level, svg']!.ms).toBeLessThan(1000);
  expect(times['map, png']!.ms).toBeLessThan(8000);
  expect(times['map, svg']!.ms).toBeLessThan(5000);
});

test('a level with 4,000 pieces between four of 1,000: panning and drawing with neighbours shown', async ({ page }) => {
  await openStress(page);
  await page.evaluate(() => {
    const { editor } = (window as any).__omnia;
    const { doc } = editor;
    const t = 8;
    const sheet = doc.sheets[0];
    const layerId = sheet.rooms[0].layerId;
    const fill = (n: string, cols: number, rows: number) =>
      Array.from({ length: cols * rows }, (_, i) => {
        const [x, y] = [(i % cols) * 4 * t, Math.floor(i / cols) * 6 * t];
        if (i % 4 === 0) return { id: `${n}${i}`, type: 'shape', points: [[0, 2], [1, 0.4], [2, 0], [3, 1], [3, 2]].map(([a, b]) => ({ x: x + a! * t, y: y + b! * t, smooth: true })) };
        if (i % 4 === 1) return { id: `${n}${i}`, type: 'platform', x, y, width: 3 * t };
        if (i % 20 === 2) return { id: `${n}${i}`, type: 'mover', width: 16, height: 0, path: [{ x: x + 12, y }, { x: x + 28, y: y + 16 }] };
        return { id: `${n}${i}`, type: 'block', rects: [{ x, y, width: 3 * t, height: 2 * t }, { x, y: y + 2 * t, width: t, height: t }] };
      });
    // The big room is 100 × 60 cells; the others are 50 × 30, two on each side.
    const at = 5000 * 32;
    const room = (id: string, cx: number, cy: number, w: number, h: number, elements: object[]) => ({ ...sheet.rooms[0], id, name: id, regionId: null, groupId: null, layerId, parts: [{ id: `${id}-p`, type: 'rect', x: at + cx * 32, y: at + cy * 32, width: w * 32, height: h * 32 }], level: { x: at + cx * 32, y: at + cy * 32, elements } });
    const rooms = [room('big', 0, 0, 100, 60, fill('b', 100, 40)), room('w1', -50, 0, 50, 30, fill('w1', 50, 20)), room('w2', -50, 30, 50, 30, fill('w2', 50, 20)), room('e1', 100, 0, 50, 30, fill('e1', 50, 20)), room('e2', 100, 30, 50, 30, fill('e2', 50, 20))];
    const door = (side: 'w' | 'e', to: string, cell: number) => ({ ...sheet.doors[0], id: `d-${to}`, layerId, roomId: 'big', partId: 'big-p', side, offset: cell * 32, width: 64, type: 'open', requirementId: null, direction: 'out', toRoomId: to });
    const doors = [door('w', 'w1', 10), door('w', 'w2', 40), door('e', 'e1', 10), door('e', 'e2', 40)];
    editor.replaceDocument({ ...doc, sheets: [{ ...sheet, rooms: [...sheet.rooms, ...rooms], doors: [...sheet.doors, ...doors] }] });
    editor.openLevel('big');
  });
  await neighbours(page, true);
  await page.evaluate(() => {
    const { view } = (window as any).__omnia;
    const zoom = Math.min(view.size.width / (200 * 32), view.size.height / (60 * 32));
    view.setCamera({ x: 5000 * 32 - 50 * 32, y: 5000 * 32 - 5 * 32, zoom });
  });
  await settle(page);
  const results: Awaited<ReturnType<typeof stopFrames>>[] = [];
  await startFrames(page);
  await wheelFrames(page, 'pan');
  results.push(await stopFrames(page));
  report('8,000 pieces, 4 neighbours, pan', results.at(-1)!);
  await page.keyboard.press('b');
  const c = (await page.getByTestId('canvas').boundingBox())!;
  await page.mouse.move(c.x + c.width / 2, c.y + 200);
  await startFrames(page);
  await page.mouse.down();
  await page.mouse.move(c.x + c.width / 2 + 200, c.y + 400, { steps: 90 });
  await page.mouse.up();
  results.push(await stopFrames(page));
  report('8,000 pieces, 4 neighbours, draw', results.at(-1)!);
  results.forEach(check);
});

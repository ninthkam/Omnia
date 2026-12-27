import { expect, test, type Page } from '@playwright/test';
import { check, openStress, report, setCamera, startFrames, stopFrames, wheelFrames } from './stress';

/**
 * A go through a very large world: 2,000 rooms in rows, each with a level of
 * 21 pieces, joined by doors into one way that goes right, down and left
 * again. An automatic player runs and jumps along it. The first 400 rooms go
 * by quicker than in real time, then it is watched.
 */

const [ACROSS, DOWN, FAST] = [50, 40, 400];

const openWorld = (page: Page) =>
  page.evaluate(([across, down]) => {
    const { editor, view } = (window as any).__omnia;
    const { doc } = editor;
    const sheet = doc.sheets[0];
    const t = 8;
    const [w, h] = [24, 12];
    const base = { ...sheet.rooms[0], groupId: null };
    const rooms: any[] = [];
    const doors: any[] = [];
    let pieces = 0;
    for (let i = 0; i < across! * down!; i++) {
      const row = Math.floor(i / across!);
      const col = row % 2 ? across! - 1 - (i % across!) : i % across!;
      const [x, y] = [col * w * t, row * h * t];
      const id = `r${i}`;
      const last = i % across! === across! - 1;
      const box = (n: string, bx: number, by: number, bw: number, bh: number, surface?: string) => ({ id: `${id}${n}`, type: 'block', rects: [{ x: bx * t, y: by * t, width: bw * t, height: bh * t }], ...(surface && { surface }) });
      // The way down is at the far end of a row.
      const floor = !last ? [box('f', 0, 10, w, 2)] : row % 2 ? [box('f', 4, 10, w - 4, 2)] : [box('f', 0, 10, w - 4, 2)];
      const elements: any[] = [
        ...floor,
        box('water', 8, 1, 4, 1.5, 'water'),
        { id: `${id}hill`, type: 'shape', points: [[6, 10], [9, 9.2], [12, 9], [15, 9.4], [18, 10]].map(([a, b], n) => ({ x: a! * t, y: b! * t, ...(n > 0 && n < 4 && { smooth: true }) })) },
        ...[2, 7, 12, 17].map((a, n) => ({ id: `${id}p${n}`, type: 'platform', x: a * t, y: 4 * t, width: 3 * t })),
        ...[3, 8, 13, 18].map((a, n) => ({ id: `${id}i${n}`, type: 'item', kind: 'currency', x: a * t, y: 8 * t, size: t, label: '', givesRequirementId: null, requirementId: null })),
        { id: `${id}m`, type: 'mover', width: 3 * t, height: 0, path: [{ x: 5 * t, y: 2.5 * t }, { x: 18 * t, y: 2.5 * t }] },
        { id: `${id}d`, type: 'drone', size: t, path: [{ x: 4 * t, y: 1 * t }, { x: 20 * t, y: 1 * t }] },
      ];
      while (elements.length < 21) elements.push(box(`c${elements.length}`, (elements.length * 3) % (w - 2), 0, 1.5, 0.5, 'crumbling'));
      pieces += elements.length;
      const part = { id: `${id}part`, type: 'rect', x, y, width: w * t, height: h * t };
      rooms.push({ ...base, id, name: `Room ${i}`, parts: [part], level: { x, y, elements } });
      if (i === across! * down! - 1) continue;
      const [side, offset] = last ? ['s', row % 2 ? 0 : (w - 4) * t] : [row % 2 ? 'w' : 'e', 6 * t];
      doors.push({ ...sheet.doors[0], id: `d${i}`, roomId: id, partId: part.id, side, offset, width: 4 * t, type: 'open', requirementId: null, direction: 'out', toRoomId: `r${i + 1}` });
    }
    editor.replaceDocument({ ...doc, sheets: [{ ...sheet, rooms, doors, icons: [], notes: [], groups: [] }] });
    editor.openLevel('r0');
    view.canvas.focus();
    return pieces;
  }, [ACROSS, DOWN]);

const heap = async (page: Page) => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('HeapProfiler.collectGarbage');
  const { metrics } = await cdp.send('Performance.enable').then(() => cdp.send('Performance.getMetrics'));
  await cdp.detach();
  return metrics.find((m) => m.name === 'JSHeapUsedSize')!.value / 1e6;
};

test('a go through hundreds of rooms of a very large world: doors, frames, memory, Stop, and the whole way on the map', async ({ page }) => {
  test.setTimeout(150_000);
  await openStress(page);
  const pieces = await openWorld(page);
  expect(pieces).toBeGreaterThan(40_000);
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => (window as any).__omnia.view.play.session?.character.grounded);
  const before = await heap(page);
  const doors = await page.evaluate(async ([across, fast]) => {
    const { play } = (window as any).__omnia.view;
    const s = play.session;
    const held: number[] = ((window as any).__held = []);
    const { behind } = s.rooms;
    s.rooms.behind = (...args: unknown[]) => {
      const t0 = performance.now();
      const to = behind.apply(s.rooms, args);
      held.push(performance.now() - t0);
      return to;
    };
    const none = { move: 0, run: false, jump: false, down: false, dash: false, grab: false, up: false, upJumps: false, use: false, tilt: 0 };
    s.takeControls = () => {
      const nr = Number(s.room.id.slice(1));
      const right = Math.floor(nr / across!) % 2 === 0;
      s.controls = { ...none, move: right ? 1 : -1, run: true, jump: s.ticks % 60 < 12 };
    };
    // Quicker than in real time, a little of it in each frame.
    let i = 0;
    while (Number(s.room.id.slice(1)) < fast! && i++ < 200_000) {
      s.tick();
      if (i % 600 === 0) await new Promise((r) => requestAnimationFrame(r));
    }
    s.pause();
    return held.slice();
  }, [ACROSS, FAST]);
  const at = (list: number[], q: number) => [...list].sort((a, b) => a - b)[Math.floor(list.length * q)]!;
  const used = (await heap(page)) - before;
  console.log(`${pieces} pieces in ${ACROSS * DOWN} rooms: ${doors.length} doors, each takes ${at(doors, 0.5).toFixed(2)} ms (95% under ${at(doors, 0.95).toFixed(2)}), and ${used.toFixed(1)} MB is kept`);
  expect(doors.length).toBeGreaterThanOrEqual(FAST);
  expect(at(doors, 0.95)).toBeLessThan(8);
  expect(used).toBeLessThan(150);

  await page.waitForTimeout(500);
  await startFrames(page);
  await page.waitForTimeout(12_000);
  const playing = await stopFrames(page);
  report('playing on, after 400 rooms', playing);
  expect(await page.evaluate(() => ({ paused: (window as any).__omnia.view.play.paused, deaths: (window as any).__omnia.view.play.session.deaths }))).toEqual({ paused: false, deaths: 0 });
  expect(await page.evaluate(() => (window as any).__held.length)).toBeGreaterThan(doors.length + 1);
  check(playing);

  const stop = await page.evaluate(() => {
    const { view } = (window as any).__omnia;
    const t0 = performance.now();
    view.play.stop();
    return { ms: performance.now() - t0, rooms: view.play.trails.rooms.size, points: [...view.play.trails.rooms.values()].flat().reduce((n: number, a: any) => n + a.points.length / 2, 0) };
  });
  console.log(`Stop takes ${stop.ms.toFixed(0)} ms, with ${stop.points} points of trails in ${stop.rooms} rooms`);
  expect(stop.ms).toBeLessThan(200);
  expect(stop.rooms).toBeGreaterThan(FAST);

  // The whole way on the map, from far away to near.
  await page.evaluate(() => (window as any).__omnia.editor.exitContext());
  for (const zoom of [0.13, 0.3, 1]) {
    await setCamera(page, { x: 0, y: 0, zoom });
    await wheelFrames(page, 'pan', 30);
    await startFrames(page);
    await wheelFrames(page, 'pan', 120);
    const r = await stopFrames(page);
    report(`the map with the whole way, ${zoom * 100}% zoom`, r);
    check(r);
  }
  // Rooms taken along, with their lines and then without: the lines cost little.
  const zoom = 0.25;
  await setCamera(page, { x: 0, y: 0, zoom });
  await page.evaluate(() => (window as any).__omnia.editor.setSelection(Array.from({ length: 200 }, (_, i) => `r${i}`)));
  const box = (await page.getByTestId('canvas').boundingBox())!;
  const [x, y] = [box.x + 36 * 8 * zoom, box.y + 6 * 8 * zoom];
  const drag = async (name: string) => {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await startFrames(page);
    for (let i = 1; i <= 90; i++) await page.mouse.move(x + i * 0.5, y + i * 0.3);
    const r = await stopFrames(page);
    await page.mouse.up();
    report(name, r);
    expect(await page.evaluate(() => (window as any).__omnia.editor.undoLabel)).toMatch(/Move/);
    await page.evaluate(() => (window as any).__omnia.editor.undo());
    return r;
  };
  const lines = await drag('dragging 200 rooms with their lines');
  check(lines);
  await page.evaluate(() => (window as any).__omnia.view.play.clearTrails());
  const plain = await drag('dragging 200 rooms without lines');
  expect(lines.render.p95 - plain.render.p95).toBeLessThan(4);
});

import { expect, test, type Page } from '@playwright/test';
import { check, FRAME_MS, openStress, report, setCamera, startFrames, stopFrames, wheelFrames } from './stress';

/** An open level on the stress map (2,000 rooms, 2,000 doors, 3,000 icons): opening it, and moving around in it. */

const openMiddle = (page: Page) =>
  page.evaluate(() => {
    const { editor } = (window as any).__omnia;
    const t0 = performance.now();
    editor.openLevel(editor.activeSheet.rooms[1025].id);
    return performance.now() - t0;
  });
const settle = (page: Page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

test('stress map: opening a level is quick, and panning in it is smooth', async ({ page }) => {
  await openStress(page);
  const ms = await openMiddle(page);
  await settle(page);
  console.log(`opening a level: ${ms.toFixed(1)} ms`);
  expect(ms).toBeLessThan(FRAME_MS);
  await startFrames(page);
  await wheelFrames(page, 'pan');
  const r = await stopFrames(page);
  report('level, fitted, pan', r);
  check(r);
});

test('stress map: a level zoomed right out, with the whole map faint around it', async ({ page }) => {
  await openStress(page);
  await openMiddle(page);
  await settle(page);
  await setCamera(page, { x: 0, y: 0, zoom: 0.035 });
  await startFrames(page);
  await wheelFrames(page, 'pan');
  const r = await stopFrames(page);
  report('level, zoomed out, pan', r);
  expect(r.drawn).toBeGreaterThan(1000);
  check(r);
});

/** Fills the open room with thousands of pieces, enlarging it to 100 × 60 cells (400 × 240 tiles) first. */
async function fillLevel(page: Page) {
  return page.evaluate(() => {
    const { editor, view } = (window as any).__omnia;
    const id = editor.activeSheet.rooms[1025].id;
    const doc = editor.doc;
    const t = 8;
    const elements: object[] = [];
    for (let row = 0; row < 40; row++) {
      for (let col = 0; col < 100; col++) {
        const x = col * 4 * t;
        const y = row * 6 * t;
        const key = `${row}-${col}`;
        if ((row + col) % 4 === 0) elements.push({ id: `s${key}`, type: 'shape', points: [{ x: x + 3 * t, y: y + 2 * t }, { x, y: y + 2 * t }, { x: x + 3 * t, y }] });
        else if ((row + col) % 4 === 1) elements.push({ id: `p${key}`, type: 'platform', x, y, width: 3 * t });
        else elements.push({ id: `b${key}`, type: 'block', rects: [{ x, y, width: 3 * t, height: 2 * t }, { x, y: y + 2 * t, width: t, height: t }] });
      }
    }
    const sheet = doc.sheets[0];
    const rooms = sheet.rooms.map((r: any) => {
      if (r.id !== id) return r;
      const { x, y } = r.parts[0];
      return { ...r, parts: [{ ...r.parts[0], width: 100 * 32, height: 60 * 32 }], level: { x, y, elements } };
    });
    editor.replaceDocument({ ...doc, sheets: [{ ...sheet, rooms }] });
    editor.openLevel(id);
    view.setTool('block');
    return elements.length;
  });
}

/** Draws with real pointer events, one move a frame, inside the page. */
const strokeFrames = (page: Page, shift: boolean, frames = 150) =>
  page.evaluate(
    ({ shift, frames }) =>
      new Promise<void>((resolve) => {
        const c = (window as any).__omnia.view.canvas as HTMLCanvasElement;
        const r = c.getBoundingClientRect();
        const send = (type: string, i: number) => {
          const a = (i / frames) * Math.PI * 4;
          const clientX = r.left + r.width / 2 + Math.cos(a) * r.width * 0.35;
          const clientY = r.top + r.height / 2 + Math.sin(a * 1.5) * r.height * 0.35;
          c.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1, button: 0, buttons: 1, clientX, clientY, shiftKey: shift }));
        };
        c.setPointerCapture = () => {};
        c.hasPointerCapture = () => false;
        let i = 0;
        send('pointerdown', 0);
        const tick = () => {
          if (++i < frames) {
            send('pointermove', i);
            requestAnimationFrame(tick);
          } else {
            send('pointerup', i);
            resolve();
          }
        };
        requestAnimationFrame(tick);
      }),
    { shift, frames },
  );

test('a level with 4,000 pieces, all in view: panning, painting and erasing are smooth', async ({ page }) => {
  await openStress(page);
  expect(await fillLevel(page)).toBe(4000);
  await settle(page);
  // The room's own map icon is drawn too.
  expect(await page.evaluate(() => (window as any).__omnia.view.lastRender.terrainDrawn)).toBeGreaterThanOrEqual(4000);
  const run = async (name: string, go: () => Promise<unknown>) => {
    await startFrames(page);
    await go();
    const r = await stopFrames(page);
    report(name, r);
    return r;
  };
  const results = [
    await run('4,000 pieces, pan', () => wheelFrames(page, 'pan')),
    await run('4,000 pieces, draw a box', () => strokeFrames(page, false)),
    await run('4,000 pieces, paint', () => strokeFrames(page, true)),
  ];
  await page.evaluate(() => (window as any).__omnia.view.setTool('eraser'));
  results.push(await run('4,000 pieces, erase', () => strokeFrames(page, false)));
  results.forEach(check);
});

test('a level with 4,000 pieces: dragging a point of a 200-point shape is smooth', async ({ page }) => {
  await openStress(page);
  await fillLevel(page);
  await page.evaluate(() => {
    const { editor, view } = (window as any).__omnia;
    const id = editor.levelRoomId;
    const sheet = editor.doc.sheets[0];
    const points = Array.from({ length: 200 }, (_, i) => {
      const a = (i / 200) * Math.PI * 2;
      const r = i % 2 ? 700 : 600;
      return { x: 1600 + Math.cos(a) * r, y: 960 + Math.sin(a) * r };
    });
    const rooms = sheet.rooms.map((r: any) => (r.id === id ? { ...r, level: { ...r.level, elements: [...r.level.elements, { id: 'star', type: 'shape', points }] } } : r));
    editor.replaceDocument({ ...editor.doc, sheets: [{ ...sheet, rooms }] });
    editor.openLevel(id);
    view.setTool('select');
    editor.setElementSelection(['star']);
  });
  await settle(page);
  await startFrames(page);
  const moved = await page.evaluate(
    () =>
      new Promise<boolean>((resolve) => {
        const { editor, view } = (window as any).__omnia;
        const c = view.canvas as HTMLCanvasElement;
        const box = c.getBoundingClientRect();
        const level = editor.index.room(editor.levelRoomId).level;
        const p = editor.selectedShape.points[0];
        const at = view.toScreenRect({ x: level.x + p.x, y: level.y + p.y, width: 0, height: 0 });
        const send = (type: string, dx: number, dy: number) =>
          c.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1, button: 0, buttons: 1, clientX: box.left + at.x + dx, clientY: box.top + at.y + dy }));
        c.setPointerCapture = () => {};
        c.hasPointerCapture = () => false;
        send('pointerdown', 0, 0);
        let i = 0;
        const tick = () => {
          if (++i < 150) {
            send('pointermove', 5 + i / 3, 0); // straight out from the middle, so it never crosses
            requestAnimationFrame(tick);
          } else {
            send('pointerup', 55, 0);
            resolve(editor.selectedShape.points[0].x > p.x + 8);
          }
        };
        requestAnimationFrame(tick);
      }),
  );
  const r = await stopFrames(page);
  report('4,000 pieces, drag a point', r);
  expect(moved).toBe(true);
  check(r);
});

test('a level with 4,000 pieces, 1,000 of them curved: panning, drawing by hand and the round eraser are smooth', async ({ page }) => {
  await openStress(page);
  await fillLevel(page);
  await page.evaluate(() => {
    const { editor, view } = (window as any).__omnia;
    const id = editor.levelRoomId;
    const sheet = editor.doc.sheets[0];
    // Every slope becomes a rounded boulder of eight points.
    const boulder = (e: any) => {
      const [c, r] = [e.points[1], 11];
      return { ...e, points: Array.from({ length: 8 }, (_, i) => ({ x: c.x + 12 + Math.cos((i / 8) * 2 * Math.PI) * r * (i % 2 ? 1 : 0.8), y: c.y - 8 + Math.sin((i / 8) * 2 * Math.PI) * r, smooth: true })) };
    };
    const rooms = sheet.rooms.map((r: any) => (r.id === id ? { ...r, level: { ...r.level, elements: r.level.elements.map((e: any) => (e.type === 'shape' ? boulder(e) : e)) } } : r));
    editor.replaceDocument({ ...editor.doc, sheets: [{ ...sheet, rooms }] });
    editor.openLevel(id);
    editor.freehand = true;
    view.setTool('block');
  });
  await settle(page);
  const run = async (name: string, go: () => Promise<unknown>) => {
    await startFrames(page);
    await go();
    const r = await stopFrames(page);
    report(name, r);
    return r;
  };
  const results = [await run('curved, pan', () => wheelFrames(page, 'pan')), await run('curved, draw by hand', () => strokeFrames(page, false))];
  await page.evaluate(() => {
    const { editor, view } = (window as any).__omnia;
    view.setTool('eraser');
    editor.eraserSize = 8;
  });
  results.push(await run('curved, round eraser', () => strokeFrames(page, false)));
  results.forEach(check);
});

/** The full level with every kind of surface, about 570 items and 40 figures among its pieces, and 300 map icons in the room. */
test('a level with 4,000 mixed pieces: surfaces, items and figures pan, draw, erase and drag smoothly', async ({ page }) => {
  await openStress(page);
  await fillLevel(page);
  const total = await page.evaluate(() => {
    const { editor, view } = (window as any).__omnia;
    const id = editor.levelRoomId;
    const sheet = editor.doc.sheets[0];
    const kinds = ['kill', 'water', 'breakable', 'crumbling', 'bumper', 'climbable'];
    const rooms = sheet.rooms.map((r: any) => {
      if (r.id !== id) return r;
      const elements = r.level.elements.map((e: any, i: number) => {
        const { x, y } = e.rects?.[0] ?? e.points?.[0] ?? e;
        if (i % 100 === 7) return { id: e.id, type: 'figure', x: x + 8, y: y + 16 };
        if (i % 7 === 3) return { id: e.id, type: 'item', kind: 'collectible', x, y, size: 8, label: i % 21 === 3 ? 'Coin' : '', givesRequirementId: null, requirementId: null };
        if (e.type === 'platform') return i % 2 ? { ...e, surface: 'crumbling' } : e;
        const surface = kinds[i % 7];
        return surface ? { ...e, surface, ...(surface === 'water' && i % 4 === 1 && { flow: 'e' }) } : e;
      });
      return { ...r, level: { ...r.level, elements } };
    });
    const { x, y } = rooms.find((r: any) => r.id === id).parts[0];
    const icons = sheet.icons.map((i: any, n: number) => (n < 300 ? { ...i, roomId: id, x: x + 60 + (n % 30) * 100, y: y + 60 + Math.floor(n / 30) * 180 } : i));
    editor.replaceDocument({ ...editor.doc, sheets: [{ ...sheet, rooms, icons }] });
    editor.openLevel(id);
    view.setTool('block');
    return editor.levelContents.length;
  });
  expect(total).toBeGreaterThanOrEqual(4300);
  await settle(page);
  const run = async (name: string, go: () => Promise<unknown>) => {
    await startFrames(page);
    await go();
    const r = await stopFrames(page);
    report(name, r);
    return r;
  };
  const results = [await run('4,300 mixed, pan', () => wheelFrames(page, 'pan')), await run('4,300 mixed, draw a box', () => strokeFrames(page, false))];
  await page.evaluate(() => (window as any).__omnia.view.setTool('eraser'));
  results.push(await run('4,300 mixed, erase', () => strokeFrames(page, false)));
  // Close up, every mark is drawn.
  await page.evaluate(() => {
    const { editor, view } = (window as any).__omnia;
    const { x, y } = editor.activeSheet.rooms.find((r: any) => r.id === editor.levelRoomId).parts[0];
    view.setCamera({ x: x + 200, y: y + 200, zoom: 1.6 });
    view.setTool('select');
  });
  const seen = () => page.evaluate(() => (window as any).__omnia.view.lastRender.terrainDrawn as number);
  results.push(await run('4,300 mixed, pan close up', () => wheelFrames(page, 'pan')));
  expect(await seen()).toBeGreaterThan(300);
  results.push(await run('4,300 mixed, drag a selection box', () => strokeFrames(page, false)));
  // Everything selected, and all of it dragged. The stroke starts right of the middle, so a block is put there.
  await page.evaluate(() => {
    const { editor, view } = (window as any).__omnia;
    const { x, y } = editor.activeSheet.rooms.find((r: any) => r.id === editor.levelRoomId).level;
    const { rects } = editor.levelContents.find((e: any) => e.type === 'block' && e.rects[0].x > 1200 && e.rects[0].y > 700);
    const r = view.canvas.getBoundingClientRect();
    view.setCamera({ x: x + rects[0].x + 6 - (r.width * 0.85) / 1.6, y: y + rects[0].y + 6 - (r.height * 0.5) / 1.6, zoom: 1.6 });
    editor.setElementSelection(editor.levelIndex.pickable);
  });
  const depth = await page.evaluate(() => (window as any).__omnia.editor.undoDepth);
  results.push(await run('4,300 mixed, move everything', () => strokeFrames(page, false, 90)));
  expect(await seen()).toBeGreaterThan(300);
  expect(await page.evaluate(() => (window as any).__omnia.editor.undoDepth)).toBe(depth + 1);
  results.forEach(check);
});

/** The full level with about 2,900 moving things, 2,000 of them with paths, among its ground. */
test('a level with 4,000 pieces, most of them moving things: pan, drag a stop and move everything smoothly', async ({ page }) => {
  await openStress(page);
  await fillLevel(page);
  const moving = await page.evaluate(() => {
    const { editor, view } = (window as any).__omnia;
    const id = editor.levelRoomId;
    const sheet = editor.doc.sheets[0];
    const rooms = sheet.rooms.map((r: any) => {
      if (r.id !== id) return r;
      const elements = r.level.elements.map((e: any, i: number) => {
        const { x, y } = e.rects?.[0] ?? e.points?.[0] ?? e;
        const stops = (n: number) => [[0, 0], [40, 0], [40, 24], [0, 24]].slice(0, n).map(([a, b]) => ({ x: x + 12 + a!, y: y + b! }));
        if (i % 4 === 0) return { id: e.id, type: 'mover', width: 24, height: i % 8 ? 0 : 8, path: stops(i % 3 ? 2 : 4), ...(i % 3 === 0 && { loop: true }) };
        if (i % 4 === 1) return { id: e.id, type: 'roller', size: 12, path: stops(3) };
        if (i % 8 === 2) return { id: e.id, type: 'trapDoor', x, y, width: 16, hinge: i % 16 === 2 ? 'left' : 'right' };
        if (i % 8 === 6) return { id: e.id, type: 'launchPad', x, y, width: 16, aim: { x: 16, y: -32 } };
        return e;
      });
      return { ...r, level: { ...r.level, elements } };
    });
    editor.replaceDocument({ ...editor.doc, sheets: [{ ...sheet, rooms }] });
    editor.openLevel(id);
    view.setTool('select');
    return editor.levelContents.filter((e: any) => ['mover', 'roller', 'trapDoor', 'launchPad'].includes(e.type)).length;
  });
  expect(moving).toBeGreaterThan(2800);
  await settle(page);
  const run = async (name: string, go: () => Promise<unknown>) => {
    await startFrames(page);
    await go();
    const r = await stopFrames(page);
    report(name, r);
    return r;
  };
  const seen = () => page.evaluate(() => (window as any).__omnia.view.lastRender.terrainDrawn as number);
  const depth = () => page.evaluate(() => (window as any).__omnia.editor.undoDepth as number);
  const results = [await run('4,000 moving, whole level, pan', () => wheelFrames(page, 'pan'))];
  await page.evaluate(() => {
    const { editor, view } = (window as any).__omnia;
    const { x, y } = editor.activeSheet.rooms.find((r: any) => r.id === editor.levelRoomId).parts[0];
    view.setCamera({ x: x + 200, y: y + 200, zoom: 1.6 });
  });
  results.push(await run('4,000 moving, pan close up', () => wheelFrames(page, 'pan')));
  expect(await seen()).toBeGreaterThan(300);
  /** Puts a place in the level under the start of the stroke. */
  const aim = (pick: 'stop' | 'all') =>
    page.evaluate((pick) => {
      const { editor, view } = (window as any).__omnia;
      const { x, y } = editor.activeSheet.rooms.find((r: any) => r.id === editor.levelRoomId).level;
      const e = editor.levelContents.find((e: any) => e.type === 'roller' && e.path[0].x > 1200 && e.path[0].y > 700);
      // The ball itself, off its middle; or its last stop.
      const p = pick === 'stop' ? e.path[2] : { x: e.path[0].x - 4, y: e.path[0].y };
      const r = view.canvas.getBoundingClientRect();
      view.setCamera({ x: x + p.x - (r.width * 0.85) / 1.6, y: y + p.y - (r.height * 0.5) / 1.6, zoom: 1.6 });
      editor.setElementSelection(pick === 'stop' ? [e.id] : editor.levelIndex.pickable);
    }, pick);
  await aim('stop');
  let was = await depth();
  results.push(await run('4,000 moving, drag a stop', () => strokeFrames(page, false, 90)));
  expect(await depth()).toBe(was + 1);
  await aim('all');
  was = await depth();
  results.push(await run('4,000 moving, move everything', () => strokeFrames(page, false, 90)));
  expect(await depth()).toBe(was + 1);
  // Enough to know the camera was on them.
  expect(await seen()).toBeGreaterThan(200);
  results.forEach(check);
});

/** The full level with 900 pieces of markup over it: 300 routes with beats, 300 jumps and 300 callouts. */
test('a level with 4,000 pieces and 900 pieces of markup: pan, slide a beat and move everything smoothly', async ({ page }) => {
  await openStress(page);
  await fillLevel(page);
  const marks = await page.evaluate(() => {
    const { editor, view } = (window as any).__omnia;
    const id = editor.levelRoomId;
    const sheet = editor.doc.sheets[0];
    const rooms = sheet.rooms.map((r: any) => {
      if (r.id !== id) return r;
      const elements = r.level.elements.map((e: any, i: number) => {
        if (i % 4 || i >= 3600) return e;
        const { x, y } = e.rects?.[0] ?? e.points?.[0] ?? e;
        const n = i / 4;
        if (n % 3 === 0) {
          const points = [[0, 0], [60, -20], [120, 10], [180, -10], [240, 0]].map(([a, b], k) => ({ x: x + a!, y: y + b!, ...(k % 4 && { smooth: true }) }));
          return { id: e.id, type: 'route', kind: ['intended', 'secret', 'return'][(n / 3) % 3], name: `Route ${n}`, points, beats: [0.4, 1.3, 2.2, 3.5].map((at, k) => ({ id: `${e.id}-${k}`, at, text: `Beat ${k}` })) };
        }
        if (n % 3 === 1) return { id: e.id, type: 'arc', from: { x, y }, top: { x: x + 24, y: y - 32 }, to: { x: x + 48, y } };
        return { id: e.id, type: 'callout', x, y, to: { x: x + 32, y: y - 24 }, text: `Callout ${n}, with enough to say that it goes on to a second line`, size: 4.8, ...(n % 2 && { idea: true }) };
      });
      return { ...r, level: { ...r.level, elements } };
    });
    editor.replaceDocument({ ...editor.doc, sheets: [{ ...sheet, rooms }] });
    editor.openLevel(id);
    view.setTool('select');
    return editor.levelContents.filter((e: any) => ['route', 'arc', 'callout'].includes(e.type)).length;
  });
  expect(marks).toBe(900);
  await settle(page);
  const run = async (name: string, go: () => Promise<unknown>) => {
    await startFrames(page);
    await go();
    const r = await stopFrames(page);
    report(name, r);
    return r;
  };
  const depth = () => page.evaluate(() => (window as any).__omnia.editor.undoDepth as number);
  const results = [await run('900 markup, whole level, pan', () => wheelFrames(page, 'pan'))];
  await page.evaluate(() => {
    const { editor, view } = (window as any).__omnia;
    const { x, y } = editor.activeSheet.rooms.find((r: any) => r.id === editor.levelRoomId).parts[0];
    view.setCamera({ x: x + 200, y: y + 200, zoom: 1.6 });
  });
  results.push(await run('900 markup, pan close up', () => wheelFrames(page, 'pan')));
  /** Puts a beat of a route under the start of the stroke, or part of its line. */
  const aim = (pick: 'beat' | 'all') =>
    page.evaluate(async (pick) => {
      const path = '/src/model/markup.ts';
      const { beatPlace } = await import(/* @vite-ignore */ path);
      const { editor, view } = (window as any).__omnia;
      const { x, y } = editor.activeSheet.rooms.find((r: any) => r.id === editor.levelRoomId).level;
      const e = editor.levelContents.findLast((e: any) => e.type === 'route' && e.points[0].x > 900 && e.points[0].y > 500);
      const p = pick === 'beat' ? beatPlace(e, e.beats[1]) : beatPlace(e, { at: 1.8 });
      const r = view.canvas.getBoundingClientRect();
      view.setCamera({ x: x + p.x - (r.width * 0.85) / 1.6, y: y + p.y - (r.height * 0.5) / 1.6, zoom: 1.6 });
      editor.setElementSelection(pick === 'beat' ? [e.id] : editor.levelIndex.pickable);
    }, pick);
  await aim('beat');
  let was = await depth();
  results.push(await run('900 markup, slide a beat', () => strokeFrames(page, false, 90)));
  expect(await depth()).toBe(was + 1);
  await aim('all');
  was = await depth();
  results.push(await run('900 markup, move everything', () => strokeFrames(page, false, 90)));
  expect(await depth()).toBe(was + 1);
  results.forEach(check);
});

/** The full level with 300 triggers and 600 wires, some of them right across it. */
test('a level with 4,000 pieces and 600 wires: pan, draw a wire and move everything smoothly', async ({ page }) => {
  await openStress(page);
  await fillLevel(page);
  const wires = await page.evaluate(() => {
    const { editor, view } = (window as any).__omnia;
    const id = editor.levelRoomId;
    const sheet = editor.doc.sheets[0];
    const rooms = sheet.rooms.map((r: any) => {
      if (r.id !== id) return r;
      const old = r.level.elements;
      const placeOf = (e: any) => e.rects?.[0] ?? e.points?.[0] ?? e;
      const elements = old.map((e: any, i: number) => {
        if (i % 4 || i >= 3600) return e;
        const { x, y } = placeOf(e);
        const n = i / 4;
        if (n % 3 === 0) {
          const kind = ['lever', 'plate', 'area'][(n / 3) % 3]!;
          const [width, height] = kind === 'lever' ? [8, 8] : kind === 'plate' ? [16, 2] : [40, 32];
          return { id: e.id, type: 'trigger', kind, x, y, width, height };
        }
        // Two wires for each trigger: to the item after it, and to one much further on.
        if (n % 3 === 1) return { id: e.id, type: 'wire', from: old[i - 4].id, to: old[i + 6].id, text: n % 2 ? 'after 3 seconds' : '' };
        return { id: e.id, type: 'wire', from: old[i - 8].id, to: old[(i + 402) % 3600].id, text: '' };
      });
      // What the wires lead to.
      const targets = new Set(elements.filter((e: any) => e.type === 'wire').map((e: any) => e.to));
      const ready = elements.map((e: any, i: number) => {
        if (!targets.has(e.id)) return e;
        const { x, y } = placeOf(old[i]);
        return i % 3 ? { id: e.id, type: 'item', kind: 'enemy', x, y, size: 8, label: '', givesRequirementId: null, requirementId: null } : { id: e.id, type: 'trapDoor', x, y, width: 16, hinge: 'left' };
      });
      return { ...r, level: { ...r.level, elements: ready } };
    });
    editor.replaceDocument({ ...editor.doc, sheets: [{ ...sheet, rooms }] });
    editor.openLevel(id);
    view.setTool('select');
    return editor.levelIndex.allWires.filter((w: any) => editor.levelIndex.wirePath(w.id) && !editor.levelIndex.wirePath(w.id).loose).length;
  });
  expect(wires).toBe(600);
  await settle(page);
  const run = async (name: string, go: () => Promise<unknown>) => {
    await startFrames(page);
    await go();
    const r = await stopFrames(page);
    report(name, r);
    return r;
  };
  const depth = () => page.evaluate(() => (window as any).__omnia.editor.undoDepth as number);
  const results = [await run('600 wires, whole level, pan', () => wheelFrames(page, 'pan'))];
  await page.evaluate(() => {
    const { editor, view } = (window as any).__omnia;
    const { x, y } = editor.activeSheet.rooms.find((r: any) => r.id === editor.levelRoomId).parts[0];
    view.setCamera({ x: x + 200, y: y + 200, zoom: 1.6 });
  });
  results.push(await run('600 wires, pan close up', () => wheelFrames(page, 'pan')));
  /** Puts a lever well inside the level under the start of the stroke. */
  const aim = (all: boolean) =>
    page.evaluate((all) => {
      const { editor, view } = (window as any).__omnia;
      const { x, y } = editor.activeSheet.rooms.find((r: any) => r.id === editor.levelRoomId).level;
      const e = editor.levelContents.findLast((e: any) => e.type === 'trigger' && e.kind === 'lever' && e.x > 900 && e.y > 500);
      const r = view.canvas.getBoundingClientRect();
      view.setCamera({ x: x + e.x + 4 - (r.width * 0.85) / 1.6, y: y + e.y + 4 - (r.height * 0.5) / 1.6, zoom: 1.6 });
      editor.setElementSelection(all ? editor.levelIndex.pickable : []);
      view.setTool(all ? 'select' : 'logic');
    }, all);
  await aim(false);
  results.push(await run('600 wires, draw a wire', () => strokeFrames(page, false, 90)));
  await aim(true);
  const was = await depth();
  results.push(await run('600 wires, move everything', () => strokeFrames(page, false, 90)));
  expect(await depth()).toBe(was + 1);
  results.forEach(check);
});

/** The full level with 300 named camera zones over it, from small ones to ones that cover most of it. */
test('a level with 4,000 pieces and 300 camera zones: pan, draw a zone and move everything smoothly', async ({ page }) => {
  await openStress(page);
  await fillLevel(page);
  const zones = await page.evaluate(() => {
    const { editor, view } = (window as any).__omnia;
    const id = editor.levelRoomId;
    const sheet = editor.doc.sheets[0];
    const rooms = sheet.rooms.map((r: any) => {
      if (r.id !== id) return r;
      const elements = r.level.elements.map((e: any, i: number) => {
        if (i % 12 || i >= 3600) return e;
        const { x, y } = e.rects?.[0] ?? e.points?.[0] ?? e;
        const n = i / 12;
        const large = n % 10 === 0 ? 6 : 1;
        return { id: e.id, type: 'zone', kind: n % 2 ? 'follow' : 'fixed', name: n % 3 ? `Zone ${n}` : '', x, y, width: 256 * large, height: 144 * large };
      });
      return { ...r, level: { ...r.level, elements } };
    });
    editor.replaceDocument({ ...editor.doc, sheets: [{ ...sheet, rooms }] });
    editor.openLevel(id);
    view.setTool('select');
    return editor.levelContents.filter((e: any) => e.type === 'zone').length;
  });
  expect(zones).toBe(300);
  await settle(page);
  const run = async (name: string, go: () => Promise<unknown>) => {
    await startFrames(page);
    await go();
    const r = await stopFrames(page);
    report(name, r);
    return r;
  };
  const depth = () => page.evaluate(() => (window as any).__omnia.editor.undoDepth as number);
  const results = [await run('300 zones, whole level, pan', () => wheelFrames(page, 'pan'))];
  await page.evaluate(() => {
    const { editor, view } = (window as any).__omnia;
    const { x, y } = editor.activeSheet.rooms.find((r: any) => r.id === editor.levelRoomId).parts[0];
    view.setCamera({ x: x + 200, y: y + 200, zoom: 1.6 });
  });
  results.push(await run('300 zones, pan close up', () => wheelFrames(page, 'pan')));
  /** Puts the tag of a zone, or for drawing a place just off its edge, under the start of the stroke. */
  const aim = (all: boolean) =>
    page.evaluate((all) => {
      const { editor, view } = (window as any).__omnia;
      const { x, y } = editor.activeSheet.rooms.find((r: any) => r.id === editor.levelRoomId).level;
      const e = editor.levelContents.findLast((e: any) => e.type === 'zone' && e.x > 900 && e.y > 500);
      const r = view.canvas.getBoundingClientRect();
      view.setCamera({ x: x + e.x + 6 - (r.width * 0.85) / 1.6, y: y + e.y + 5 - (r.height * 0.5) / 1.6, zoom: 1.6 });
      editor.setElementSelection(all ? editor.levelIndex.pickable : []);
      view.setTool(all ? 'select' : 'camera');
    }, all);
  await aim(false);
  let was = await depth();
  results.push(await run('300 zones, draw a zone', () => strokeFrames(page, false, 90)));
  expect(await depth()).toBe(was + 1);
  await aim(true);
  was = await depth();
  results.push(await run('300 zones, move everything', () => strokeFrames(page, false, 90)));
  expect(await depth()).toBe(was + 1);
  results.forEach(check);
});

/** The full level over three photos of the largest size, one of them in front of the ground. */
test('a level with 4,000 pieces and three trace photos: pan, zoom, move a photo and save smoothly', async ({ page }) => {
  await openStress(page);
  await fillLevel(page);
  await page.evaluate(async () => {
    const { view } = (window as any).__omnia;
    // Pencil-like noise, so the pictures are as large as real photos.
    const c = document.createElement('canvas');
    c.width = 2000;
    c.height = 1500;
    const ctx = c.getContext('2d')!;
    const files: File[] = [];
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = '#e8e4d8';
      ctx.fillRect(0, 0, 2000, 1500);
      for (let n = 0; n < 30000; n++) {
        ctx.fillStyle = `rgba(40,40,60,${((n * 7 + i) % 10) / 20})`;
        ctx.fillRect((n * 7919 + i * 31) % 2000, (n * 104729) % 1500, 3 + (n % 9), 2);
      }
      files.push(new File([await new Promise<Blob>((r) => c.toBlob((b) => r(b!), 'image/png'))], `Page ${i}.png`, { type: 'image/png' }));
    }
    const dt = new DataTransfer();
    for (const f of files) dt.items.add(f);
    const input = document.querySelector('[data-testid=photo-file]') as HTMLInputElement;
    input.files = dt.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    view.setTool('select');
  });
  await page.waitForFunction(() => (window as any).__omnia.editor.doc.pictures.length === 3);
  await page.getByTestId('photo-front').click();
  await settle(page);
  const kb = await page.evaluate(() => (window as any).__omnia.editor.doc.pictures.map((p: any) => Math.round(p.data.length / 1000)));
  console.log(`photos: ${kb.join(', ')} KB`);
  const run = async (name: string, go: () => Promise<unknown>) => {
    await startFrames(page);
    await go();
    const r = await stopFrames(page);
    report(name, r);
    return r;
  };
  const results = [
    await run('3 photos, whole level, pan', () => wheelFrames(page, 'pan')),
    await run('3 photos, zoom', () => wheelFrames(page, 'zoom-sweep')),
  ];
  await page.evaluate(() => {
    const { editor, view } = (window as any).__omnia;
    const { x, y } = editor.activeSheet.rooms.find((r: any) => r.id === editor.levelRoomId).level;
    const e = editor.levelContents.findLast((e: any) => e.type === 'trace');
    const r = view.canvas.getBoundingClientRect();
    view.setCamera({ x: x + e.x + e.width / 2 - (r.width * 0.85) / 1.6, y: y + e.y + e.height / 2 - (r.height * 0.5) / 1.6, zoom: 1.6 });
    editor.setElementSelection([e.id]);
  });
  const depth = () => page.evaluate(() => (window as any).__omnia.editor.undoDepth as number);
  const was = await depth();
  results.push(await run('3 photos, move one', () => strokeFrames(page, false, 90)));
  expect(await depth()).toBe(was + 1);
  results.forEach(check);
  // Writing the world as text happens between frames, so it must fit in a few of them.
  const ms = await page.evaluate(async () => {
    const { autosaver } = (window as any).__omnia;
    await autosaver.flush();
    return autosaver.lastSerializeMs as number;
  });
  console.log(`saving the stress world with 3 photos: ${ms.toFixed(1)} ms of writing`);
  expect(ms).toBeLessThan(120);
});

/** A 300-piece preset held over a full level: its pieces are drawn anew at every step of the drag. */
test('a level with 4,000 pieces: drag a preset of 300 pieces in smoothly', async ({ page }) => {
  await openStress(page);
  await fillLevel(page);
  await page.evaluate(() => {
    const { editor, prefs } = (window as any).__omnia;
    const t = 8;
    const elements = Array.from({ length: 300 }, (_, i) => {
      const [x, y] = [(i % 20) * 3 * t, Math.floor(i / 20) * 3 * t];
      if (i % 3 === 0) return { id: `q${i}`, type: 'platform', x, y, width: 2 * t };
      if (i % 3 === 1) return { id: `q${i}`, type: 'shape', points: [{ x: x + 2 * t, y: y + 2 * t }, { x, y: y + 2 * t }, { x: x + 2 * t, y }] };
      return { id: `q${i}`, type: 'block', rects: [{ x, y, width: 2 * t, height: t }] };
    });
    const { doc, levelRoomId } = editor;
    editor.replaceDocument({ ...doc, levelPresets: [{ id: 'big', name: 'Big', elements, requirements: [] }] });
    editor.openLevel(levelRoomId);
    prefs.set({ presetsOpen: true });
  });
  await page.getByTestId('preset-card').waitFor();
  await settle(page);
  const count = () => page.evaluate(() => (window as any).__omnia.editor.levelContents.length as number);
  const was = await count();
  await startFrames(page);
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const card = document.querySelector('[data-testid=preset-card]')!;
        const b = card.getBoundingClientRect();
        const r = (window as any).__omnia.view.canvas.getBoundingClientRect();
        const send = (target: EventTarget, type: string, clientX: number, clientY: number) => target.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1, button: 0, buttons: 1, clientX, clientY }));
        send(card, 'pointerdown', b.left + 20, b.top + 20);
        let i = 0;
        const step = () => {
          const a = (i / 90) * Math.PI * 2;
          const [x, y] = [r.left + r.width * (0.5 + Math.cos(a) * 0.3), r.top + r.height * (0.5 + Math.sin(a) * 0.3)];
          if (i++ < 90) {
            send(window, 'pointermove', x, y);
            requestAnimationFrame(step);
          } else {
            send(window, 'pointerup', x, y);
            requestAnimationFrame(() => resolve());
          }
        };
        requestAnimationFrame(step);
      }),
  );
  const r = await stopFrames(page);
  report('drag a 300-piece preset', r);
  expect(await count()).toBe(was + 300);
  check(r);
});

for (const curved of [false, true]) {
  test(`playing a level with 4,000 pieces${curved ? ', 1,000 of them curved' : ''}: it starts quickly and runs smoothly`, async ({ page }) => {
    await openStress(page);
    await fillLevel(page);
    await page.evaluate((curved) => {
      const { editor } = (window as any).__omnia;
      const id = editor.levelRoomId;
      const sheet = editor.doc.sheets[0];
      const elements = (list: any[]) => (curved ? list.map((e) => (e.type === 'shape' ? { ...e, points: e.points.map((p: any) => ({ ...p, smooth: true })) } : e)) : list);
      // A large camera view, so that hundreds of pieces are on screen.
      const rooms = sheet.rooms.map((r: any) => (r.id === id ? { ...r, level: { ...r.level, elements: elements(r.level.elements) } } : r));
      const settings = { ...editor.doc.settings, scale: { ...editor.doc.settings.scale, cameraWidth: 128, cameraHeight: 72 } };
      editor.replaceDocument({ ...editor.doc, settings, sheets: [{ ...sheet, rooms }] });
      editor.openLevel(id);
    }, curved);
    await settle(page);
    const ms = await page.evaluate(() => {
      const t0 = performance.now();
      const { play } = (window as any).__omnia.view;
      if (!play.start()) throw new Error('did not start');
      return performance.now() - t0;
    });
    console.log(`starting to play 4,000 pieces: ${ms.toFixed(0)} ms`);
    expect(ms).toBeLessThan(1500);
    await settle(page);
    await startFrames(page);
    await page.keyboard.down('Shift');
    for (let i = 0; i < 6; i++) {
      const way = i % 2 ? 'ArrowLeft' : 'ArrowRight';
      await page.keyboard.down(way);
      await page.keyboard.press('Space', { delay: 200 });
      await page.waitForTimeout(300);
      await page.keyboard.up(way);
    }
    const r = await stopFrames(page);
    report('4,000 pieces, play', r);
    // The simulation runs in the same frame, outside the drawing: the frame intervals cover it.
    const step = await page.evaluate(() => {
      const s = (window as any).__omnia.view.play.session;
      const t0 = performance.now();
      const from = s.ticks;
      for (let now = performance.now() + 1000, i = 0; i < 100; i++) s.advance(now + i * 90);
      return (performance.now() - t0) / (s.ticks - from);
    });
    console.log(`one tick: ${step.toFixed(4)} ms (2 a frame at 60 frames a second)`);
    expect(step).toBeLessThan(1);
    check(r);
  });
}

test('playing a level with 4,000 pieces while a slider of the character is dragged is smooth', async ({ page }) => {
  await openStress(page);
  await fillLevel(page);
  await page.evaluate(() => (window as any).__omnia.view.play.start());
  await page.keyboard.press('k');
  const slider = page.getByTestId('character-runSpeed-slider');
  const box = (await slider.boundingBox())!;
  await page.keyboard.down('Shift');
  await page.keyboard.down('ArrowRight');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await startFrames(page);
  for (let i = 0; i < 120; i++) await page.mouse.move(box.x + box.width * (0.5 + 0.45 * Math.sin(i / 8)), box.y + box.height / 2);
  await page.waitForTimeout(500);
  const r = await stopFrames(page);
  await page.mouse.up();
  report('4,000 pieces, tune while playing', r);
  check(r);
});

test('playing a level with 4,000 pieces with every move on is smooth', async ({ page }) => {
  await openStress(page);
  await fillLevel(page);
  // Half of the ground can be climbed.
  await page.evaluate(() => {
    const { editor, view } = (window as any).__omnia;
    const id = editor.levelRoomId;
    const sheet = editor.doc.sheets[0];
    const rooms = sheet.rooms.map((r: any) => (r.id === id ? { ...r, level: { ...r.level, elements: r.level.elements.map((e: any, i: number) => (e.type !== 'platform' && i % 2 ? { ...e, surface: 'climbable' } : e)) } } : r));
    editor.replaceDocument({ ...editor.doc, sheets: [{ ...sheet, rooms }] });
    editor.openLevel(id);
    view.play.start();
  });
  await page.keyboard.press('k');
  for (const id of ['doubleJump', 'dash', 'glide']) await page.getByTestId(`ability-${id}`).check();
  await page.keyboard.press('k');
  await startFrames(page);
  // Bounces between the walls, dashing, gliding and climbing.
  await page.keyboard.down('c');
  await page.keyboard.down('ArrowUp');
  for (let i = 0; i < 6; i++) {
    const way = i % 2 ? 'ArrowLeft' : 'ArrowRight';
    await page.keyboard.down(way);
    await page.keyboard.press('Space', { delay: 100 });
    await page.keyboard.press('x', { delay: 50 });
    await page.keyboard.press('Space', { delay: 300 });
    await page.keyboard.up(way);
  }
  const r = await stopFrames(page);
  report('4,000 pieces, every move', r);
  check(r);
});

test('swimming in a level with 4,000 pieces, half of them water, is smooth', async ({ page }) => {
  await openStress(page);
  await fillLevel(page);
  // One lake behind everything, so that it swims all the time.
  const ticks = await page.evaluate(() => {
    const { editor, view } = (window as any).__omnia;
    const id = editor.levelRoomId;
    const sheet = editor.doc.sheets[0];
    const lake = { id: 'lake', type: 'block', surface: 'water', flow: 'e', flowSpeed: 4, rects: [{ x: -10000, y: -10000, width: 20000, height: 20000 }] };
    const rooms = sheet.rooms.map((r: any) => (r.id === id ? { ...r, level: { ...r.level, elements: [...r.level.elements.map((e: any, i: number) => (e.type !== 'platform' && i % 2 ? { ...e, surface: 'water' } : e)), lake] } } : r));
    const character = { ...editor.doc.characters[0], infiniteStamina: true, abilities: { ...editor.doc.characters[0].abilities, swimDash: { on: true, requirementId: null } } };
    editor.replaceDocument({ ...editor.doc, characters: [character], play: { ...editor.doc.play, characterId: character.id }, sheets: [{ ...sheet, rooms }] });
    editor.openLevel(id);
    view.play.start();
    return view.play.session.setup.world.wet;
  });
  expect(ticks).toBe(true);
  await startFrames(page);
  let swam = 0;
  for (let i = 0; i < 6; i++) {
    const keys = [i % 2 ? 'ArrowLeft' : 'ArrowRight', i % 3 ? 'ArrowUp' : 'ArrowDown'];
    for (const key of keys) await page.keyboard.down(key);
    await page.waitForTimeout(250);
    await page.keyboard.press('x', { delay: 50 });
    await page.waitForTimeout(200);
    if (await page.evaluate(() => (window as any).__omnia.view.play.session.character.pose === 'swim')) swam++;
    for (const key of keys) await page.keyboard.up(key);
  }
  const r = await stopFrames(page);
  report('4,000 pieces, swimming', r);
  expect(swam).toBeGreaterThan(3);
  check(r);
});

test('playing a level with 4,000 pieces, most of them breaking, crumbling or bouncing, is smooth', async ({ page }) => {
  await openStress(page);
  await fillLevel(page);
  const opened = await page.evaluate(() => {
    const { editor, view } = (window as any).__omnia;
    const id = editor.levelRoomId;
    const sheet = editor.doc.sheets[0];
    const kinds = ['breakable', 'crumbling', 'bumper', 'crumbling'];
    const special = (e: any, i: number) => (e.type === 'platform' ? { ...e, surface: 'crumbling' } : { ...e, surface: kinds[i % 4] });
    const rooms = sheet.rooms.map((r: any) => (r.id === id ? { ...r, level: { ...r.level, elements: r.level.elements.map((e: any, i: number) => (i % 5 ? special(e, i) : e)) } } : r));
    const character = { ...editor.doc.characters[0], weight: 2, breakHeight: 1, infiniteStamina: true, abilities: { ...editor.doc.characters[0].abilities, dash: { on: true, requirementId: null } } };
    editor.replaceDocument({ ...editor.doc, characters: [character], play: { ...editor.doc.play, characterId: character.id }, sheets: [{ ...sheet, rooms }] });
    editor.openLevel(id);
    const from = performance.now();
    view.play.start();
    const took = performance.now() - from;
    // In the thick of it, not on the bare floor of the room.
    const { session } = view.play;
    session.place({ x: 200, y: 60 });
    // Worst case: everything near it shakes and falls, a little at a time all through the run.
    const { world } = session.setup;
    for (const { piece } of world.solid.near(170, 40, 230, 80)) {
      if (!piece || world.changed.has(piece)) continue;
      piece.left = (world.changed.size % 60) / 20;
      world.changed.add(piece);
    }
    return took;
  });
  // Once, as Play is pressed.
  expect(opened).toBeLessThan(1000);
  await startFrames(page);
  let changed = 0;
  for (let i = 0; i < 6; i++) {
    const way = i % 2 ? 'ArrowLeft' : 'ArrowRight';
    await page.keyboard.down(way);
    await page.keyboard.press('x', { delay: 50 });
    await page.keyboard.press('Space', { delay: 200 });
    await page.waitForTimeout(250);
    await page.keyboard.up(way);
    changed = Math.max(changed, await page.evaluate(() => (window as any).__omnia.view.play.session.setup.world.changed.size));
  }
  const r = await stopFrames(page);
  report(`4,000 pieces, special ground (opens in ${Math.round(opened)} ms)`, r);
  expect(changed).toBeGreaterThan(50);
  check(r);
});

test('playing a level with 4,000 pieces, half of them moving, is smooth', async ({ page }) => {
  await openStress(page);
  await fillLevel(page);
  const opened = await page.evaluate(() => {
    const { editor, view } = (window as any).__omnia;
    const id = editor.levelRoomId;
    const sheet = editor.doc.sheets[0];
    const t = 8;
    const moving = (e: any, i: number) => {
      const at = e.rects?.[0] ?? e.points?.[1] ?? e;
      const path = [{ x: at.x + t, y: at.y + t }, { x: at.x + 9 * t, y: at.y + t }, { x: at.x + 9 * t, y: at.y - 5 * t }];
      if (i % 8 === 1) return { id: e.id, type: 'roller', size: 2 * t, path };
      if (i % 8 === 3) return { id: e.id, type: 'trapDoor', x: at.x, y: at.y, width: 3 * t, hinge: 'left' };
      return { id: e.id, type: 'mover', width: 3 * t, height: i % 8 === 5 ? 2 * t : 0, path, loop: true };
    };
    const rooms = sheet.rooms.map((r: any) => (r.id === id ? { ...r, level: { ...r.level, elements: r.level.elements.map((e: any, i: number) => (i % 2 ? moving(e, i) : e)) } } : r));
    editor.replaceDocument({ ...editor.doc, sheets: [{ ...sheet, rooms }] });
    editor.openLevel(id);
    const from = performance.now();
    view.play.start();
    const took = performance.now() - from;
    view.play.session.place({ x: 200, y: 60 });
    return took;
  });
  expect(opened).toBeLessThan(1000);
  await startFrames(page);
  let near = 0;
  for (let i = 0; i < 6; i++) {
    const way = i % 2 ? 'ArrowLeft' : 'ArrowRight';
    await page.keyboard.down(way);
    await page.keyboard.press('Space', { delay: 200 });
    await page.waitForTimeout(300);
    await page.keyboard.up(way);
    near = Math.max(near, await page.evaluate(() => (window as any).__omnia.view.play.session.setup.world.travel.nearMovers.length));
  }
  const r = await stopFrames(page);
  report(`4,000 pieces, half of them moving (opens in ${Math.round(opened)} ms)`, r);
  expect(near).toBeGreaterThan(3);
  check(r);
});

test('playing a level with 4,000 pieces, 400 triggers and 2,800 wires is smooth', async ({ page }) => {
  await openStress(page);
  await fillLevel(page);
  const opened = await page.evaluate(() => {
    const { editor, view } = (window as any).__omnia;
    const id = editor.levelRoomId;
    const sheet = editor.doc.sheets[0];
    const t = 8;
    const movers: string[] = [];
    const triggers: string[] = [];
    const change = (e: any, i: number) => {
      const at = e.rects?.[0] ?? e.points?.[1] ?? e;
      if (i % 10 === 5) {
        triggers.push(e.id);
        const kind = ['plate', 'area', 'lever', 'plate'][triggers.length % 4];
        return { id: e.id, type: 'trigger', kind, x: at.x, y: at.y, width: (kind === 'area' ? 6 : 2) * t, height: (kind === 'area' ? 6 : 0.5) * t };
      }
      if (i % 5 === 1 || i % 10 === 3) {
        movers.push(e.id);
        return { id: e.id, type: 'mover', width: 3 * t, height: i % 2 ? 2 * t : 0, path: [{ x: at.x + t, y: at.y + t }, { x: at.x + 9 * t, y: at.y + t }] };
      }
      return e;
    };
    const rooms = sheet.rooms.map((r: any) => {
      if (r.id !== id) return r;
      const elements = r.level.elements.map(change);
      const wires = Array.from({ length: 1600 }, (_, i) => ({ id: `w${i}`, type: 'wire', from: triggers[i % triggers.length], to: movers[(i * 7) % movers.length], text: '' }));
      // One area over the whole level sets everything going, so blocks press plates on their way too.
      const all = { id: 'all', type: 'trigger', kind: 'area', x: 0, y: 0, width: 400 * t, height: 240 * t };
      const more = movers.map((to, i) => ({ id: `a${i}`, type: 'wire', from: 'all', to, text: '' }));
      return { ...r, level: { ...r.level, elements: [...elements, all, ...wires, ...more] } };
    });
    editor.replaceDocument({ ...editor.doc, sheets: [{ ...sheet, rooms }] });
    editor.openLevel(id);
    const from = performance.now();
    view.play.start();
    const took = performance.now() - from;
    // In a column with an area every 12 tiles, to fall through and run about in.
    view.play.session.place({ x: 182, y: 60 });
    return took;
  });
  expect(opened).toBeLessThan(1000);
  await startFrames(page);
  let [on, going] = [0, 0];
  for (let i = 0; i < 6; i++) {
    const way = i % 2 ? 'ArrowLeft' : 'ArrowRight';
    await page.keyboard.down(way);
    await page.keyboard.press('Space', { delay: 200 });
    await page.keyboard.press('e', { delay: 50 });
    await page.waitForTimeout(250);
    await page.keyboard.up(way);
    const now = await page.evaluate(() => {
      const { signals, travel } = (window as any).__omnia.view.play.session.setup.world;
      return [signals.triggers.filter((t: any) => t.on).length, travel.movers.filter((m: any) => m.on).length];
    });
    [on, going] = [Math.max(on, now[0]!), Math.max(going, now[1]!)];
  }
  const r = await stopFrames(page);
  report(`4,000 pieces, 400 triggers (opens in ${Math.round(opened)} ms, ${on} set off, ${going} going)`, r);
  expect(on).toBeGreaterThan(3);
  expect(going).toBe(1200);
  check(r);
});

test('playing a level with 4,000 pieces and 1,300 wired items is smooth, and saving in it is quick', async ({ page }) => {
  await openStress(page);
  await fillLevel(page);
  const opened = await page.evaluate(() => {
    const { editor, view } = (window as any).__omnia;
    const id = editor.levelRoomId;
    const sheet = editor.doc.sheets[0];
    const t = 8;
    const items: string[] = [];
    const movers: string[] = [];
    const change = (e: any, i: number) => {
      const at = e.rects?.[0] ?? e.points?.[1] ?? e;
      if (i % 3 === 1) {
        items.push(e.id);
        const kind = ['currency', 'save', 'enemy', 'lock', 'key'][items.length % 5];
        return { id: e.id, type: 'item', kind, x: at.x + t, y: at.y + t, size: 3 * t, label: '', givesRequirementId: null, requirementId: null };
      }
      if (i % 6 === 2) {
        movers.push(e.id);
        return { id: e.id, type: 'mover', width: 3 * t, height: 2 * t, path: [{ x: at.x + t, y: at.y + t }, { x: at.x + 9 * t, y: at.y + t }] };
      }
      return e;
    };
    const rooms = sheet.rooms.map((r: any) => {
      if (r.id !== id) return r;
      const elements = r.level.elements.map(change);
      const wires = items.map((from, i) => ({ id: `w${i}`, type: 'wire', from, to: movers[i % movers.length], text: '' }));
      // One pickup as large as the level sets everything going.
      const all = { id: 'all', type: 'item', kind: 'currency', x: 200 * t, y: 120 * t, size: 400 * t, label: '', givesRequirementId: null, requirementId: null };
      const more = movers.map((to, i) => ({ id: `a${i}`, type: 'wire', from: 'all', to, text: '' }));
      return { ...r, level: { ...r.level, elements: [...elements, all, ...wires, ...more] } };
    });
    editor.replaceDocument({ ...editor.doc, sheets: [{ ...sheet, rooms }] });
    editor.openLevel(id);
    const from = performance.now();
    view.play.start();
    const took = performance.now() - from;
    view.play.session.place({ x: 200, y: 60 });
    return took;
  });
  expect(opened).toBeLessThan(1000);
  await startFrames(page);
  let [going, slowest] = [0, 0];
  for (let i = 0; i < 6; i++) {
    const way = i % 2 ? 'ArrowLeft' : 'ArrowRight';
    await page.keyboard.down(way);
    await page.keyboard.press('Space', { delay: 200 });
    await page.waitForTimeout(300);
    await page.keyboard.up(way);
    const now = await page.evaluate(() => {
      const { session } = (window as any).__omnia.view.play;
      const { items, travel } = session.setup.world;
      const from = performance.now();
      session.save(items.list.find((i: any) => i.role === 'save'));
      session.respawn();
      return [travel.movers.filter((m: any) => m.on).length, performance.now() - from];
    });
    [going, slowest] = [Math.max(going, now[0]!), Math.max(slowest, now[1]!)];
  }
  const r = await stopFrames(page);
  report(`4,000 pieces, 1,300 wired items (opens in ${Math.round(opened)} ms, ${going} going, save and respawn ${slowest.toFixed(1)} ms)`, r);
  expect(going).toBeGreaterThan(600);
  // Within one frame.
  expect(slowest).toBeLessThan(16);
  check(r);
});

test('playing a level with 4,000 pieces and 2,600 obstacles is smooth', async ({ page }) => {
  await openStress(page);
  await fillLevel(page);
  const opened = await page.evaluate(() => {
    const { editor, view } = (window as any).__omnia;
    const id = editor.levelRoomId;
    const sheet = editor.doc.sheets[0];
    const t = 8;
    const change = (e: any, i: number) => {
      const at = e.rects?.[0] ?? e.points?.[1] ?? e;
      if (i % 3 === 0) return e;
      // Wind everywhere, and hundreds each of mines, toggle mines and drones.
      if (i % 6 === 1) return { id: e.id, type: 'wind', x: at.x, y: at.y, width: 8 * t, height: 6 * t, way: ['n', 'e', 's', 'w'][i % 4], speed: 4 + (i % 20) };
      if (i % 6 === 2) return { id: e.id, type: 'drone', size: t, path: [{ x: at.x, y: at.y }, { x: at.x + 9 * t, y: at.y }] };
      return { id: e.id, type: 'mine', x: at.x + t, y: at.y + t, size: t, ...(i % 2 && { toggle: true }) };
    };
    const rooms = sheet.rooms.map((r: any) => (r.id === id ? { ...r, level: { ...r.level, elements: r.level.elements.map(change) } } : r));
    editor.replaceDocument({ ...editor.doc, sheets: [{ ...sheet, rooms }] });
    editor.openLevel(id);
    const from = performance.now();
    view.play.start();
    const took = performance.now() - from;
    view.play.session.place({ x: 200, y: 60 });
    return took;
  });
  expect(opened).toBeLessThan(1000);
  await startFrames(page);
  for (let i = 0; i < 6; i++) {
    const way = i % 2 ? 'ArrowLeft' : 'ArrowRight';
    await page.keyboard.down(way);
    await page.keyboard.press('Space', { delay: 200 });
    await page.waitForTimeout(400);
    await page.keyboard.up(way);
  }
  const r = await stopFrames(page);
  const [mines, gusts, drones] = await page.evaluate(() => {
    const { hazards, travel } = (window as any).__omnia.view.play.session.setup.world;
    return [hazards.mines.length, hazards.gusts.length, travel.rollers.length];
  });
  report(`4,000 pieces, ${mines} mines, ${gusts} boxes of wind, ${drones} drones (opens in ${Math.round(opened)} ms)`, r);
  expect(Math.min(mines!, gusts!, drones!)).toBeGreaterThan(600);
  check(r);
});

test('playing a level with 4,000 pieces and 2,000 obstacles that see is smooth', async ({ page }) => {
  await openStress(page);
  await fillLevel(page);
  const opened = await page.evaluate(() => {
    const { editor, view } = (window as any).__omnia;
    const id = editor.levelRoomId;
    const sheet = editor.doc.sheets[0];
    const t = 8;
    const change = (e: any, i: number) => {
      const at = e.rects?.[0] ?? e.points?.[1] ?? e;
      if (i % 2 === 0) return e;
      const type = ['crusher', 'chaser', 'turret'][i % 3];
      return { id: e.id, type, x: at.x + t, y: at.y + t, size: (type === 'crusher' ? 2 : 1) * t, range: 40, ...(type === 'crusher' && { way: ['n', 'e', 's', 'w'][i % 4] }) };
    };
    const rooms = sheet.rooms.map((r: any) => (r.id === id ? { ...r, level: { ...r.level, elements: r.level.elements.map(change) } } : r));
    editor.replaceDocument({ ...editor.doc, sheets: [{ ...sheet, rooms }] });
    editor.openLevel(id);
    const from = performance.now();
    view.play.start();
    const took = performance.now() - from;
    view.play.session.place({ x: 200, y: 60 });
    return took;
  });
  expect(opened).toBeLessThan(1000);
  await startFrames(page);
  let busiest = 0;
  for (let i = 0; i < 6; i++) {
    const way = i % 2 ? 'ArrowLeft' : 'ArrowRight';
    await page.keyboard.down(way);
    await page.keyboard.press('Space', { delay: 200 });
    await page.waitForTimeout(400);
    await page.keyboard.up(way);
    busiest = Math.max(busiest, await page.evaluate(() => {
      const { hunters } = (window as any).__omnia.view.play.session.setup.world;
      return hunters.crushers.filter((c: any) => c.doing !== 'rest').length + hunters.chasers.filter((c: any) => c.doing !== 'rest').length + hunters.turrets.filter((t: any) => t.rocket).length;
    }));
  }
  const r = await stopFrames(page);
  const count = await page.evaluate(() => {
    const { hunters } = (window as any).__omnia.view.play.session.setup.world;
    return hunters.crushers.length + hunters.chasers.length + hunters.turrets.length;
  });
  report(`4,000 pieces, ${count} obstacles that see 40 tiles (opens in ${Math.round(opened)} ms, up to ${busiest} at work)`, r);
  expect(count).toBeGreaterThan(1800);
  expect(busiest).toBeGreaterThan(0);
  check(r);
});

test('editing a level with 2,000 ranges showing is smooth', async ({ page }) => {
  await openStress(page);
  await fillLevel(page);
  await page.evaluate(() => {
    const { editor, view } = (window as any).__omnia;
    const id = editor.levelRoomId;
    const sheet = editor.doc.sheets[0];
    const t = 8;
    const change = (e: any, i: number) => {
      const at = e.rects?.[0] ?? e.points?.[1] ?? e;
      if (i % 2 === 0) return e;
      const type = ['crusher', 'chaser', 'turret'][i % 3];
      return { id: e.id, type, x: at.x + t, y: at.y + t, size: (type === 'crusher' ? 2 : 1) * t, ...(type === 'crusher' && { way: 's' }) };
    };
    const rooms = sheet.rooms.map((r: any) => (r.id === id ? { ...r, level: { ...r.level, elements: r.level.elements.map(change) } } : r));
    editor.replaceDocument({ ...editor.doc, sheets: [{ ...sheet, rooms }] });
    editor.openLevel(id);
    view.canvas.focus();
  });
  const box = (await page.getByTestId('canvas').boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await startFrames(page);
  for (let i = 0; i < 90; i++) {
    await page.mouse.wheel(i % 30 < 15 ? 12 : -12, 6);
    await page.waitForTimeout(16);
  }
  const r = await stopFrames(page);
  report('2,000 ranges while panning', r);
  check(r);
});

/** Turns every tenth piece of the big level into a jump arc of up to 20 tiles across. */
const addArcs = (page: Page) =>
  page.evaluate(() => {
    const { editor, view } = (window as any).__omnia;
    const id = editor.levelRoomId;
    const sheet = editor.doc.sheets[0];
    const t = 8;
    const change = (e: any, i: number) => {
      if (i % 10) return e;
      const { x, y } = e.rects?.[0] ?? e.points?.[1] ?? e;
      const across = (4 + (i % 17)) * t;
      return { id: e.id, type: 'arc', from: { x, y }, top: { x: x + across / 2, y: y - 4 * t }, to: { x: x + across, y } };
    };
    const rooms = sheet.rooms.map((r: any) => (r.id === id ? { ...r, level: { ...r.level, elements: r.level.elements.map(change) } } : r));
    editor.replaceDocument({ ...editor.doc, sheets: [{ ...sheet, rooms }] });
    editor.openLevel(id);
    view.canvas.focus();
    return editor.levelContents.filter((e: any) => e.type === 'arc').length;
  });

test('panning while hundreds of jump arcs are checked is smooth', async ({ page }) => {
  await openStress(page);
  await fillLevel(page);
  const box = (await page.getByTestId('canvas').boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  const arcs = await addArcs(page);
  await startFrames(page);
  for (let i = 0; i < 90; i++) {
    await page.mouse.wheel(i % 30 < 15 ? 12 : -12, 6);
    await page.waitForTimeout(16);
  }
  const busy = await page.evaluate(() => (window as any).__omnia.view.jumps.busy);
  const r = await stopFrames(page);
  report(`${arcs} jump arcs being checked while panning (${busy ? 'still at it' : 'done'})`, r);
  expect(arcs).toBeGreaterThan(300);
  check(r);
});

test('drawing a jump arc with its reach in a big level is smooth', async ({ page }) => {
  await openStress(page);
  await fillLevel(page);
  await addArcs(page);
  await page.keyboard.press('j');
  const box = (await page.getByTestId('canvas').boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await startFrames(page);
  for (let i = 0; i < 90; i++) {
    await page.mouse.move(x + 60 + 40 * Math.sin(i / 8), y - 30 * Math.cos(i / 8));
    await page.waitForTimeout(16);
  }
  const r = await stopFrames(page);
  await page.mouse.up();
  report('drawing a jump arc with its reach', r);
  check(r);
});

test('playing with five long trails behind is smooth', async ({ page }) => {
  await openStress(page);
  await fillLevel(page);
  await page.evaluate(() => {
    const { view } = (window as any).__omnia;
    view.canvas.focus();
    view.play.start();
    const { trail } = view.play.session;
    for (let n = 0; n < 5; n++) {
      for (let i = 0; i < 7200; i++) trail.mark(100 + 60 * Math.sin(i / 90 + n), 60 + 30 * Math.cos(i / 37 + n));
      trail.end({ x: 100, y: 60 });
    }
  });
  await startFrames(page);
  for (const way of ['ArrowRight', 'ArrowLeft', 'ArrowRight']) {
    await page.keyboard.down(way);
    await page.waitForTimeout(500);
    await page.keyboard.up(way);
  }
  const r = await stopFrames(page);
  report('playing with five one-minute trails', r);
  check(r);
});

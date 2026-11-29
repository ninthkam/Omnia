import { expect, test, type Page } from '@playwright/test';
import { cellToPage, drag, drawRoom, hook, openApp, roomRects } from '../support/app';

const depth = (page: Page) => hook(page, (o) => o.editor.undoDepth);
const selection = (page: Page) => hook(page, (o) => [...(o.editor as any).selection] as string[]);
const roomIds = (page: Page) => hook(page, (o) => o.editor.doc.sheets[0].rooms.map((r: any) => r.id) as string[]);
const tool = (page: Page) => hook(page, (o) => (o.view as any).toolId as string);

test.describe('drawing rooms', () => {
  test('one drag draws one snapped room, selected, one undo step; the Room tool stays active', async ({ page }) => {
    const errors = await openApp(page);
    await drawRoom(page, 1, 1, 5, 4);
    expect(await roomRects(page)).toEqual([[1, 1, 4, 3]]);
    expect(await depth(page)).toBe(1);
    expect(await selection(page)).toEqual(await roomIds(page));
    expect(await tool(page)).toBe('room');
    await expect(page.getByTestId('tool-room')).toHaveAttribute('aria-pressed', 'true');
    // A second room straight away.
    await drag(page, await cellToPage(page, 6, 1, 3), await cellToPage(page, 9, 3, 3));
    expect(await roomRects(page)).toHaveLength(2);
    await page.keyboard.press('ControlOrMeta+z');
    expect(await roomRects(page)).toEqual([[1, 1, 4, 3]]);
    expect(await selection(page)).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('a drag smaller than one snap step draws nothing', async ({ page }) => {
    await openApp(page);
    await drawRoom(page, 2, 2, 2.3, 2.3);
    expect(await roomRects(page)).toEqual([]);
    expect(await depth(page)).toBe(0);
  });

  test('Esc cancels a draw; Esc again returns to the Select tool', async ({ page }) => {
    await openApp(page);
    await page.keyboard.press('r');
    const a = await cellToPage(page, 1, 1, 3);
    const b = await cellToPage(page, 5, 5, 3);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 4 });
    await page.keyboard.press('Escape');
    await page.mouse.up();
    expect(await roomRects(page)).toEqual([]);
    await page.keyboard.press('Escape');
    expect(await tool(page)).toBe('select');
  });

  test('shows the size label while drawing', async ({ page }) => {
    await openApp(page);
    await page.keyboard.press('r');
    const a = await cellToPage(page, 1, 1, 3);
    const b = await cellToPage(page, 7, 4, 3);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 4 });
    expect(await hook(page, (o) => (o.view as any).measure?.text)).toBe('6 × 3 cells');
    await page.mouse.up();
    expect(await hook(page, (o) => (o.view as any).measure)).toBeNull();
  });
});

test.describe('selecting, moving and resizing', () => {
  test.beforeEach(async ({ page }) => {
    await openApp(page);
    await drawRoom(page, 1, 1, 4, 3); // A
    await drag(page, await cellToPage(page, 6, 1, 3), await cellToPage(page, 9, 4, 3)); // B
    await page.keyboard.press('v');
  });

  test('click selects, Shift+click adds, click on empty space clears', async ({ page }) => {
    const [a, b] = await roomIds(page);
    let p = await cellToPage(page, 2, 2);
    await page.mouse.click(p.x, p.y);
    expect(await selection(page)).toEqual([a]);
    p = await cellToPage(page, 7, 2);
    await page.keyboard.down('Shift');
    await page.mouse.click(p.x, p.y);
    await page.keyboard.up('Shift');
    expect((await selection(page)).sort()).toEqual([a, b].sort());
    p = await cellToPage(page, 12, 7);
    await page.mouse.click(p.x, p.y);
    expect(await selection(page)).toEqual([]);
    await page.keyboard.press('ControlOrMeta+a');
    expect(await selection(page)).toHaveLength(2);
  });

  test('dragging a room moves it, snapped, as one undo step', async ({ page }) => {
    await drag(page, await cellToPage(page, 2, 2, 5), await cellToPage(page, 4, 5, 9), 12);
    expect((await roomRects(page))[0]).toEqual([3, 4, 3, 2]);
    expect(await depth(page)).toBe(3);
    await page.keyboard.press('ControlOrMeta+z');
    expect((await roomRects(page))[0]).toEqual([1, 1, 3, 2]);
  });

  test('dragging a multi-selection moves all of it', async ({ page }) => {
    await page.keyboard.press('ControlOrMeta+a');
    await drag(page, await cellToPage(page, 2, 2, 5), await cellToPage(page, 2, 6, 5));
    expect(await roomRects(page)).toEqual([
      [1, 5, 3, 2],
      [6, 5, 3, 3],
    ]);
  });

  test('Alt+drag moves a copy and leaves the original', async ({ page }) => {
    const before = await roomIds(page);
    await page.keyboard.down('Alt');
    await drag(page, await cellToPage(page, 2, 2, 5), await cellToPage(page, 2, 5, 5));
    await page.keyboard.up('Alt');
    const rects = await roomRects(page);
    expect(rects).toHaveLength(3);
    expect(rects[0]).toEqual([1, 1, 3, 2]);
    expect(rects[2]).toEqual([1, 4, 3, 2]);
    const sel = await selection(page);
    expect(sel).toHaveLength(1);
    expect(before).not.toContain(sel[0]);
    await page.keyboard.press('ControlOrMeta+z');
    expect(await roomRects(page)).toHaveLength(2);
  });

  test('dragging handles resizes, snapped, with a minimum size', async ({ page }) => {
    const p = await cellToPage(page, 2, 2);
    await page.mouse.click(p.x, p.y);
    // South-east corner from (4,3) to (6,6).
    await drag(page, await cellToPage(page, 4, 3), await cellToPage(page, 6, 6, 4));
    expect((await roomRects(page))[0]).toEqual([1, 1, 5, 5]);
    // West edge far past the east edge stops at one snap step wide.
    await drag(page, await cellToPage(page, 1, 3.5), await cellToPage(page, 12, 3.5));
    expect((await roomRects(page))[0]).toEqual([5, 1, 1, 5]);
    expect(await depth(page)).toBe(4);
    await page.keyboard.press('ControlOrMeta+z');
    await page.keyboard.press('ControlOrMeta+z');
    expect((await roomRects(page))[0]).toEqual([1, 1, 3, 2]);
  });

  test('inspector edits position and size in cells', async ({ page }) => {
    const p = await cellToPage(page, 2, 2);
    await page.mouse.click(p.x, p.y);
    await expect(page.getByTestId('room-name')).toHaveValue('Room 1');
    await page.getByTestId('room-x').fill('10');
    await page.getByTestId('room-x').press('Enter');
    await page.getByTestId('room-w').fill('6');
    await page.getByTestId('room-w').press('Enter');
    expect((await roomRects(page))[0]).toEqual([10, 1, 6, 2]);
  });

  test('arrow keys nudge; holding a key is one undo step', async ({ page }) => {
    const p = await cellToPage(page, 2, 2);
    await page.mouse.click(p.x, p.y);
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Shift+ArrowDown');
    expect((await roomRects(page))[0]).toEqual([2, 2, 3, 2]);
    const d = await depth(page);
    await page.keyboard.down('ArrowRight');
    await page.keyboard.down('ArrowRight'); // repeat
    await page.keyboard.down('ArrowRight'); // repeat
    await page.keyboard.up('ArrowRight');
    expect((await roomRects(page))[0]).toEqual([5, 2, 3, 2]);
    expect(await depth(page)).toBe(d + 1);
  });

  test('Delete removes the selection; undo restores it', async ({ page }) => {
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.press('Backspace');
    expect(await roomRects(page)).toEqual([]);
    await page.keyboard.press('ControlOrMeta+z');
    expect(await roomRects(page)).toHaveLength(2);
  });

  test('Mod+D duplicates one cell down and right', async ({ page }) => {
    const p = await cellToPage(page, 2, 2);
    await page.mouse.click(p.x, p.y);
    await page.keyboard.press('ControlOrMeta+d');
    expect((await roomRects(page))[2]).toEqual([2, 2, 3, 2]);
  });
});

test.describe('clipboard', () => {
  /** Fires the browser's clipboard events the way Mod+C/X/V do, with a shared clipboard. */
  async function clip(page: Page, type: 'copy' | 'cut' | 'paste') {
    await page.evaluate((type) => {
      const w = window as any;
      w.__clip ??= new DataTransfer();
      const dt: DataTransfer = type === 'paste' ? w.__clip : new DataTransfer();
      document.activeElement!.dispatchEvent(new ClipboardEvent(type, { clipboardData: dt, bubbles: true, cancelable: true }));
      if (type !== 'paste') {
        w.__clip = new DataTransfer();
        w.__clip.setData('text/plain', dt.getData('text/plain'));
      }
    }, type);
  }

  test('copy then paste twice cascades one cell each time with new ids', async ({ page }) => {
    await openApp(page);
    await drawRoom(page, 1, 1, 4, 3);
    await clip(page, 'copy');
    const text = await page.evaluate(() => (window as any).__clip.getData('text/plain'));
    expect(JSON.parse(text).format).toBe('omnia-clipboard');
    await clip(page, 'paste');
    await clip(page, 'paste');
    expect(await roomRects(page)).toEqual([
      [1, 1, 3, 2],
      [2, 2, 3, 2],
      [3, 3, 3, 2],
    ]);
    expect(new Set(await roomIds(page)).size).toBe(3);
    expect(await depth(page)).toBe(3);
  });

  test('cut then paste puts the room back where it was', async ({ page }) => {
    await openApp(page);
    await drawRoom(page, 1, 1, 4, 3);
    await clip(page, 'cut');
    expect(await roomRects(page)).toEqual([]);
    await clip(page, 'paste');
    expect(await roomRects(page)).toEqual([[1, 1, 3, 2]]);
  });

  test('pasting text that is not Omnia data does nothing', async ({ page }) => {
    await openApp(page);
    await page.evaluate(() => {
      const dt = new DataTransfer();
      dt.setData('text/plain', 'just some words');
      document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    });
    expect(await roomRects(page)).toEqual([]);
  });
});

test.describe('overlaps', () => {
  test('overlapping rooms are flagged and counted', async ({ page }) => {
    await openApp(page);
    await drawRoom(page, 1, 1, 5, 4);
    await drag(page, await cellToPage(page, 4, 3, 3), await cellToPage(page, 8, 6, 3));
    await expect(page.getByTestId('overlaps')).toHaveText('⚠ 1 overlap');
    expect(await hook(page, (o) => (o.view as any).lastRender.overlapAreasDrawn)).toBe(1);
    // Rooms that only share a wall are not flagged.
    await page.keyboard.press('ControlOrMeta+z');
    await drag(page, await cellToPage(page, 5, 1, 3), await cellToPage(page, 8, 4, 3));
    await expect(page.getByTestId('overlaps')).toHaveCount(0);
  });

  test('with Block, drawing or moving into another room is refused and snaps back', async ({ page }) => {
    await openApp(page);
    await page.getByTestId('overlap-policy').getByText('Block').click();
    await drawRoom(page, 1, 1, 5, 4);
    const d = await depth(page);
    await drag(page, await cellToPage(page, 4, 3, 3), await cellToPage(page, 8, 6, 3));
    expect(await roomRects(page)).toEqual([[1, 1, 4, 3]]);
    expect(await depth(page)).toBe(d);
    await expect(page.getByTestId('notice')).toContainText('Blocked');
    // Draw a separate room, then try to move it onto the first.
    await drag(page, await cellToPage(page, 7, 1, 3), await cellToPage(page, 10, 3, 3));
    await page.keyboard.press('v');
    await drag(page, await cellToPage(page, 8, 2, 5), await cellToPage(page, 5, 2, 5));
    expect((await roomRects(page))[1]).toEqual([7, 1, 3, 2]);
    // Moving it to share a wall with the first room is fine.
    await drag(page, await cellToPage(page, 8, 2, 5), await cellToPage(page, 6, 2, 5));
    expect((await roomRects(page))[1]).toEqual([5, 1, 3, 2]);
  });
});

test('Shift+1 fits all rooms in the window', async ({ page }) => {
  await openApp(page);
  await drawRoom(page, 1, 1, 3, 3);
  await page.keyboard.press('v');
  await page.keyboard.press('ControlOrMeta+a');
  // Move far away, then fit.
  await page.getByTestId('room-x').fill('400');
  await page.getByTestId('room-x').press('Enter');
  await page.mouse.move(700, 450);
  await page.keyboard.press('Shift+Digit1');
  await page.waitForFunction(() => (window as any).__omnia.view.lastRender.roomsDrawn === 1);
  const zoom = await hook(page, (o) => o.view.camera.zoom);
  expect(zoom).toBeGreaterThan(1); // a small room fills the window
});

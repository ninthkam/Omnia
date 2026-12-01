import { expect, test, type Page } from '@playwright/test';
import { TOUR } from '../../src/tutorial/tour';
import { LATEST_WHATS_NEW, WHATS_NEW } from '../../src/tutorial/whatsNew';
import { hook, openApp } from '../support/app';

/** Whether a picture loads and shows something: a blank capture is one flat colour. */
const imageCheck = (page: Page, src: string) =>
  page.evaluate(async (src) => {
    const img = new Image();
    img.src = src;
    await img.decode().catch(() => undefined);
    if (img.naturalWidth === 0) return 'does not load';
    const canvas = document.createElement('canvas');
    canvas.width = 160;
    canvas.height = 90;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    const colours = new Set<number>();
    for (let i = 0; i < data.length; i += 4) colours.add((data[i]! >> 4) | ((data[i + 1]! >> 4) << 4) | ((data[i + 2]! >> 4) << 8));
    return colours.size > 8 ? 'ok' : 'is blank';
  }, src);

test('the tour opens once by itself, steps through chapters, and reopens from the help menu', async ({ page }) => {
  const errors = await openApp(page, { tour: true });
  const tour = page.getByTestId('tour');
  const title = page.getByTestId('tour-slide-title');
  await expect(tour).toBeVisible();
  await expect(title).toHaveText('Welcome to Omnia');
  await expect(page.getByTestId('tour-chapter')).toHaveCount(TOUR.length);

  // Next runs on into the next chapter; the list jumps between chapters.
  for (let i = 1; i < TOUR[0]!.slides.length; i++) await page.getByTestId('tour-next').click();
  await expect(page.getByTestId('tour-next')).toHaveText('Next chapter');
  await page.getByTestId('tour-next').click();
  await expect(title).toHaveText(TOUR[1]!.slides[0]!.title);
  await expect(page.getByTestId('tour-chapter').nth(1)).toHaveAttribute('aria-current', 'true');
  await page.getByTestId('tour-chapter').nth(4).click();
  await expect(title).toHaveText(TOUR[4]!.slides[0]!.title);
  await page.keyboard.press('ArrowLeft');
  await expect(title).toHaveText(TOUR[3]!.slides.at(-1)!.title);

  // Map shortcuts do not fire while the tour is open.
  await page.keyboard.press('r');
  expect(await hook(page, (o: any) => o.view.toolId)).toBe('select');

  await page.keyboard.press('Escape');
  await expect(tour).toBeHidden();
  expect(await hook(page, (o) => (o.prefs.get() as any).tourSeen)).toBe(true);

  // The help menu: the tour, the shortcut table, and What's new.
  await page.getByTestId('help-open').click();
  await page.getByTestId('help-shortcuts').click();
  await expect(tour).toBeVisible();
  await expect(page.getByTestId('shortcut-table')).toBeVisible();
  await expect(page.getByTestId('shortcut-table')).toContainText('Export image');
  await expect(page.getByTestId('tour-next')).toHaveText('Done');
  await page.getByTestId('tour-next').click();
  await expect(tour).toBeHidden();

  await page.getByTestId('help-open').click();
  await page.getByTestId('whats-new-open').click();
  await expect(page.getByTestId('whats-new')).toBeVisible();
  await expect(page.getByTestId('whats-new-slide-title')).toHaveText(LATEST_WHATS_NEW.slides[0]!.title);
  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('whats-new-slide-title')).toHaveText(LATEST_WHATS_NEW.slides[1]!.title);
  await page.getByTestId('whats-new-close').click();
  await expect(page.getByTestId('whats-new')).toBeHidden();
  expect(errors).toEqual([]);
});

test('once seen, the tour and What\'s new stay closed', async ({ page }) => {
  await openApp(page);
  await expect(page.getByTestId('canvas')).toBeVisible();
  await page.waitForTimeout(300);
  await expect(page.getByTestId('tour')).toHaveCount(0);
  await expect(page.getByTestId('whats-new')).toHaveCount(0);
});

test('every picture in the tour and in What\'s new loads and is not blank', async ({ page }) => {
  await openApp(page);
  const images = [...TOUR.flatMap((c) => c.slides), ...WHATS_NEW.flatMap((e) => e.slides)].flatMap((s) => (s.image ? [s.image] : []));
  for (const src of new Set(images)) expect(await imageCheck(page, src), src).toBe('ok');
});

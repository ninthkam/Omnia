import { expect, test, type Page } from '@playwright/test';
import { TOUR } from '../../src/tutorial/tour';
import { LATEST_WHATS_NEW } from '../../src/tutorial/whatsNew';
import { hook, openApp } from '../support/app';

const imageLoads = (page: Page, src: string) =>
  page.evaluate(async (src) => {
    const img = new Image();
    img.src = src;
    await img.decode().catch(() => undefined);
    return img.naturalWidth > 0;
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

test('every picture in the tour and in What\'s new loads', async ({ page }) => {
  await openApp(page);
  const images = [...TOUR.flatMap((c) => c.slides), ...LATEST_WHATS_NEW.slides].flatMap((s) => (s.image ? [s.image] : []));
  for (const src of new Set(images)) expect(await imageLoads(page, src), src).toBe(true);
});

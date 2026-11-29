import { expect, test } from '@playwright/test';
import { WHATS_NEW, LATEST_WHATS_NEW } from '../../src/tutorial/whatsNew';
import { hook, openApp } from '../support/app';

test("What's new opens once on a fresh start, steps through, and reopens from the toolbar", async ({ page }) => {
  const errors = await openApp(page, { whatsNew: true });
  const dialog = page.getByTestId('whats-new');
  const title = page.getByTestId('whats-new-slide-title');
  await expect(dialog).toBeVisible();
  await expect(title).toHaveText(LATEST_WHATS_NEW.slides[0]!.title);

  // Every slide's picture loads.
  for (const slide of LATEST_WHATS_NEW.slides) {
    if (!slide.image) continue;
    const ok = await page.evaluate(async (src) => {
      const img = new Image();
      img.src = src;
      await img.decode().catch(() => undefined);
      return img.naturalWidth > 0;
    }, slide.image);
    expect(ok, slide.image).toBe(true);
  }

  await page.getByTestId('whats-new-next').click();
  await expect(title).toHaveText(LATEST_WHATS_NEW.slides[1]!.title);
  await page.keyboard.press('ArrowRight');
  await expect(title).toHaveText(LATEST_WHATS_NEW.slides[2]!.title);
  await page.keyboard.press('ArrowLeft');
  await expect(title).toHaveText(LATEST_WHATS_NEW.slides[1]!.title);

  // Map shortcuts do not fire while the popup is open.
  await page.keyboard.press('r');
  expect(await hook(page, (o: any) => o.view.toolId)).toBe('select');

  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  expect(await hook(page, (o) => (o.prefs.get() as any).whatsNewSeen)).toBe(LATEST_WHATS_NEW.id);

  await page.getByTestId('whats-new-open').click();
  await expect(dialog).toBeVisible();
  await expect(title).toHaveText(LATEST_WHATS_NEW.slides[0]!.title);
  for (let i = 1; i < LATEST_WHATS_NEW.slides.length; i++) await page.getByTestId('whats-new-next').click();
  await expect(page.getByTestId('whats-new-next')).toHaveText('Done');
  await page.getByTestId('whats-new-next').click();
  await expect(dialog).toBeHidden();
  expect(errors).toEqual([]);
});

test("What's new stays closed once seen", async ({ page }) => {
  await openApp(page);
  await expect(page.getByTestId('canvas')).toBeVisible();
  await expect(page.getByTestId('whats-new')).toHaveCount(0);
  expect(WHATS_NEW.length).toBeGreaterThan(0);
});

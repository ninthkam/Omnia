import { expect, test, type Page } from '@playwright/test';
import { TOUR } from '../../src/tutorial/tour';
import { LATEST_WHATS_NEW, SHOWN_WHATS_NEW, WHATS_NEW } from '../../src/tutorial/whatsNew';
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

test('the open chapter is in sight in the list, also when the list is longer than the popup', async ({ page }) => {
  await openApp(page, { prefs: { whatsNewSeen: WHATS_NEW.at(-2)!.id } });
  await expect(page.getByTestId('whats-new')).toBeVisible();
  const chapters = page.getByTestId('whats-new-chapter');
  await expect(chapters.last()).toHaveAttribute('aria-current', 'true');
  await expect(chapters.last()).toBeInViewport({ ratio: 1 });
  await expect(chapters.first()).not.toBeInViewport();
  // The slide stays where it is, also in a low window.
  for (const height of [900, 700]) {
    await page.setViewportSize({ width: 1280, height });
    await page.reload();
    await expect(chapters.last()).toBeInViewport({ ratio: 1 });
    await expect(page.getByTestId('whats-new-picture')).toBeInViewport({ ratio: 1 });
    await expect(page.getByTestId('whats-new-slide-title')).toBeInViewport({ ratio: 1 });
    await expect(page.getByTestId('whats-new-next')).toBeInViewport({ ratio: 1 });
  }
});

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

test('What\'s new opens by itself once after an update, at the first step not seen, and lists every step', async ({ page }) => {
  const errors = await openApp(page, { prefs: { whatsNewSeen: 'v2-step-1' } });
  const next = WHATS_NEW[WHATS_NEW.findIndex((e) => e.id === 'v2-step-1') + 1]!;
  await expect(page.getByTestId('whats-new')).toBeVisible();
  await expect(page.getByTestId('whats-new-slide-title')).toHaveText(next.slides[0]!.title);
  await expect(page.getByTestId('whats-new-chapter')).toHaveCount(SHOWN_WHATS_NEW.length);
  await page.getByTestId('whats-new-chapter').first().click();
  await expect(page.getByTestId('whats-new-slide-title')).toHaveText(SHOWN_WHATS_NEW[0]!.slides[0]!.title);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('whats-new')).toBeHidden();
  expect(await hook(page, (o) => (o.prefs.get() as any).whatsNewSeen)).toBe(LATEST_WHATS_NEW.id);
  expect(errors).toEqual([]);
});

test('What\'s new waits for the start menu, and someone new gets only the tour', async ({ page }) => {
  await openApp(page, { splash: true, prefs: { whatsNewSeen: null } });
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('start-menu').locator('button').first()).toBeFocused();
  await expect(page.getByTestId('whats-new')).toHaveCount(0);
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('whats-new')).toBeVisible();

  await openApp(page, { tour: true, prefs: { whatsNewSeen: null } });
  await expect(page.getByTestId('tour')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('tour')).toBeHidden();
  await expect(page.getByTestId('whats-new')).toHaveCount(0);
  expect(await hook(page, (o) => (o.prefs.get() as any).whatsNewSeen)).toBe(LATEST_WHATS_NEW.id);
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

test('tour pictures are 16:9, so each fills the slide frame', async ({ page }) => {
  await openApp(page);
  const images = new Set(TOUR.flatMap((c) => c.slides).flatMap((s) => (s.image ? [s.image] : [])));
  for (const src of images) {
    const ratio = await page.evaluate(async (src) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      return img.naturalWidth / img.naturalHeight;
    }, src);
    expect(ratio, src).toBeCloseTo(16 / 9, 1);
  }
});

test('stepping through the tour, every slide shows its own picture once it has loaded', async ({ page }) => {
  await openApp(page, { tour: true });
  const slides = TOUR.flatMap((c) => c.slides);
  for (let i = 0; i < slides.length; i++) {
    const slide = slides[i]!;
    await expect(page.getByTestId('tour-slide-title')).toHaveText(slide.title);
    const picture = page.getByTestId('tour-picture');
    if (slide.image) {
      await expect(picture).toHaveCount(1);
      await expect(picture.locator('img')).toHaveAttribute('src', slide.image);
      await expect(picture).toHaveAttribute('data-state', 'loaded');
      // It fades in, so its opacity is waited for.
      await expect(picture.locator('img')).toHaveCSS('opacity', '1');
      expect(await picture.locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
    } else {
      await expect(picture).toHaveCount(0);
    }
    if (i < slides.length - 1) await page.keyboard.press('ArrowRight');
  }
});

test('a slow picture never leaves the previous slide\'s picture showing; a missing one says so', async ({ page }) => {
  const slides = TOUR.flatMap((c) => c.slides);
  const second = slides.findIndex((s, i) => s.image && slides.slice(0, i).some((p) => p.image));
  const first = slides.findIndex((s) => s.image);
  const slow = slides[second]!.image!;
  let release!: () => void;
  const released = new Promise<void>((r) => (release = r));
  await page.route(`**${slow}`, async (route) => {
    await released;
    await route.continue();
  });
  const third = slides.findIndex((s, i) => i > second && s.image);
  const missing = slides[third]!.image!;
  await page.route(`**${missing}`, (route) => route.abort());
  await openApp(page, { tour: true });
  for (let i = 0; i < first; i++) await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('tour-picture')).toHaveAttribute('data-state', 'loaded');
  for (let i = first; i < second; i++) await page.keyboard.press('ArrowRight');
  // The previous picture is gone; the frame waits, empty, for this one.
  const picture = page.getByTestId('tour-picture');
  await expect(picture.locator('img')).toHaveAttribute('src', slow);
  await expect(picture).toHaveAttribute('data-state', 'loading');
  expect(await picture.locator('img').evaluate((img: HTMLImageElement) => getComputedStyle(img).opacity)).toBe('0');
  release();
  await expect(picture).toHaveAttribute('data-state', 'loaded');
  // A picture that cannot be fetched says so instead of showing nothing.
  for (let i = second; i < third; i++) await page.keyboard.press('ArrowRight');
  await expect(picture).toHaveAttribute('data-state', 'failed');
  await expect(picture).toContainText('could not be loaded');
});

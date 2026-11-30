import { expect, test } from '@playwright/test';
import { openApp } from '../support/app';

test('a warning shows in every tab while Omnia is open in another tab; it can be dismissed', async ({ page, context }) => {
  const errors = await openApp(page);
  await expect(page.getByTestId('other-tab-warning')).toHaveCount(0);

  const second = await context.newPage();
  await second.goto('/');
  await second.waitForFunction(() => (window as any).__omnia?.view);
  await expect(page.getByTestId('other-tab-warning')).toBeVisible();
  await expect(second.getByTestId('other-tab-warning')).toBeVisible();
  await expect(page.getByTestId('other-tab-warning')).toContainText('Omnia is open in another tab');

  // Dismissed in one tab, it stays in the other.
  await page.getByTestId('other-tab-dismiss').click();
  await expect(page.getByTestId('other-tab-warning')).toHaveCount(0);
  await expect(second.getByTestId('other-tab-warning')).toBeVisible();

  // Closing the second tab clears the warning; a new tab brings it back.
  await second.close();
  await expect.poll(() => page.evaluate(() => (window as any).__omnia.presence.otherTabs)).toBe(0);
  const third = await context.newPage();
  await third.goto('/');
  await expect(page.getByTestId('other-tab-warning')).toBeVisible();
  await third.close();
  await expect(page.getByTestId('other-tab-warning')).toHaveCount(0);
  expect(errors).toEqual([]);
});

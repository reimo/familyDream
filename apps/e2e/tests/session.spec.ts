import { expect, test } from '@playwright/test';
import { kidSignIn, watchErrors } from './helpers';

test('an unreachable server does not sign anyone out', async ({ page }) => {
  await kidSignIn(page, 'Leo', '5678');
  await page.route('**/api/**', (r) => r.abort());
  await page.reload();
  await expect(page.getByText("You're still signed in", { exact: false })).toBeVisible();
  await page.unroute('**/api/**');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText('ALL MY MONEY')).toBeVisible();
});

test('an expired access token is renewed once, however many requests need it', async ({ page }) => {
  const errors = watchErrors(page);
  await kidSignIn(page, 'Leo', '5678');
  await page.evaluate(() => localStorage.setItem('fd.access', 'expired'));
  let refreshes = 0;
  page.on('request', (r) => { if (r.url().endsWith('/auth/refresh')) refreshes++; });
  await page.reload();
  await expect(page.getByText('ALL MY MONEY')).toBeVisible();
  // now with several requests in flight at once
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => localStorage.setItem('fd.access', 'expired'));
  await page.goto('/play/save');
  await expect(page.getByText('My savings so far')).toBeVisible();
  expect(refreshes).toBe(2);
  expect(errors).toEqual([]);
});

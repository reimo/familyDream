import { expect, test } from '@playwright/test';
import { button, kidSignIn } from './helpers';

test('a kid sets Save money aside for a goal', async ({ page }) => {
  await kidSignIn(page, 'Mia', '1234');
  await page.goto('/play/save');
  await expect(page.getByText("isn't set aside for a goal yet", { exact: false })).toBeVisible();
  await page.getByRole('button', { name: /^Put money in / }).first().click();
  await page.getByLabel('Put in how much? in dollars').fill('1');
  const saved = page.waitForResponse((r) => r.url().includes('/allocate'));
  await button(page, 'Put it in').click();
  expect((await saved).status()).toBe(200);
  await expect(page.getByLabel('Put in how much? in dollars')).toHaveCount(0);
});

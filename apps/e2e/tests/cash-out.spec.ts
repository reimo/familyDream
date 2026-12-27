import { expect, test } from '@playwright/test';
import { button, enterPin, kidSignIn, parentSignIn, signOut, watchErrors } from './helpers';

test.describe.configure({ mode: 'serial' });

test('a kid needs the family code only the first time, and can ask for cash', async ({ page }) => {
  const errors = watchErrors(page);
  await kidSignIn(page, 'Mia', '1234');
  await signOut(page);

  // second time on this device: straight to "Who's playing?"
  await button(page, "I'm a kid").click();
  await button(page, "I'm Mia").click();
  await enterPin(page, '1234');
  await expect(page.getByText('ALL MY MONEY')).toBeVisible();

  await page.goto('/play/cash');
  await page.getByLabel('How much? in dollars').fill('2');
  await button(page, 'Ask for $2.00').click();
  await expect(page.getByText('Asked for $2.00')).toBeVisible();
  await expect(page.getByText('Waiting for a yes')).toBeVisible();
  expect(errors).toEqual([]);
});

test('the parent approves the cash in the check-in and hands it over', async ({ page }) => {
  await parentSignIn(page);
  await page.goto('/family/checkin');
  await page.getByRole('button', { name: /^Approve .*(cash|2\.00)/i }).first().click();
  await button(page, 'Mark $2.00 for Mia as handed over').click();
  await expect(page.getByText("You don't owe anyone cash", { exact: false })).toBeVisible();
  await button(page, 'We did our check-in').click();
  await expect(page.getByText('Done for this week', { exact: false })).toBeVisible();
});

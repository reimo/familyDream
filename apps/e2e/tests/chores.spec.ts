import { expect, test } from '@playwright/test';
import { button, parentSignIn } from './helpers';

test('a parent edits, pauses and deletes a chore', async ({ page }) => {
  await parentSignIn(page);
  await page.goto('/family/chore');
  await page.getByLabel('Leo').click();
  await page.getByLabel('Chore name').fill('E2E sweep');
  await page.getByLabel('Chore reward in dollars').fill('1.50');
  await button(page, 'Create chore').click();
  await expect(page.getByText('Added “E2E sweep”')).toBeVisible();
  await page.goto('/family/chores');
  await button(page, 'Edit chore E2E sweep').click();
  await page.getByLabel('Chore name').fill('E2E mop');
  await button(page, 'Save chore').click();
  await button(page, 'Pause E2E mop').click();
  await expect(button(page, 'Resume E2E mop')).toBeVisible();
  page.once('dialog', (d) => void d.accept());
  await button(page, 'Delete E2E mop').click();
  await expect(page.getByText('E2E mop')).toHaveCount(0);
});

import { expect, test } from '@playwright/test';
import { button, parentSignIn, watchErrors } from './helpers';

test.describe.configure({ mode: 'serial' });

test('a parent signs in and imports a bank file once', async ({ page }) => {
  const errors = watchErrors(page);
  await parentSignIn(page);
  await page.goto('/real/import');
  await page.getByRole('radio', { name: /Checking/ }).or(page.getByRole('button', { name: /Checking/ })).first().click();
  await page.getByLabel('CSV contents').fill('Date,Description,Amount\n2026-12-20,Corner Bakery E2E,-12.34\n2026-12-21,Bookshop E2E,-20.00');
  await button(page, 'Preview').click();
  await button(page, 'Import 2 transactions').click();
  await button(page, 'Import another file').click();
  await page.getByLabel('CSV contents').fill('Date,Description,Amount\n2026-12-20,Corner Bakery E2E,-12.34');
  await button(page, 'Preview').click();
  await expect(button(page, 'Nothing new to import')).toBeDisabled();
  expect(errors).toEqual([]);
});

test('a transfer between own accounts changes neither income nor spending', async ({ page }) => {
  await parentSignIn(page);
  const figure = (label: string) => page.getByText(new RegExp(`^${label}$`, 'i')).locator('xpath=..').innerText();
  const before = [await figure('Income this month'), await figure('Spending this month')];
  await page.goto('/real/transfer');
  const chips = page.getByLabel(/Checking|Savings/);
  await chips.filter({ hasText: 'Checking' }).first().click();
  await chips.filter({ hasText: 'Savings' }).last().click();
  await page.getByLabel('Amount in dollars').fill('123.45');
  await page.getByLabel('Note').fill('E2E transfer');
  await button(page, 'Record transfer').click();
  await page.goto('/real');
  await expect(page.getByText('E2E transfer').first()).toBeVisible();
  expect([await figure('Income this month'), await figure('Spending this month')]).toEqual(before);
  await page.getByText('E2E transfer').first().click();
  await expect(page.getByText('Part of a transfer', { exact: false })).toBeVisible();
  await expect(button(page, 'Delete both sides')).toBeVisible();
});

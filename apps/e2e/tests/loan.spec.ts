import { expect, test } from '@playwright/test';
import { button, kidSignIn, parentSignIn } from './helpers';

test('a loan goes from request to approval to a payment', async ({ browser }) => {
  const kid = await (await browser.newContext()).newPage();
  const parent = await (await browser.newContext()).newPage();
  await kidSignIn(kid, 'Mia', '1234');
  await kid.goto('/play/borrow');
  await kid.getByLabel('How much do you want to borrow? in dollars').fill('6');
  await kid.getByText('3 months', { exact: true }).click();
  await kid.getByPlaceholder('e.g. New bike').fill('E2E kite');
  await button(kid, 'Ask the Family Bank').click();
  await expect(kid.getByText('Sent to a grown-up for approval')).toBeVisible();

  await parentSignIn(parent);
  await parent.goto('/family/approvals');
  await parent.getByRole('button', { name: /^Approve .*E2E kite/i }).click();
  await expect(parent.getByText('E2E kite')).toHaveCount(0);

  await kid.reload();
  const loan = kid.getByText('E2E kite', { exact: true }).locator('xpath=../..');
  await loan.getByRole('button', { name: /^Pay / }).click();
  await expect(loan.getByText('Payment made', { exact: false })).toBeVisible();
});

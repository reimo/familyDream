import { expect, test } from '@playwright/test';
import { button, kidSignIn, parentSignIn, signOut, watchErrors } from './helpers';

test('a kid buys a reward in the family store', async ({ page }, info) => {
  const errors = watchErrors(page);
  await parentSignIn(page);
  await page.goto('/family/store');
  await page.getByLabel('Reward name').fill('E2E pancakes');
  await page.getByLabel('Reward price in dollars').fill('0.50');
  await button(page, 'Add to store').click();
  await expect(button(page, 'Edit E2E pancakes')).toBeVisible();
  await page.screenshot({ path: info.outputPath('store-parent.png'), fullPage: true });
  await signOut(page);

  await kidSignIn(page, 'Leo', '5678');
  await page.screenshot({ path: info.outputPath('kid-home.png'), fullPage: true });
  await page.goto('/play/store');
  await button(page, 'Ask for E2E pancakes').click();
  await expect(page.getByText('Waiting for a yes').first()).toBeVisible();
  await page.screenshot({ path: info.outputPath('store-kid.png'), fullPage: true });
  await signOut(page);

  await parentSignIn(page);
  await page.goto('/family/checkin');
  await page.getByRole('button', { name: /^Approve .*pancakes/i }).click();
  await button(page, 'Mark 🎁 E2E pancakes for Leo as handed over').click();
  await expect(button(page, 'Mark 🎁 E2E pancakes for Leo as handed over')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('a family in euros picks an allowance day, and its balances add up', async ({ page }, info) => {
  const errors = watchErrors(page);
  await page.goto('/signup');
  await page.getByLabel('Family name').fill('Les Dupont');
  await page.getByText('EUR €', { exact: true }).click();
  await page.getByLabel('Your name').fill('Camille');
  await page.getByLabel('Email', { exact: true }).fill('camille@e2e.test');
  await page.getByLabel('Password', { exact: true }).fill('longenough');
  await page.screenshot({ path: info.outputPath('signup.png'), fullPage: true });
  await button(page, 'Create family').click();
  await expect(page).toHaveURL(/family\/setup/);

  await page.goto('/family');
  await page.getByText('Sat', { exact: true }).click();
  await expect(page.getByText(/Next allowance: Saturday/)).toBeVisible();
  await page.screenshot({ path: info.outputPath('family.png'), fullPage: true });

  await page.goto('/family/store');
  await page.getByLabel('Reward name').fill('Crêpes');
  await page.getByLabel('Reward price in euros').fill('2,50');
  await button(page, 'Add to store').click();
  await expect(page.getByText('€2.50')).toBeVisible();

  await page.goto('/family/settings');
  await button(page, 'Check now').click();
  await expect(page.getByText('Everything adds up', { exact: false })).toBeVisible();
  await page.screenshot({ path: info.outputPath('settings.png'), fullPage: true });
  expect(errors).toEqual([]);
});

test('a parent makes savings interest easy to see', async ({ page }, info) => {
  await parentSignIn(page);
  await page.goto('/family');
  await page.getByText('Mia', { exact: true }).last().click();
  await page.getByText('Easy to see', { exact: true }).click();
  await expect(page.getByText(/\$20\.00 saved earns \$0\.40 every/)).toBeVisible();
  await page.screenshot({ path: info.outputPath('child.png'), fullPage: true });
});

test('a family in yen never sees decimals', async ({ page }, info) => {
  const errors = watchErrors(page);
  await page.goto('/signup');
  await page.getByLabel('Family name').fill('Sato');
  await page.getByText('JPY ¥', { exact: true }).click();
  await page.getByLabel('Your name').fill('Yuki');
  await page.getByLabel('Email', { exact: true }).fill('yuki@e2e.test');
  await page.getByLabel('Password', { exact: true }).fill('longenough');
  await button(page, 'Create family').click();
  await expect(page).toHaveURL(/family\/setup/);

  await page.goto('/family/store');
  await page.getByLabel('Reward name').fill('Ramen');
  await page.getByLabel('Reward price in yen').fill('9.50');
  await button(page, 'Add to store').click();
  await expect(page.getByText('Enter a price like 500')).toBeVisible();
  await page.getByLabel('Reward price in yen').fill('1,200');
  await button(page, 'Add to store').click();
  await expect(page.getByText('¥1,200', { exact: true })).toBeVisible();
  await button(page, 'Edit Ramen').click();
  await expect(page.getByLabel('Reward price in yen')).toHaveValue('1200');

  for (const path of ['/family/store', '/family', '/play', '/play/save', '/play/borrow', '/play/invest', '/real', '/trophies']) {
    await page.goto(path);
    await expect(page.getByText(/¥/).first()).toBeVisible();
    await page.waitForTimeout(400); // charts draw after they have measured themselves
    const text = await page.locator('body').innerText();
    expect(text.match(/¥[\d,]*\.\d+(?!K|M|\d)|\$\d/g), path).toBeNull();
    await page.screenshot({ path: info.outputPath(`yen${path.replaceAll('/', '-')}.png`) });
  }
  expect(errors).toEqual([]);
});

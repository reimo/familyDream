import { expect, type Page } from '@playwright/test';

export const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });

/** fail a test when the page logs an uncaught error */
export function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
}

export async function parentSignIn(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Email', { exact: true }).fill('parent@familydream.test');
  await page.getByLabel('Password', { exact: true }).fill('demo1234');
  await button(page, 'Sign in').click();
  await expect(page.getByText('NET WORTH')).toBeVisible();
}

export async function enterPin(page: Page, pin: string) {
  for (const d of pin) await button(page, d).click();
}

/** the first time on a device: family code, who you are, PIN */
export async function kidSignIn(page: Page, name: string, pin: string) {
  await page.goto('/kid');
  await page.getByLabel('Family code').fill('RIVERA');
  await button(page, 'Next').click();
  await button(page, `I'm ${name}`).click();
  await enterPin(page, pin);
  await expect(page.getByText(`Hi, ${name}`, { exact: false }).first()).toBeVisible();
  await expect(page.getByText('ALL MY MONEY')).toBeVisible();
}

export async function signOut(page: Page) {
  page.once('dialog', (d) => void d.accept());
  await page.goto('/account');
  await button(page, 'Sign out').last().click(); // the first one is in the sidebar
  await expect(button(page, "I'm a parent")).toBeVisible();
}

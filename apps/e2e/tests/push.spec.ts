import { expect, test } from '@playwright/test';

// the small headless browser has no notifications; this is full Chromium, still without a window
test.use({ channel: 'chromium' });

test('a push message shows a notification that opens the right page', async ({ context, page, baseURL }) => {
  await context.grantPermissions(['notifications'], { origin: baseURL });
  await page.goto('/welcome');
  const cdp = await context.newCDPSession(page);
  const registered = new Promise<string>((resolve) => cdp.on('ServiceWorker.workerRegistrationUpdated', (e) => e.registrations[0] && resolve(e.registrations[0].registrationId)));
  await cdp.send('ServiceWorker.enable');
  await page.evaluate(async () => { await navigator.serviceWorker.register('/sw.js'); await navigator.serviceWorker.ready; });
  const registrationId = await registered;
  const shown = () => page.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map((n) => ({ title: n.title, link: n.data.link })));
  // under load the browser sometimes drops a message sent this early; the same tag replaces the notification
  await expect(async () => {
    await cdp.send('ServiceWorker.deliverPushMessage', {
      origin: baseURL!, registrationId,
      data: JSON.stringify({ title: 'Mia needs your OK', body: 'Loan', link: '/family/approvals', tag: 't1' }),
    });
    await expect.poll(shown, { timeout: 1500 }).toEqual([{ title: 'Mia needs your OK', link: '/family/approvals' }]);
  }).toPass({ timeout: 15_000 });
});

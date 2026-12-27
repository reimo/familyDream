/*
 * Push notifications only. It deliberately has no fetch handler and caches nothing: the app always comes from
 * the server, so updates and the Cloudflare Access sign-in page keep working.
 */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let n = {};
  try {
    n = event.data ? event.data.json() : {};
  } catch {
    // browsers expect a notification for every push, so show a plain one
  }
  event.waitUntil(
    self.registration.showNotification(n.title || 'FamilyDream', {
      body: n.body || '',
      tag: n.tag,
      icon: '/icon-192.png',
      data: { link: n.link },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const link = event.notification.data && event.notification.data.link;
  // only ever open our own pages
  let url = new URL('/', self.location.origin);
  try {
    const wanted = new URL(link || '/', self.location.origin);
    if (wanted.origin === self.location.origin) url = wanted;
  } catch {
    // not an address: open the start page
  }
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (open) => {
      for (const client of open) {
        try {
          await client.focus();
          return await client.navigate(url.href);
        } catch {
          // e.g. a window this worker doesn't control; try the next one
        }
      }
      return self.clients.openWindow(url.href);
    }),
  );
});

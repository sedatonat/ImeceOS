/* ImeceOS service worker: shows push notifications (web push) and opens the related page on click.
   No caching; the app always comes fresh from the server. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { title: 'ImeceOS', body: e.data ? e.data.text() : '' }; }
  const title = d.title || 'ImeceOS';
  e.waitUntil(self.registration.showNotification(title, {
    body: d.body || '',
    tag: d.tag || undefined,
    renotify: !!d.tag,
    requireInteraction: !!d.critical,
    data: { url: d.url || '/app/notifications', id: d.id || null },
    lang: 'tr',
    timestamp: Date.now(),
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const d = e.notification.data || {};
  // If there is a notification record, open through the redirect address that marks it as read
  const target = new URL(d.id ? `/app/notifications/open/${d.id}` : d.url || '/app', self.location.origin).href;
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of all) {
      if (new URL(c.url).origin === self.location.origin && 'focus' in c) {
        await c.focus();
        if ('navigate' in c) return c.navigate(target);
        return;
      }
    }
    return self.clients.openWindow(target);
  })());
});

// Tell the server if the browser renews the subscription
self.addEventListener('pushsubscriptionchange', (e) => {
  e.waitUntil((async () => {
    const old = e.oldSubscription;
    const sub = e.newSubscription || (old && await self.registration.pushManager.subscribe(old.options));
    if (!sub) return;
    await fetch('/api/push/refresh', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ old: old && old.endpoint, sub: sub.toJSON() }) });
  })());
});

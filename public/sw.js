/* ImeceOS servis çalışanı: anlık bildirimleri (web push) gösterir, tıklanınca ilgili sayfayı açar.
   Önbellekleme yapmaz; uygulama her zaman sunucudan güncel gelir. */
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
  // Bildirim kaydı varsa okundu işaretleyen yönlendirme adresinden aç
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

// Tarayıcı aboneliği yenilerse sunucuya bildir
self.addEventListener('pushsubscriptionchange', (e) => {
  e.waitUntil((async () => {
    const old = e.oldSubscription;
    const sub = e.newSubscription || (old && await self.registration.pushManager.subscribe(old.options));
    if (!sub) return;
    await fetch('/api/push/refresh', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ old: old && old.endpoint, sub: sub.toJSON() }) });
  })());
});

/* ImeceOS service worker: shows push notifications (web push) and opens the related page on click.
   Only the phone screen (/phone) is kept for use without a connection; it holds no data itself.
   Every other page always comes fresh from the server. */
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

/* ── Phone screen without a connection ── */
const PHONE = 'phone-screen';
const isAsset = (u) => u.origin === self.location.origin && (u.pathname.startsWith('/_next/static/') || u.pathname === '/api/i18n');

// The page asks for this after it has loaded: the page itself and every file it needs are stored together.
self.addEventListener('message', (e) => {
  if (!e.data || e.data.type !== 'keep-phone') return;
  e.waitUntil((async () => {
    const page = await fetch('/phone', { credentials: 'include' });
    if (!page.ok || page.redirected) return;
    const html = await page.clone().text();
    const own = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1].replace(/&amp;/g, '&'));
    const urls = [...new Set([...own, ...(e.data.urls || [])].map((u) => new URL(u, self.location.origin)).filter(isAsset).map((u) => u.href))];
    const cache = await caches.open(PHONE);
    const missing = [];
    for (const u of urls) if (!(await cache.match(u))) missing.push(u);
    await cache.addAll(missing); // all or nothing; the old page stays usable when this fails
    await cache.put('/phone', page);
    for (const r of await cache.keys()) if (new URL(r.url).pathname !== '/phone' && !urls.includes(r.url)) await cache.delete(r);
    if (e.source) e.source.postMessage({ type: 'phone-kept' });
  })().catch(() => {}));
});

self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== self.location.origin) return;
  if (isAsset(u)) return e.respondWith(caches.open(PHONE).then((c) => c.match(e.request.url)).then((r) => r || fetch(e.request)));
  if (e.request.mode !== 'navigate') return;
  if (u.pathname === '/phone') {
    e.respondWith((async () => {
      const kept = await (await caches.open(PHONE)).match('/phone');
      if (!kept) return fetch(e.request);
      // A connection that hangs is as good as none.
      return Promise.race([fetch(e.request), new Promise((_, no) => setTimeout(no, 5000))]).catch(() => kept);
    })());
  } else if (u.pathname === '/app') {
    // The home screen icon opens /app: without a connection go to the phone screen when it is there.
    e.respondWith(fetch(e.request).catch(async (x) => {
      if (await (await caches.open(PHONE)).match('/phone')) return Response.redirect('/phone', 302);
      throw x;
    }));
  }
});

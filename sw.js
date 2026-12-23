// يحفظ التطبيق في الجوال ليفتح فورًا، ويستقبل الإشعارات.
const V = 'beitna-1';
const FILES = ['./', 'styles.css', 'logic.js', 'content.js', 'adhkar.js', 'app.js', 'quran.json', 'manifest.webmanifest', 'icon-192.png', 'icon-180.png', 'fonts/alexandria-arabic.woff2', 'fonts/alexandria-latin.woff2', 'fonts/ethiopic.woff2', 'fonts/quran.woff2'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(V).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x.startsWith('beitna-') && x !== V).map((x) => caches.delete(x)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(caches.open(V).then((c) => c.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreSearch: true })).then((r) => r || fetch(e.request)));
});
self.addEventListener('push', (e) => {
  let d = {}; try { d = e.data.json(); } catch (x) {}
  e.waitUntil(Promise.all([
    self.registration.showNotification(d.t || 'بيتنا', { body: d.b || '', icon: 'icon-192.png', badge: 'icon-192.png', dir: 'auto', data: { v: d.v || '' } }),
    self.clients.matchAll({ type: 'window' }).then((l) => l.forEach((c) => c.postMessage({ sync: 1 })))
  ]));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close(); const v = e.notification.data && e.notification.data.v;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((l) => { if (l[0]) { l[0].postMessage({ sync: 1, view: v }); return l[0].focus(); } return self.clients.openWindow('./?v=' + encodeURIComponent(v || '')); }));
});

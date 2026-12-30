// Aus dem Speicher zuerst: im Gym mit schlechtem Netz startet die App sofort. Neue Versionen lädt sie im Hintergrund.
const C = 'gym-ec95f31009';
const FILES = ['./', 'index.html', 'manifest.json', 'icon-180.png', 'icon-512.png', 'css/app.css', 'css/LeagueGothic.woff2', 'js/app.js', 'js/ui.js', 'js/views.js', 'js/charts.js', 'js/calc.js', 'js/abi.js', 'js/coach.js', 'js/exercises.js', 'js/plan.js', 'js/store.js', 'js/timer.js', 'js/files.js', 'js/fach.js', 'js/match.js'];
self.addEventListener('install', e => e.waitUntil((async () => {
  const old = await caches.has('gym-v1'), c = await caches.open(C);
  await c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))); if (old) await self.skipWaiting();
})()));
self.addEventListener('activate', e => e.waitUntil((async () => { for (const k of await caches.keys()) if (k.startsWith('gym-') && k !== C) await caches.delete(k); await self.clients.claim(); })()));
self.addEventListener('message', e => { if (e.data === 'los') self.skipWaiting(); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url), base = new URL(self.registration.scope);
  if (e.request.method !== 'GET' || u.origin !== base.origin || !u.pathname.startsWith(base.pathname) || u.pathname.endsWith('whoop.html')) return;
  e.respondWith(caches.open(C).then(async c => (await c.match(e.request, { ignoreSearch: true })) || fetch(e.request).catch(async () => (e.request.mode === 'navigate' && await c.match('index.html')) || Response.error())));
});

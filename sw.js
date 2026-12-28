// Офлайн: файлы берутся из кэша. Поменяли файлы приложения - поднимите VERSION.
const VERSION = 'garderob-v33';
const SHELL = ['./', './index.html', './app.css', './manifest.webmanifest', './js/app.js', './js/core.js', './js/image.js', './js/api.js', './js/rack.js', './js/zoom.js', './img/maneken.webp', './img/studio.jpg', './js/store.js', './icons/icon-180.png', './icons/icon-192.png', './icons/icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then(async (keys) => {
    const old = keys.filter((k) => k.startsWith('garderob-') && k !== VERSION);
    await Promise.all(old.map((k) => caches.delete(k)));
    await self.clients.claim();
    // Пришла новая версия: открытая страница перезагружается сама. Не ждём её здесь, иначе она будет ждать нас.
    if (old.length) self.clients.matchAll({ type: 'window' }).then((all) => all.forEach((c) => c.navigate(c.url).catch(() => {})));
  }));
});
self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  e.respondWith(caches.open(VERSION).then((c) => c.match(request, { ignoreSearch: true })).then((hit) => hit || fetch(request)));
});

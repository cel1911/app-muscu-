// Cache hors-ligne. VERSION suit version.json, à augmenter à chaque publication.
const VERSION = 'muscu-v19';
const FILES = ['./', 'index.html', 'style.css', 'data.js', 'gen.js', 'img/ex-img.js', 'rank.js', 'app.js', 'music.js', 'glass.js', 'lens.js', 'maj.js', 'img/bg-top.jpg', 'img/rangs/0.webp', 'img/rangs/1.webp', 'img/rangs/2.webp', 'img/rangs/3.webp', 'img/rangs/4.webp', 'img/rangs/5.webp', 'img/rangs/6.webp', 'img/rangs/7.webp', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
// Réseau d'abord (pour recevoir les mises à jour), cache en secours hors-ligne
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request).then(r => { const copy = r.clone(); caches.open(VERSION).then(c => c.put(e.request, copy)); return r; }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('index.html'))));
});

// Офлайн-режим: Біблія, програма й шрифти зберігаються на пристрої.
// Сторінка — спершу з мережі (щоб приходили оновлення), без інтернету — з кешу.
const CACHE = 'bible-v1';
const CORE = ['./', './ogienko.json', './manifest.webmanifest'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('bible-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

const isFont = (u) => u.hostname === 'fonts.googleapis.com' || u.hostname === 'fonts.gstatic.com';

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const u = new URL(req.url);
  const same = u.origin === location.origin && u.pathname.startsWith(new URL('./', location).pathname);
  if (!same && !isFont(u)) return;                      // Deepgram, Gemini, Apps Script — лише онлайн

  if (req.mode === 'navigate') {                         // сама сторінка: мережа → кеш
    e.respondWith(fetch(req).then((r) => {
      const copy = r.clone(); caches.open(CACHE).then((c) => c.put('./', copy)); return r;
    }).catch(() => caches.match('./', { ignoreSearch: true })));
    return;
  }
  // файли програми, Біблія, шрифти: кеш → мережа (і зберегти)
  e.respondWith(caches.match(req, { ignoreSearch: u.pathname.endsWith('.json') }).then((hit) => hit || fetch(req).then((r) => {
    if (r.ok || r.type === 'opaque') { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
    return r;
  })));
});

// сторінка надсилає список файлів, які вже завантажила, — кешуємо їх одразу (перший візит),
// а старі зібрані файли з попередніх версій прибираємо
self.addEventListener('message', (e) => {
  if (e.data?.type !== 'cache') return;
  const urls = e.data.urls || [];
  e.waitUntil(caches.open(CACHE).then(async (c) => {
    await Promise.all(urls.map((u) => c.match(u).then((hit) => hit || c.add(u).catch(() => {}))));
    const keep = new Set(urls.filter((u) => u.includes('/assets/')));
    if (keep.size) for (const k of await c.keys()) if (k.url.includes('/assets/') && !keep.has(k.url)) c.delete(k);
  }));
});

const CACHE_NAME = 'fvcktherules-v50';
const ASSETS = [
  'index.html',
  'style.css',
  'script.js',
  'journal.js',
  'admin.html',
  'admin.js',
  'admin-kirim.js',
  'admin-sandbox.js',
  'admin-kirim.js',
  'admin.css',
  'manifest.json'
];

// Install Service Worker
self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(ASSETS);
    })
  );
});

// Bersihkan cache versi lama & ambil alih kontrol tab yang sedang terbuka
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.filter((key) => key !== CACHE_NAME && !key.startsWith('coba-')).map((key) => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

// HTML/JS/CSS selalu coba ambil versi terbaru dulu, jatuh ke cache kalau offline
self.addEventListener('fetch', (e) => {
  const isCoreFile = ASSETS.some((asset) => e.request.url.includes(asset));

  if (isCoreFile) {
    e.respondWith(
      fetch(new Request(e.request, { cache: 'no-store' }))
        .then((res) => {
          if (res && res.ok && res.type !== 'opaque') {
            caches.open(CACHE_NAME).then((cache) => cache.put(e.request, res.clone()));
          }
          return res;
        })
        .catch(() => caches.match(e.request))
    );
    return;
  }

  e.respondWith(
    caches.match(e.request).then((res) => {
      return res || fetch(e.request);
    })
  );
});
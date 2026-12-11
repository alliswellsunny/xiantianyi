// 先天易的离线缓存：有网时取最新文件并更新缓存；没网或网太慢时用缓存。
// 记录不经过这里，Mac 上的 /api/ 请求也不缓存。
const CACHE = 'xiantianyi-v1';
const FILES = [
  './',
  'index.html',
  'style.css',
  'engine.js',
  'records.js',
  'history.js',
  'app.js',
  'manifest.webmanifest',
  'icon-192.png',
  'icon-512.png',
  'apple-touch-icon.png',
];
const TIMEOUT_MS = 3000;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(FILES))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin || url.pathname.includes('/api/')) return;

  const network = fetch(req).then(async (res) => {
    if (res.ok) {
      const copy = res.clone();
      const cache = await caches.open(CACHE);
      await cache.put(req, copy);
    }
    return res;
  });
  event.waitUntil(network.catch(() => {}));

  const timeout = new Promise((resolve) => setTimeout(resolve, TIMEOUT_MS, null));
  event.respondWith(
    Promise.race([network.catch(() => null), timeout]).then(async (res) => {
      if (res) return res;
      const cached = await caches.match(req, { ignoreSearch: true });
      return cached || network;
    })
  );
});

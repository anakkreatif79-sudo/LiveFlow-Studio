const CACHE_NAME = 'liveflow-shell-v2.0.9';
const SHELL_FILES = [
  '/', '/index.html', '/styles.css?v=2.0.9', '/app.js?v=2.0.9',
  '/runtime-config.js', '/manifest.webmanifest', '/favicon.svg',
  '/vendor/NoSleep.min.js', '/icons/icon-192.png', '/icons/icon-512.png'
];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME)
    .then(cache => cache.addAll(SHELL_FILES))
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(key => key.startsWith('liveflow-shell-') && key !== CACHE_NAME).map(key => caches.delete(key))))
    .then(() => self.clients.claim()));
});
self.addEventListener('message', event => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
});
self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || request.method !== 'GET') return;
  // Never cache auth, database/API responses, live sockets, or private sound files.
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/socket.io/') || url.pathname.startsWith('/overlay/') || url.pathname === '/health') return;
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).then(response => {
      if (response.ok) caches.open(CACHE_NAME).then(cache => cache.put('/index.html', response.clone()));
      return response;
    }).catch(async () => (await caches.match('/index.html')) || Response.error()));
    return;
  }
  if (SHELL_FILES.some(file => url.pathname + url.search === file || url.pathname === file.split('?')[0])) {
    event.respondWith(caches.match(request).then(cached => cached || fetch(request)));
  }
});

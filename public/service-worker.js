const CACHE_NAME = 'liveflow-shell-v2.2.7';
const SHELL_FILES = [
  '/', '/index.html', '/styles.css?v=2.2.7', '/app.js?v=2.2.7',
  '/runtime-config.js', '/manifest.webmanifest', '/favicon.svg',
  '/vendor/NoSleep.min.js', '/icons/icon-192.png', '/icons/icon-512.png', '/assets/liveflow-alert-tone.wav'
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

async function relayBackgroundAlertToClient(client, payload) {
  return new Promise(resolve => {
    let channel;
    try { channel = new MessageChannel(); } catch { resolve(false); return; }
    let settled = false;
    const finish = handled => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { channel.port1.close(); } catch {}
      resolve(Boolean(handled));
    };
    const timer = setTimeout(() => finish(false), 1350);
    channel.port1.onmessage = message => finish(message.data?.handled === true);
    try {
      client.postMessage({ type: 'LIVEFLOW_BACKGROUND_ALERT', payload }, [channel.port2]);
    } catch {
      finish(false);
    }
  });
}

self.addEventListener('push', event => {
  let payload = {};
  try { payload = event.data ? event.data.json() : {}; } catch { payload = { title: 'LiveFlow LIVE', body: event.data?.text?.() || 'Ada aktivitas LIVE baru.' }; }
  const title = String(payload.title || 'LiveFlow LIVE').slice(0, 100);
  const options = {
    body: String(payload.body || 'Ada aktivitas LIVE baru.').slice(0, 240),
    icon: payload.icon || '/icons/icon-192.png',
    badge: payload.badge || '/icons/icon-192.png',
    tag: payload.eventType === 'comment' ? 'liveflow-comments' : `liveflow-${payload.eventType || 'event'}-${payload.eventId || Date.now()}`,
    renotify: payload.eventType !== 'comment',
    silent: false,
    vibrate: payload.eventType === 'gift' ? [180, 90, 180] : [120, 70, 120],
    timestamp: Date.now(),
    data: { url: payload.url || '/#dashboard', eventType: payload.eventType || 'event' }
  };
  event.waitUntil((async () => {
    // First try the still-open dashboard. If its JavaScript/media pipeline can
    // handle the event, it plays TTS/MP3 and acknowledges; otherwise OS Push is
    // the fallback. This avoids the old hidden-tab audio drop and duplicate alert.
    if (payload.forceNotification !== true) {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of windows) {
        const clientUrl = new URL(client.url);
        if (clientUrl.origin !== self.location.origin || clientUrl.pathname.startsWith('/overlay')) continue;
        const handled = await relayBackgroundAlertToClient(client, payload);
        if (handled) return;
      }
    }
    await self.registration.showNotification(title, options);
  })());
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || '/#dashboard', self.location.origin).href;
  event.waitUntil((async () => {
    const clientsList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of clientsList) {
      if (new URL(client.url).origin === self.location.origin) {
        await client.focus();
        if ('navigate' in client) await client.navigate(target);
        return;
      }
    }
    await self.clients.openWindow(target);
  })());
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

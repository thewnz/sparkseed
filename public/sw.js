const CACHE_NAME = 'sparkseed-mobile-shell-v1';
const SHELL_URLS = [
  './',
  './mobile.html',
  './manifest.webmanifest',
  './brand-mark.png',
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(SHELL_URLS).catch(() => {}))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  // Never intercept non-GET requests (e.g. LLM API POST calls carrying API keys)
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // Only cache same-origin static assets; pass all external API/academic requests straight through
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then(res => {
          if (res.ok) {
            const copy = res.clone();
            void caches.open(CACHE_NAME).then(cache => cache.put('./mobile.html', copy));
          }
          return res;
        })
        .catch(() => caches.match('./mobile.html').then(hit => hit || caches.match('./'))),
    );
    return;
  }

  event.respondWith(
    caches.match(req).then(cached => {
      if (cached) return cached;
      return fetch(req).then(res => {
        if (res.ok && res.type === 'basic') {
          const copy = res.clone();
          void caches.open(CACHE_NAME).then(cache => cache.put(req, copy));
        }
        return res;
      });
    }),
  );
});

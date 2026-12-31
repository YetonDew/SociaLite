self.addEventListener('install', event => event.waitUntil(
  caches.open('pages').then(cache => cache.add('/direct/cached/?blocked')).then(() => self.skipWaiting())
));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', event => {
  if (new URL(event.request.url).pathname === '/reel/cached/') {
    event.respondWith(caches.match('/direct/cached/?blocked'));
  }
});

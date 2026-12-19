const CACHE = "statement-pulse-v2";
self.addEventListener("install", event => event.waitUntil(caches.open(CACHE).then(cache => cache.add("/")).then(() => self.skipWaiting())));
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));
self.addEventListener("fetch", event => {
  if (event.request.method !== "GET") return;
  event.respondWith(caches.match(event.request).then(hit => hit ?? fetch(event.request).then(response => {
    if (new URL(event.request.url).origin === self.location.origin && response.ok) caches.open(CACHE).then(cache => cache.put(event.request, response.clone()));
    return response;
  }).catch(() => caches.match("/"))));
});

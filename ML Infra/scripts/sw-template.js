const PREFIX = 'education-ml-infra:' + self.registration.scope + ':';
const CACHE = PREFIX + '__VERSION__';
const SHELL = __SHELL__;
const scopeURL = new URL(self.registration.scope);
const allowed = new Set(SHELL.map(path => new URL(path, scopeURL).href));
allowed.add(scopeURL.href);

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL)));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(key => key.startsWith(PREFIX) && key !== CACHE).map(key => caches.delete(key))
  )).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || !allowed.has(url.href)) return;
  // One coherent build stays cached; YouTube requests are never intercepted.
  event.respondWith(caches.open(CACHE).then(async cache => {
    const cacheKey = url.href === scopeURL.href ? new URL('index.html', scopeURL).href : request;
    const cached = await cache.match(cacheKey);
    return cached || fetch(request);
  }));
});

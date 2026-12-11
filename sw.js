/* 每次發佈修改 VERSION；只刪除本路徑的詞間快取。 */
const VERSION = '20261210-viewport-debug-16';
const PREFIX = 'cijian-pwa-' + encodeURIComponent(self.registration.scope) + '-';
const CACHE = PREFIX + VERSION;
const ASSETS = ["./", "index.html", "style.css", "mobile.css", "cloud.css", "script.js", "mobile.js", "cloud-config.js", "sync-engine.js", "cloud.js", "vendor/supabase-2.120.0.js", "manifest.webmanifest", "icons/icon-180.png", "icons/icon-192.png", "icons/icon-512.png"];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(ASSETS.map(path => new Request(new URL(path, self.registration.scope), {cache:'reload'})))));
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys=await caches.keys();
    await Promise.all(keys.filter(k=>k.startsWith(PREFIX)&&k!==CACHE).map(k=>caches.delete(k)));
    await self.clients.claim();
  })());
});
self.addEventListener('message', event => {
  if(event.data?.type === 'SKIP_WAITING'){
    event.waitUntil(self.skipWaiting());
  }
});
self.addEventListener('fetch', event => {
  const url=new URL(event.request.url);
  if(event.request.method!=='GET'||url.origin!==self.location.origin||!url.href.startsWith(self.registration.scope))return;
  // Serve one consistent shell version, including after offline navigation with a query.
  if(event.request.mode==='navigate'){
    event.respondWith(caches.open(CACHE).then(async cache => (await cache.match(new URL('index.html',self.registration.scope))) || fetch(event.request)));
    return;
  }
  event.respondWith(caches.open(CACHE).then(async cache => {
    const hit=await cache.match(event.request);if(hit)return hit;
    return fetch(event.request);
  }));
});

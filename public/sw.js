// 오프라인에서도 앱 화면이 열리도록 하는 작은 서비스 워커.
// 화면 파일(같은 주소의 파일)만 저장해 두고, Claude·Google 요청은 건드리지 않는다.
// index.html은 늘 새것을 먼저 받아 보고(업데이트 반영), 인터넷이 없으면 저장해 둔 것을 쓴다.
const CACHE = 'cardboard-v1';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  const isPage = e.request.mode === 'navigate';
  e.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      if (isPage) {
        try {
          const fresh = await fetch(e.request);
          cache.put(e.request, fresh.clone());
          return fresh;
        } catch {
          return (await cache.match(e.request)) || (await cache.match('./')) || Response.error();
        }
      }
      const hit = await cache.match(e.request);
      if (hit) return hit;
      const res = await fetch(e.request);
      if (res.ok) cache.put(e.request, res.clone());
      return res;
    })(),
  );
});

/* 미국주식현황판 · 할인정보 — Service Worker (Network-first)
   평소에는 항상 네트워크에서 최신 파일을 먼저 받아(매일 갱신되는 시황·할인정보가 바로 보이도록)
   오프라인일 때만 캐시로 대신 응답합니다. 캐시 이름의 BUILD 값은 배포 스크립트가 갱신합니다. */
const BUILD = '104e6f5d8cca';
const CACHE = 'dashboard-' + BUILD;
const CORE = [
  './',
  './index.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './icon-512-maskable.png',
  './apple-touch-icon.png',
  './favicon.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all(CORE.map(async (url) => {
      try {
        const res = await fetch(new Request(url, { cache: 'reload' }));
        if (res && res.ok) await cache.put(url, res.clone());
      } catch (e) { /* 개별 파일 실패는 무시하고 설치 계속 */ }
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

function store(cacheName, request, response) {
  if (!response || !response.ok) return Promise.resolve();
  return caches.open(cacheName).then((c) => c.put(request, response.clone())).catch(() => {});
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // 외부 요청은 건드리지 않음

  // 문서(HTML): 네트워크 우선 + 캐시 헤더 무시. 실패하면 마지막으로 받은 index로.
  if (req.mode === 'navigate' || (req.headers.get('accept') || '').includes('text/html')) {
    event.respondWith((async () => {
      try {
        const fresh = await fetch(new Request(req, { cache: 'no-store' }));
        if (fresh && fresh.ok) event.waitUntil(store(CACHE, './index.html', fresh));
        return fresh;
      } catch (e) {
        const cache = await caches.open(CACHE);
        return (await cache.match('./index.html')) || (await cache.match('./')) || Response.error();
      }
    })());
    return;
  }

  // 그 밖의 정적 파일: 네트워크 우선 → 실패 시 캐시
  event.respondWith((async () => {
    try {
      const fresh = await fetch(req);
      if (fresh && fresh.ok) event.waitUntil(store(CACHE, req, fresh));
      return fresh;
    } catch (e) {
      const cache = await caches.open(CACHE);
      const hit = await cache.match(req, { ignoreSearch: true });
      return hit || Response.error();
    }
  })());
});

/* 2027 동료근무달력 — /shift-calendar/ 전용 Service Worker
   network-first: 평소엔 네트워크에서 최신 파일을 먼저 받고,
   오프라인이거나 실패하면 캐시로 응답합니다.
   캐시 이름은 'shift-calendar-' 로 시작하며 /shift-calendar/ 범위만 처리해
   다른 페이지(/, /exam/, /social-exam/)의 캐시와 섞이지 않습니다. */
const CACHE_PREFIX = 'shift-calendar-';
const CACHE_NAME = CACHE_PREFIX + 'v4';
const SCOPE_PATH = new URL('./', self.registration.scope).pathname; // '/shift-calendar/'
const CORE = [
  './',
  './index.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './icon-512-maskable.png',
  './apple-touch-icon.png'
];

/* 설치 시 핵심 파일 미리 받아두기 (일시적 실패는 몇 번 다시 시도) */
async function precache(url, cache, tries) {
  const abs = new URL(url, self.registration.scope).href;
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(new Request(abs, { cache: 'reload' }));
      if (res && res.ok) {
        await cache.put(abs, res.clone());
        return true;
      }
    } catch (e) { /* 재시도 */ }
    await new Promise((r) => setTimeout(r, 400 * (i + 1)));
  }
  return false;
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await Promise.all(CORE.map((url) => precache(url, cache, 3)));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys.filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE_NAME)
          .map((k) => caches.delete(k))
    );
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;          // 외부 요청은 그대로 통과
  if (!url.pathname.startsWith(SCOPE_PATH)) return;         // /shift-calendar/ 범위만 처리

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    try {
      const fresh = await fetch(req);
      if (fresh && fresh.ok) cache.put(req, fresh.clone()).catch(() => {});
      return fresh;
    } catch (e) {
      const hit = await cache.match(req, { ignoreSearch: true });
      if (hit) return hit;
      // 문서 요청(새로 열기)은 index.html로 대체
      if (req.mode === 'navigate') {
        const shell = (await cache.match(new URL('./index.html', self.registration.scope).href))
                   || (await cache.match(new URL('./', self.registration.scope).href));
        if (shell) return shell;
      }
      return new Response('오프라인 상태입니다. 네트워크에 연결한 뒤 다시 열어 주세요.', {
        status: 503,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' }
      });
    }
  })());
});

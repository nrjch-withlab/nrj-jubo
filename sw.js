// 노량진교회 주보 Service Worker (v3)
//
// 동작 원칙
//  - 화면(index.html)·주보 데이터(jubo.json, archive)·manifest: 인터넷 우선, 안 될 때만 저장본
//    → index.html을 바꿔 올리면 다음에 열 때 바로 새 화면이 뜹니다. 버전 번호를 올릴 필요가 없습니다.
//  - 아이콘·글꼴 같은 고정 파일: 저장본 우선, 뒤에서 조용히 갱신
//  - 인터넷이 안 될 때는 마지막으로 본 주보가 그대로 열립니다.

const CACHE_NAME = 'nrj-jubo-v3';

// 처음 설치할 때 미리 저장해 둘 파일 (오프라인 대비)
const PRECACHE = [
  '/',
  '/index.html',
  '/manifest.json',
  '/jubo.json'
];

// ── 설치: 기본 파일 미리 저장 ──
self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(PRECACHE))
      .catch(() => {}) // 일부 파일이 없어도 설치는 계속
  );
  self.skipWaiting();
});

// ── 활성화: 옛 버전 캐시 삭제 ──
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

// ── 요청 처리 ──
self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  const sameOrigin = url.origin === self.location.origin;

  // 1) 화면(HTML 페이지 열기), 주보 데이터, manifest → 인터넷 우선
  const isPage = req.mode === 'navigate'
    || (sameOrigin && (url.pathname === '/' || url.pathname.endsWith('.html')));
  const isData = sameOrigin && (url.pathname.endsWith('.json'));

  if (isPage || isData) {
    event.respondWith(networkFirst(req));
    return;
  }

  // 2) 그 외(아이콘·글꼴·이미지 등) → 저장본 우선, 뒤에서 갱신
  event.respondWith(staleWhileRevalidate(req));
});

// 인터넷 우선: 받아오면 저장본도 갱신, 실패하면 저장본 사용
async function networkFirst(req) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const res = await fetch(req, { cache: 'no-store' });
    if (res && res.ok) cache.put(req, res.clone());
    return res;
  } catch (e) {
    const cached = await cache.match(req, { ignoreSearch: true });
    if (cached) return cached;
    // 페이지 요청인데 저장본도 없으면 index.html로 대체
    if (req.mode === 'navigate') {
      const fallback = await cache.match('/index.html');
      if (fallback) return fallback;
    }
    throw e;
  }
}

// 저장본 우선: 바로 보여주고 뒤에서 새 걸 받아 저장
async function staleWhileRevalidate(req) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(req);
  const fetching = fetch(req)
    .then(res => { if (res && res.ok) cache.put(req, res.clone()); return res; })
    .catch(() => null);
  return cached || (await fetching) || Response.error();
}

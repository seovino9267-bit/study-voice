// 말로 공부 오프라인 캐시 — 화면·라이브러리는 새 판을 먼저 받고(끊기면 저장본). 꾸러미(pack.enc)는 늘 새로 받되 끊기면 저장본.
// 카톡 문답판(11/28~): 칠판 아이콘 한 장·선생님 그림도 처음에 받아 둔다(카드가 뜰 때 끊기지 않게).
const APP = 'sv-app-v18';
const SHELL = ['./', './index.html', './app.js', './manifest.webmanifest', './icon.svg', './icon-192.png', './icon-512.png',
  './art/img/icons.webp', './art/img/icons.json', './art/sprites.json', './art/img/base.webp'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(APP).then(c => Promise.all(SHELL.map(u => c.add(u).catch(() => null)))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== APP).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const u = new URL(req.url);
  if (u.origin !== location.origin) return;
  e.respondWith((async () => {
    const c = await caches.open(APP);
    try {
      // GitHub Pages는 10분 저장(max-age=600)을 붙인다 — 브라우저 저장본을 건너뛰고 서버에 새 판이 있는지 묻는다(11/28 휴대폰이 옛 화면을 붙듦)
      const res = await fetch(req, { cache: 'no-cache' });
      if (res.ok) c.put(u.pathname.endsWith('pack.enc') ? './pack.enc' : req, res.clone());
      return res;
    } catch {
      const key = u.pathname.endsWith('pack.enc') ? './pack.enc' : req;
      return (await c.match(key, { ignoreSearch: true })) || (req.mode === 'navigate' ? await c.match('./index.html') : null) || Response.error();
    }
  })());
});

/* 楊梅高中校歌教學網 — Service Worker（離線快取） */
const VERSION = 'ymhs-song-v2.0.0';
const CORE = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/style.css',
  './css/hall.css',
  './js/data.js',
  './js/i18n.js',
  './js/sound.js',
  './js/app.js',
  './js/hall3d.js',
  './assets/img/ymhs-emblem.png',
  './assets/img/ymhs-emblem.jpg',
  './assets/scores/anthem-score.png',
  './assets/scores/meigang-score.png',
  './assets/scores/anthem-score.pdf',
  './assets/scores/meigang-score.pdf',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon-64.png'
];
const AUDIO = [
  './assets/audio/anthem-mixed.m4a',
  './assets/audio/anthem-male.m4a',
  './assets/audio/anthem-female.m4a',
  './assets/audio/meigang-mixed.m4a',
  './assets/audio/meigang-male.m4a',
  './assets/audio/meigang-female.m4a',
  './assets/audio/meigang-instrumental.m4a'
];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    await cache.addAll(CORE);
    // 音訊檔較大，逐一快取，失敗不影響安裝
    await Promise.all(AUDIO.map(u => cache.add(u).catch(() => {})));
    self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => !k.startsWith(VERSION)).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

/* 音訊的 Range 請求：從快取的完整檔案切出需要的片段 */
async function rangeResponse(request, cached) {
  const range = request.headers.get('range');
  const buf = await cached.arrayBuffer();
  const m = /bytes=(\d*)-(\d*)/.exec(range || '');
  const size = buf.byteLength;
  let start = m && m[1] ? parseInt(m[1], 10) : 0;
  let end = m && m[2] ? parseInt(m[2], 10) : size - 1;
  if (m && !m[1] && m[2]) { start = size - parseInt(m[2], 10); end = size - 1; }
  end = Math.min(end, size - 1);
  return new Response(buf.slice(start, end + 1), {
    status: 206,
    statusText: 'Partial Content',
    headers: {
      'Content-Type': cached.headers.get('Content-Type') || 'audio/mp4',
      'Content-Range': `bytes ${start}-${end}/${size}`,
      'Content-Length': String(end - start + 1),
      'Accept-Ranges': 'bytes'
    }
  });
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Google Fonts：先用快取、背景更新
  if (url.hostname.endsWith('googleapis.com') || url.hostname.endsWith('gstatic.com')) {
    event.respondWith((async () => {
      const cache = await caches.open(VERSION + '-fonts');
      const hit = await cache.match(req);
      const net = fetch(req).then(res => { if (res.ok || res.type === 'opaque') cache.put(req, res.clone()); return res; }).catch(() => hit);
      return hit || net;
    })());
    return;
  }

  // 3D 函式庫（Three.js、GSAP、Tone.js，jsDelivr CDN）：版本固定，快取優先
  if (url.hostname === 'cdn.jsdelivr.net') {
    event.respondWith((async () => {
      const cache = await caches.open(VERSION + '-cdn');
      const hit = await cache.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok || res.type === 'opaque') cache.put(req, res.clone());
      return res;
    })());
    return;
  }

  if (url.origin !== self.location.origin) return;

  // 音訊檔：快取優先，支援 Range
  if (url.pathname.endsWith('.m4a')) {
    event.respondWith((async () => {
      const cache = await caches.open(VERSION);
      const cached = await cache.match(url.pathname.replace(/^.*\/assets\//, './assets/')) || await cache.match(req.url, { ignoreSearch: true });
      if (cached) return req.headers.has('range') ? rangeResponse(req, cached) : cached;
      return fetch(req);
    })());
    return;
  }

  // 頁面：網路優先，離線時使用快取
  if (req.mode === 'navigate') {
    event.respondWith(fetch(req).then(res => {
      const copy = res.clone(); caches.open(VERSION).then(c => c.put('./index.html', copy)); return res;
    }).catch(() => caches.match('./index.html')));
    return;
  }

  // 其他靜態資源：快取優先、背景更新
  event.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const hit = await cache.match(req, { ignoreSearch: true });
    const net = fetch(req).then(res => { if (res.ok) cache.put(req, res.clone()); return res; }).catch(() => hit);
    return hit || net;
  })());
});

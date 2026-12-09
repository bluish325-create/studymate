/* ==========================================================================
   IB StudyMate — Offline Support Service Worker
   Caches core static app shell while bypassing Gemini API traffic completely
   ========================================================================== */

const CACHE_NAME = 'ib-studymate-static-v16';

const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './icons/icon-192.svg',
  './icons/icon-512.svg',
  './css/variables.css?v=16',
  './css/layout.css?v=16',
  './css/components.css?v=16',
  './js/storage.js?v=16',
  './js/markdown.js?v=16',
  './js/gemini.js?v=16',
  './js/sampleData.js?v=16',
  './js/guide.js?v=16',
  './js/genStrategy.js?v=16',
  './js/iaea.js?v=16',
  './js/translator.js?v=16',
  './js/feedback.js?v=16',
  './js/app.js?v=16',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(CORE_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((oldKey) => caches.delete(oldKey))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;

  // Never intercept non-GET requests (POST uploads, Gemini generateContent, etc.)
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // Strictly bypass Google Gemini API & Firebase Realtime DB (always go directly to network)
  if (
    url.hostname === 'generativelanguage.googleapis.com' ||
    url.hostname.endsWith('.firebaseio.com') ||
    url.hostname.endsWith('.firebasedatabase.app')
  ) {
    return;
  }

  // Same-origin core app files: Network-First with Cache Fallback
  // Ensures latest updates load immediately when online & app still opens offline
  if (url.origin === self.location.origin) {
    event.respondWith(
      fetch(req)
        .then((networkRes) => {
          if (networkRes && networkRes.ok) {
            const copy = networkRes.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return networkRes;
        })
        .catch(() =>
          caches.match(req).then((cached) => {
            if (cached) return cached;
            if (req.mode === 'navigate') {
              return caches.match('./index.html');
            }
            return new Response('오프라인 상태입니다.', {
              status: 503,
              statusText: 'Offline',
              headers: { 'Content-Type': 'text/plain; charset=utf-8' },
            });
          })
        )
    );
    return;
  }

  // External CDN assets (KaTeX, Marked, DOMPurify, Pretendard, pdf.js): Cache-First with Network Fallback
  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req)
        .then((networkRes) => {
          if (networkRes && (networkRes.ok || networkRes.type === 'opaque')) {
            const copy = networkRes.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return networkRes;
        })
        .catch(() => cached);
    })
  );
});

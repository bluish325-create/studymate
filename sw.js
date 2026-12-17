/* ==========================================================================
   IB StudyMate — Offline Support Service Worker
   Caches core static app shell while bypassing Gemini API traffic completely
   ========================================================================== */

const CACHE_NAME = 'ib-studymate-static-v41';

const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './icons/icon-192.svg',
  './icons/icon-512.svg',
  './css/variables.css?v=41',
  './css/layout.css?v=41',
  './css/components.css?v=41',
  './js/storage.js?v=41',
  './js/markdown.js?v=41',
  './js/gemini.js?v=41',
  './js/sampleData.js?v=41',
  './js/guide.js?v=41',
  './js/genStrategy.js?v=41',
  './js/iaea.js?v=41',
  './js/translator.js?v=41',
  './js/fsrs.js?v=41',
  './js/autoReview.js?v=41',
  './js/sciCalc.js?v=41',
  './js/feedback.js?v=41',
  './js/app.js?v=41',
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

// ==========================================================================
// Ebbinghaus Local Review Notification Scheduler (Zero Server Push)
// ==========================================================================
const swScheduledTimers = new Map();
let swNotificationsBlocked = false;

function clearAllSwReviewTimers() {
  swScheduledTimers.forEach((tid) => clearTimeout(tid));
  swScheduledTimers.clear();
}

self.addEventListener('message', (event) => {
  const msg = event.data;
  if (!msg || !msg.type) return;

  if (msg.type === 'SET_NOTIFICATION_BLOCKED') {
    swNotificationsBlocked = Boolean(msg.blocked);
    if (swNotificationsBlocked) {
      clearAllSwReviewTimers();
    }
    return;
  }

  if (msg.type === 'CANCEL_ALL_AUTO_REVIEW') {
    clearAllSwReviewTimers();
    return;
  }

  if (msg.type === 'SHOW_AUTO_REVIEW_NOW') {
    if (swNotificationsBlocked) return;
    event.waitUntil(
      self.registration.showNotification(msg.title || '🧠 에빙하우스 복습 알림', {
        body: msg.body || '지금 복습할 시간입니다.',
        icon: './icons/icon-192.svg',
        badge: './icons/icon-192.svg',
        tag: msg.tag || 'studymate-review',
        renotify: true,
        data: msg.data || {},
      })
    );
    return;
  }

  if (msg.type === 'SCHEDULE_AUTO_REVIEW_BATCH' && Array.isArray(msg.notifications)) {
    clearAllSwReviewTimers();
    if (swNotificationsBlocked) return;
    msg.notifications.forEach((item) => {
      const delayMs = Math.max(1000, Math.min(2147483647, Number(item.delayMs) || 1000));
      const tid = setTimeout(() => {
        swScheduledTimers.delete(item.itemId);
        if (swNotificationsBlocked) return;
        self.registration.showNotification(item.title || '🧠 에빙하우스 복습 알림', {
          body: msg.body || item.body || '지금 복습할 시간입니다.',
          icon: './icons/icon-192.svg',
          badge: './icons/icon-192.svg',
          tag: item.tag || `studymate-review-${item.itemId}`,
          renotify: true,
          data: item.data || { itemId: item.itemId, stageIndex: item.stageIndex },
        });
      }, delayMs);
      swScheduledTimers.set(item.itemId, tid);
    });
  }
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const itemId = data.itemId || '';
  const stageIndex = data.stageIndex != null ? data.stageIndex : 0;
  const targetUrl = itemId
    ? `./?reviewItemId=${encodeURIComponent(itemId)}&stageIndex=${encodeURIComponent(stageIndex)}`
    : './';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.focus();
          client.postMessage({ type: 'AUTO_REVIEW_CLICK', itemId, stageIndex });
          return;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});

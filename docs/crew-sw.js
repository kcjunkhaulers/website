/* KCJH crew app service worker (2026-12-22). Registered with scope /crew-portal, so it controls only the crew page.
 * Caches ONLY the static app files listed below (no API answers, no customer or crew data, nothing cross-origin).
 * Shows job alerts sent through Firebase Cloud Messaging; a tap opens only this site's crew page. */
'use strict';
var CACHE = 'kcjh-crew-v6';
var SHELL = ['crew-portal.html', 'css/base.css?v=1', 'css/crew-app.css?v=14', 'js/config.js?v=10', 'js/prices.js?v=4', 'js/crew-onboard.js?v=7',
  'js/crew-push-config.js?v=1', 'js/crew-push.js?v=1', 'js/crew-stepup.js?v=3', 'js/crew-app.js?v=27',
  'img/logo-kc-junk-haulers-wide.webp', 'favicon.png', 'img/app/crew-192.png?v=2', 'fonts/fraunces-latin.woff2', 'fonts/inter-latin.woff2'];
var ORIGIN = self.location.origin;
var KEYS = SHELL.map(function (p) { var u = new URL(p, self.location.href); return u.pathname + u.search; });
var PAGE = new URL('crew-portal.html', self.location.href).pathname;

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) {
    return Promise.all(SHELL.map(function (p) { return c.add(new Request(p, { cache: 'reload' })).catch(function () {}); }));
  }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k.indexOf('kcjh-crew-') === 0 && k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var req = e.request; if (req.method !== 'GET') return;
  var u = new URL(req.url); if (u.origin !== ORIGIN) return;           // Apps Script, Firebase, maps: never touched
  if (req.mode === 'navigate') {
    if (u.pathname !== PAGE && u.pathname !== '/crew-portal') return;
    // The page itself: network first (updates show at once), the cached copy only when offline.
    e.respondWith(fetch(req).catch(function () { return caches.match(PAGE, { ignoreSearch: true }); }));
    return;
  }
  if (KEYS.indexOf(u.pathname + u.search) < 0) return;               // only the listed static files
  e.respondWith(caches.match(req).then(function (hit) {
    return hit || fetch(req).then(function (r) {
      if (r && r.ok && r.type === 'basic') { var c2 = r.clone(); caches.open(CACHE).then(function (c) { c.put(req, c2); }); }
      return r;
    });
  }));
});

/* Job alerts. The backend sends data-only FCM messages: { kind, job, title, body } with no customer info. */
function clip(s, n) { s = String(s == null ? '' : s).replace(/[\u0000-\u001f]/g, ' '); return s.length > n ? s.slice(0, n - 1) + '…' : s; }
function jobId(v) { return typeof v === 'string' && /^[A-Za-z0-9-]{1,40}$/.test(v) ? v : ''; }
self.addEventListener('push', function (e) {
  var p = {}; try { p = e.data ? e.data.json() : {}; } catch (x) { p = {}; }
  var d = (p && p.data) || {}, n = (p && p.notification) || {};
  var id = jobId(d.job);
  var title = clip(d.title || n.title || 'New KCJH job', 80), body = clip(d.body || n.body || 'Tap to see open jobs.', 200);
  e.waitUntil(Promise.all([
    self.registration.showNotification(title, { body: body, icon: 'img/app/crew-192.png?v=2', badge: 'img/app/crew-192.png?v=2', tag: id ? 'job-' + id : 'kcjh-crew', data: { job: id } }),
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (cs) { cs.forEach(function (c) { if (new URL(c.url).origin === ORIGIN) c.postMessage({ kcjhPush: 1 }); }); })
  ]));
});
self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  var id = jobId(e.notification.data && e.notification.data.job);
  var target = new URL('crew-portal.html' + (id ? '#job=' + id : ''), self.location.href);
  if (target.origin !== ORIGIN) return;                                  // same-origin only, always
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (cs) {
    for (var i = 0; i < cs.length; i++) {
      var cu = new URL(cs[i].url);
      if (cu.origin === ORIGIN && (cu.pathname === PAGE || cu.pathname === '/crew-portal') && 'focus' in cs[i]) { cs[i].postMessage({ kcjhJob: id }); return cs[i].focus(); }
    }
    return self.clients.openWindow(target.href);
  }));
});

/* KCJH crew app (2026-12-22): installable crew page + phone job alerts (Firebase Cloud Messaging, web push).
 * window.KCJH_PUSH: init(), state(), enable(api), off(api), refresh(api), standalone, ios, canInstall(), install().
 * The Firebase SDK (pinned 13.5.1, copied into js/vendor/, same origin) loads only when alerts are turned on or refreshed.
 * The service worker (crew-sw.js) only controls the crew page, caches only the static app files and shows the alerts. */
(function () {
  'use strict';
  var CFG = window.KCJH_PUSH_CFG || {}, FB = CFG.firebase || {};
  var VENDOR = ['js/vendor/firebase-app-compat.js?v=13.5.1', 'js/vendor/firebase-messaging-compat.js?v=13.5.1'];
  var ON = 'kcjh_push_on', TOK = 'kcjh_push_tok', AT = 'kcjh_push_at';
  var standalone = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
  var ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var android = /Android/i.test(navigator.userAgent);
  var REG = null, DEFER = null, listeners = [];
  function configured() { return !!(FB.apiKey && FB.appId && FB.messagingSenderId && CFG.vapidKey && !/^FIREBASE_CONFIG|^VAPID_KEY$/.test(FB.apiKey + '|' + FB.appId + '|' + FB.messagingSenderId) && CFG.vapidKey !== 'VAPID_KEY'); }
  function supported() { return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && window.isSecureContext; }
  function platform() { return ios ? 'ios' : android ? 'android' : /Mobi/i.test(navigator.userAgent) ? 'other' : 'desktop'; }
  function store(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} }
  function read(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  // Service worker: scope = the crew page only (/crew-portal...). Registered on every visit so the app opens offline too.
  function sw() {
    if (REG) return Promise.resolve(REG);
    if (!('serviceWorker' in navigator)) return Promise.reject(new Error('nosw'));
    return navigator.serviceWorker.register('crew-sw.js?v=1', { scope: './crew-portal' }).then(function (r) { REG = r; return r; });
  }
  function active(reg) {
    if (reg.active) return Promise.resolve(reg);
    return new Promise(function (res) { var w = reg.installing || reg.waiting; if (!w) return res(reg); w.addEventListener('statechange', function () { if (w.state === 'activated') res(reg); }); });
  }
  function script(src) { return new Promise(function (res, rej) { var s = document.createElement('script'); s.src = src; s.async = false; s.onload = res; s.onerror = function () { rej(new Error('load')); }; document.head.appendChild(s); }); }
  function sdk() {
    if (window.firebase && window.firebase.messaging) return Promise.resolve(window.firebase);
    return script(VENDOR[0]).then(function () { return script(VENDOR[1]); }).then(function () { return window.firebase; });
  }
  function token() {
    return Promise.all([sdk(), sw().then(active)]).then(function (x) {
      var fb = x[0], reg = x[1];
      if (!fb.apps.length) fb.initializeApp(FB);
      return fb.messaging().getToken({ vapidKey: CFG.vapidKey, serviceWorkerRegistration: reg });
    });
  }
  function state() {
    if (!configured()) return 'soon';
    if (ios && !standalone) return 'install';      // iPhone: alerts only work from the home screen app
    if (!supported()) return 'unsupported';
    if (Notification.permission === 'denied') return 'denied';
    if (Notification.permission === 'granted' && read(ON) === '1') return 'on';
    return 'off';
  }
  function register(api, t) {
    return api({ type: 'crew_push_reg', token: t, platform: platform() }).then(function (r) {
      if (r && r.ok) { store(ON, '1'); store(TOK, t); store(AT, String(Date.now())); }
      return r;
    });
  }
  // Call straight from a tap: iPhone only asks for permission inside a user gesture.
  function enable(api) {
    if (state() === 'soon' || state() === 'install' || state() === 'unsupported') return Promise.resolve({ ok: false, error: state() });
    var ask = Notification.requestPermission();
    return Promise.resolve(ask).then(function (p) {
      if (p !== 'granted') return { ok: false, error: 'denied' };
      return token().then(function (t) { return t ? register(api, t) : { ok: false, error: 'token' }; });
    }).catch(function () { return { ok: false, error: 'token' }; });
  }
  function off(api) {
    var t = read(TOK); store(ON, null); store(TOK, null); store(AT, null);
    var done = t ? api({ type: 'crew_push_off', token: t }) : Promise.resolve({ ok: true });
    return done.then(function (r) { try { if (window.firebase && window.firebase.apps.length) window.firebase.messaging().deleteToken(); } catch (e) {} return r; });
  }
  // On each open: if alerts are on, make sure this phone's token is still the one on file (new token or once a week).
  function refresh(api) {
    if (state() !== 'on') return;
    token().then(function (t) {
      if (!t) return;
      if (t !== read(TOK) || Date.now() - Number(read(AT) || 0) > 7 * 864e5) register(api, t);
    }).catch(function () {});
  }
  function init() {
    if (supported()) sw().catch(function () {});
    if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', function (e) {
      if (e.origin && e.origin !== location.origin) return;
      var d = e.data; if (!d || typeof d !== 'object') return;
      var id = typeof d.kcjhJob === 'string' && /^[A-Za-z0-9-]{1,40}$/.test(d.kcjhJob) ? d.kcjhJob : '';
      listeners.forEach(function (fn) { try { fn({ job: id, push: !!d.kcjhPush }); } catch (x) {} });
    });
    window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); DEFER = e; listeners.forEach(function (fn) { try { fn({ install: true }); } catch (x) {} }); });
  }
  window.KCJH_PUSH = {
    init: init, state: state, enable: enable, off: off, refresh: refresh, standalone: standalone, ios: ios, platform: platform,
    onMessage: function (fn) { listeners.push(fn); },
    canInstall: function () { return !!DEFER && !standalone; },
    install: function () { if (!DEFER) return; var d = DEFER; DEFER = null; d.prompt(); }
  };
})();

/* KC Junk Haulers: one-tap Approve from the "CREW APPLICATION (passed)" email (12/22, E2E run 2 B6).
 * The email button opens crew-approve.html#approve=<email>&x=<expiry>&k=<HMAC>. The key stays in the #hash (never sent to a server
 * or in a Referer). This page POSTs it to the Apps Script with fetch, like every other site page, so it works in a browser signed into
 * several Google accounts (the old script.google.com page did not). Step 1 reads (name + email); step 2 (the button) approves.
 * The script re-checks the key, the 7-day expiry, single use and that the row is still "screened". */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var h = $('a-h'), p = $('a-t'), b = $('a-b');
  var FALLBACK = 'You can always approve in the Crew tab: set Status to approved.';
  var q = {}; String(location.hash || '').replace(/^#/, '').split('&').forEach(function (kv) { var i = kv.indexOf('='); if (i > 0) { try { q[kv.slice(0, i)] = decodeURIComponent(kv.slice(i + 1)); } catch (e) {} } });
  var ok = q.approve && /^\d{13}$/.test(q.x || '') && /^[A-Za-z0-9_-]{32}$/.test(q.k || '');
  function say(title, text) { h.textContent = title; p.textContent = text; }
  function post(type) {
    if (typeof FORM_ENDPOINT !== 'string' || !FORM_ENDPOINT) return Promise.reject(new Error('no endpoint'));
    return fetch(FORM_ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ type: type, approve: q.approve, x: q.x, k: q.k }) })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
  }
  if (!ok) { say('This link is missing a piece', 'Open the Approve button from the email again. ' + FALLBACK); return; }
  history.replaceState(null, '', location.pathname); // the key leaves the address bar (and browser history) once read
  say('Checking the link…', '');
  post('crew_approve_check').then(function (d) {
    if (!d || d.ok !== true) { say('Can\'t approve from this link', (d && d.msg) || FALLBACK); return; }
    say('Approve ' + d.name + '?', d.email + ' passed all 4 must-haves. They get the welcome email and their crew page sign-in link within 10 minutes.');
    b.hidden = false; b.textContent = 'Approve ' + d.name; b.focus();
    b.addEventListener('click', function () {
      b.disabled = true; b.textContent = 'Saving…';
      post('crew_approve').then(function (r) {
        if (r && r.ok === true) { say('Approved', r.msg); b.hidden = true; return; }
        say('Not approved', (r && r.msg) || FALLBACK); b.hidden = true;
      }).catch(function () { b.disabled = false; b.textContent = 'Try Again'; p.textContent = 'That didn\'t go through. Check your signal and try again. ' + FALLBACK; });
    });
  }).catch(function () { say('Couldn\'t check the link', 'Check your signal and reload this page. ' + FALLBACK); });
})();

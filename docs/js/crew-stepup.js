/* KCJH crew app (2026-12-22): passkeys (Face ID / fingerprint / phone passcode). 12/22 owner decision: NO PASSWORDS for crew.
 * login(post, email, app) = sign in with a passkey (discoverable: no email needed; with an email = only that person's passkeys).
 * verify(api) = check on this session (leads' daily check, paperwork redo, adding or removing a device).
 * addKey(api) = set up Face ID on this phone. password(api, pw) = LEGACY lead check, only until that lead adds a passkey.
 * The backend checks every signature itself and holds the rules. The leads' pass (sv) is kept in sessionStorage only (M2).
 * window.KCJH_STEP: available(), login(), verify(), password(), addKey(), get(), put(), clear(). */
(function () {
  'use strict';
  var SK = 'kcjh_sv';
  function b64e(buf) { var b = new Uint8Array(buf), s = ''; for (var i = 0; i < b.length; i++) s += String.fromCharCode(b[i]); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
  function b64d(s) { s = String(s || '').replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; var r = atob(s), o = new Uint8Array(r.length); for (var i = 0; i < r.length; i++) o[i] = r.charCodeAt(i); return o.buffer; }
  function day() { var d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }
  // 12/22 security fix M2: the pass lives in sessionStorage (this tab / this app launch only), never next to the saved sign-in in
  // localStorage. The server also ties it to this one session. Copies saved by the first build are deleted.
  try { localStorage.removeItem(SK); } catch (e) {}
  function get() { try { var x = JSON.parse(sessionStorage.getItem(SK) || 'null'); return x && x.day === day() && typeof x.v === 'string' ? x.v : ''; } catch (e) { return ''; } }
  function put(v) { try { sessionStorage.setItem(SK, JSON.stringify({ v: v, day: day() })); } catch (e) {} }
  function clear() { try { sessionStorage.removeItem(SK); localStorage.removeItem(SK); } catch (e) {} }
  function available() {
    if (!window.PublicKeyCredential || !PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable || !window.isSecureContext) return Promise.resolve(false);
    return PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable().catch(function () { return false; });
  }
  function plat() { return /iPhone|iPad|iPod/.test(navigator.userAgent) ? 'ios' : /Android/i.test(navigator.userAgent) ? 'android' : /Mobi/i.test(navigator.userAgent) ? 'other' : 'desktop'; }
  function verify(api) {
    return api({ type: 'crew_stepup_begin' }).then(function (r) {
      if (!r || !r.ok) return r || { ok: false };
      if (!r.ids || !r.ids.length) return { ok: false, error: 'nokey' };
      return navigator.credentials.get({ publicKey: { challenge: b64d(r.challenge), rpId: r.rpId, userVerification: 'required', timeout: 60000,
        allowCredentials: r.ids.map(function (id) { return { type: 'public-key', id: b64d(id), transports: ['internal', 'hybrid'] }; }) } })
        .then(function (c) {
          if (!c) return { ok: false, error: 'cancel' };
          return api(answer({ type: 'crew_stepup' }, c));
        }, function () { return { ok: false, error: 'cancel' }; });
    }).then(function (r) { if (r && r.ok && r.sv) put(r.sv); return r; });
  }
  function answer(o, c) { o.id = b64e(c.rawId); o.cd = b64e(c.response.clientDataJSON); o.ad = b64e(c.response.authenticatorData); o.sig = b64e(c.response.signature); if (c.response.userHandle) o.uh = b64e(c.response.userHandle); return o; }
  // Sign in with no session yet. post = plain POST (no session attached). Each try gets its own one-use challenge (cid).
  function login(post, email, app) {
    if (!window.PublicKeyCredential || !navigator.credentials) return Promise.resolve({ ok: false, error: 'nokey' });
    return post({ type: 'crew_key_login_begin', email: email || '' }).then(function (r) {
      if (!r || !r.ok) return r || { ok: false };
      var pk = { challenge: b64d(r.challenge), rpId: r.rpId, userVerification: 'required', timeout: 60000 };
      if (r.ids && r.ids.length) pk.allowCredentials = r.ids.map(function (id) { return { type: 'public-key', id: b64d(id), transports: ['internal', 'hybrid'] }; });
      return navigator.credentials.get({ publicKey: pk }).then(function (c) {
        if (!c) return { ok: false, error: 'cancel' };
        var o = answer({ type: 'crew_key_login', cid: r.cid }, c); o.app = !!app; return post(o);
      }, function () { return { ok: false, error: 'cancel' }; });
    }).then(function (r) { if (r && r.ok && r.sv) put(r.sv); return r; });
  }
  function password(api, pw) {
    return api({ type: 'crew_stepup_pw', pw: pw }).then(function (r) { if (r && r.ok && r.sv) put(r.sv); return r; });
  }
  function addKey(api) {
    return api({ type: 'crew_passkey_begin' }).then(function (r) {
      if (!r || !r.ok) return r || { ok: false };
      return navigator.credentials.create({ publicKey: {
        challenge: b64d(r.challenge), rp: { id: r.rpId, name: r.rpName },
        user: { id: b64d(r.user.id), name: r.user.name, displayName: r.user.display },
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
        authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'required', requireResidentKey: true }, // discoverable: sign in with no email typed
        attestation: 'none', timeout: 60000,
        excludeCredentials: (r.exclude || []).map(function (id) { return { type: 'public-key', id: b64d(id) }; }) } })
        .then(function (c) {
          if (!c) return { ok: false, error: 'cancel' };
          return api({ type: 'crew_passkey_add', id: b64e(c.rawId), cd: b64e(c.response.clientDataJSON), ao: b64e(c.response.attestationObject), platform: plat() });
        }, function () { return { ok: false, error: 'cancel' }; });
    }).then(function (r) { if (r && r.ok && r.sv) put(r.sv); return r; });
  }
  window.KCJH_STEP = { available: available, login: login, verify: verify, password: password, addKey: addKey, get: get, put: put, clear: clear };
})();

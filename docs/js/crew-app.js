/* KC Junk Haulers crew page, "god mode" phone layout (2026-12-14).
 * Today first: the job, where, when and one big next step in the bottom bar.
 * Crew lead path: Today → Price it (starts from their quote) → Get paid → Finish → Hours.
 * Crew path: Today (meet point + directions) → Jobs (claim / can't make it) → Hours.
 * Talks to the Apps Script backend (FORM_ENDPOINT). Prices = js/prices.js (master price book).
 * Crew never see a customer address, only the meet point (crew rule 12/7). */
(function () {
  'use strict';
  // 12/22: the crew page never runs inside another site's frame (a meta CSP can't send frame-ancestors on GitHub Pages).
  // Same-site frames (the _phone preview pages) still work: reading top's origin throws for any other site.
  if (window.top !== window.self) { var sameTop = false; try { sameTop = window.top.location.origin === location.origin; } catch (e) {} if (!sameTop) { document.documentElement.innerHTML = ''; return; } }
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var money = function (n) { n = Math.round((+n || 0) * 100) / 100; return (n < 0 ? '-$' : '$') + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }); };
  var KEY = 'kcjh_crew', CKEY = 'kcjh_calc2', FKEY = 'kcjh_finished';
  function getS() { return localStorage.getItem(KEY) || sessionStorage.getItem(KEY); }
  function putS(v, stay) { localStorage.removeItem(KEY); sessionStorage.removeItem(KEY); (stay ? localStorage : sessionStorage).setItem(KEY, v); }
  function post(d) {
    return fetch(FORM_ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(d) })
      .then(function (r) { return r.json(); }).catch(function () { return { ok: false, net: true }; });
  }
  // Practice job (his call 12/17): the whole flow on a fake customer. Nothing reaches Jobber, payroll or email.
  var PRAC = 'PRACTICE', PCLOCK = {}; // practice clock lives only on this phone
  function isPrac(d) { return d.req === PRAC || d.rid === PRAC || d.key === 'R' + PRAC || (d.type === 'crew_finish' && d.customer === 'Practice' && !d.job && !d.req); }
  function fake(d) {
    var r = { ok: true };
    if (d.type === 'crew_finish') { var t = (d.lines || []).reduce(function (a, l) { return a + l[1] * l[2]; }, 0); r = { ok: true, total: t, method: d.method, invoice: 'PRACTICE', lines: d.lines || [], emailed: false, pay: d.method === 'card' ? 'practice' : '', practice: true, quote: Math.abs(t - 250) > 0.005 ? 'practice: a real request would get a new quote with this price (nothing sent)' : '' }; }
    if (d.type === 'crew_archive') r = { ok: true, practice: true, msg: d.undo ? 'Practice: put back. A real one puts the request back in Jobber.' : 'Practice: nothing changed. A real one archives the request and quote in Jobber and closes the job.' };
    if (d.type === 'crew_clock') {
      var L = PCLOCK[d.key] = PCLOCK[d.key] || [], o = L.filter(function (e) { return e.me && e.open; })[0], n = new Date(), hm = ('0' + n.getHours()).slice(-2) + ('0' + n.getMinutes()).slice(-2);
      if (d.act === 'start' && !o) L.push({ who: 'You (practice)', start: hm, end: '', hrs: null, me: true, open: true });
      if (d.act === 'end') { if (!o) return Promise.resolve({ ok: false, error: 'notstarted' }); o.open = false; o.end = hm; o.hrs = 0; }
      if (d.act === 'set') { var e2 = o || L.filter(function (e) { return e.me; }).slice(-1)[0]; if (!e2) { e2 = { who: 'You (practice)', start: '', end: '', hrs: null, me: true, open: true }; L.push(e2); } if (d.start) e2.start = d.start.replace(':', ''); if (d.end) { e2.end = d.end.replace(':', ''); e2.open = false; e2.hrs = 0; } e2.ed = true; }
      r = { ok: true, clock: (T && T.clock) || {} };
    }
    if (d.type === 'crew_photos') r = { ok: true, photos: [] };
    return new Promise(function (res) { setTimeout(function () { res(r); }, 400); });
  }
  function pracMail(act, note) { // the emails a real sale sends, marked PRACTICE (receipt goes to the crew member only)
    if (!DONE || !DONE.practice) return;
    post({ type: 'crew_practice', s: getS(), act: act, note: note || '', method: DONE.method, lines: DONE.lines || [] }).then(function (r) { if (r && r.ok && act === 'paid' && r.to && DONE) { DONE.rto = r.to; keep(); } });
  }
  // 12/22 crew app: crew leads send today's Face ID check (sv). A "stepup" answer locks customer info until they confirm again.
  var PUSH = window.KCJH_PUSH || null, STEP = window.KCJH_STEP || null, APP = !!(PUSH && PUSH.standalone);
  var api = function (d) {
    if (isPrac(d)) return fake(d); d.s = getS();
    var sv = STEP && STEP.get(); if (sv) d.sv = sv;
    return post(d).then(function (r) { if (r && r.stepup) needStep(r); return r; });
  };

  /* ---------- prices (master price book) ---------- */
  var P = window.KCJH_PRICES || {};
  var L = P.loads || { s: 150, q: 225, h: 350, t: 500, f: 650 };
  var A = P.addons || { mat: 50, fr: 50, tv: 25, st: 25, carry: 40 };
  var O = P.onsite || { heavyPerLoad: 150, hazardousPct: 30, hotTub: 450, piano: 350 };
  var F = P.fees || { trip20to30: 25, trip30to40: 50 };
  var LOADS = [['s', 'Single item', L.s], ['q', '1/4 trailer', L.q, 'pickup load'], ['h', '1/2 trailer', L.h], ['t', '3/4 trailer', L.t], ['f', 'Full trailer', L.f]];
  var ADDS = [['mat', 'Mattress or box spring', A.mat], ['fr', 'Freon item', A.fr, 'fridge, freezer, AC'], ['tv', 'Electronics or tire', A.tv],
    ['st', 'Stairs', A.st, 'per flight'], ['carry', 'Long carry', A.carry, 'over 50 ft'], ['tub', 'Hot tub', O.hotTub], ['piano', 'Piano', O.piano]];
  var TRIPS = [[0, 'None (free zone)'], [F.trip20to30, 'Trip fee 20-30 miles'], [F.trip30to40, 'Trip fee 30-40 miles']];
  var ld = function (k) { for (var i = 0; i < LOADS.length; i++) if (LOADS[i][0] === k) return LOADS[i]; return LOADS[1]; };

  /* ---------- state ---------- */
  var D = null;            // crew_data
  var LEAD = false;
  var T = null;            // crew_today { jobs, reqs }
  var V = 'today';         // view
  var DONE = null;         // last finish result
  var busy = false;
  var c = null;            // calculator state (saved on this phone)
  function freshCalc(key) { return { key: key || '', loads: [], extra: [], adds: {}, trip: 0, haz: false, haznote: '', demo: 0, demonote: '', disc: 0, dnote: '', mil: false, pay: '', chk: '', cust: '', email: '' }; }
  function loadCalc() { try { c = JSON.parse(localStorage.getItem(CKEY) || 'null'); } catch (e) { c = null; } if (!c || !Array.isArray(c.loads)) c = freshCalc(); }
  function saveCalc() { try { localStorage.setItem(CKEY, JSON.stringify(c)); } catch (e) {} }
  function finishedToday() { try { var f = JSON.parse(localStorage.getItem(FKEY) || '{}'); return f.day === dayKey() ? f.ids || [] : []; } catch (e) { return []; } }
  function markFinished(id) { var ids = finishedToday(); ids.push(id); try { localStorage.setItem(FKEY, JSON.stringify({ day: dayKey(), ids: ids })); } catch (e) {} }
  function dayKey() { var d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }

  /* ---------- jobs the lead can finish (Jobber jobs today + Thumbtack/website requests) ---------- */
  function items() {
    if (!T) return [];
    var a = (T.jobs || []).map(function (j) { return { id: 'j:' + j.num, kind: 'job', num: j.num, first: j.first, city: j.city, addr: j.addr || '', time: j.time, quote: j.quote != null ? j.quote : j.total, qlines: j.qlines || [], qid: j.qid || '', inv: j.inv || null }; });
    var b = (T.reqs || []).map(function (r) { return { id: 'r:' + r.rid, kind: 'req', rid: r.rid, first: r.first, city: r.city, addr: r.addr || '', src: r.src, date: r.date, quote: r.quote, qlines: r.qlines || [], qid: r.qid || '', jnum: r.jnum || '', when: r.when || null, inv: r.inv || null }; });
    var p = { id: 'r:' + PRAC, kind: 'req', rid: PRAC, practice: true, first: 'Practice', city: 'no charge', addr: '100 Practice Ln', src: 'Practice', date: 'any day', quote: 250, qlines: [['1/4 trailer', 1, 225], ['Stairs (per flight)', 1, 25]], qid: '', jnum: '', when: null, inv: null };
    return a.concat(b, [p]);
  }
  var byId = function (id) { return items().filter(function (x) { return x.id === id; })[0] || null; };
  var isPaid = function (x) { return !!(x && x.inv && (x.inv.paid || /paid/i.test(String(x.inv.status || '')))); };
  function nextJob() { var done = finishedToday(); return (T && T.jobs || []).map(function (j) { return byId('j:' + j.num); }).filter(function (x) { return x && done.indexOf(x.id) < 0 && !isPaid(x); })[0] || null; }
  function hhmm(t) { var s = String(t || '').replace(/\D/g, ''); if (s.length < 3) return { t: t || '', ap: '' }; if (s.length === 3) s = '0' + s; var h = +s.slice(0, 2), m = s.slice(2); return { t: ((h % 12) || 12) + ':' + m, ap: h < 12 ? 'AM' : 'PM' }; }
  // iPhone/iPad opens Apple Maps, everything else Google Maps (his call 12/17).
  var IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  function mapUrl(q) { return (IOS ? 'https://maps.apple.com/?q=' : 'https://maps.google.com/?q=') + encodeURIComponent(q); }
  function stat(x) {
    if (x.inv) return isPaid(x) ? '<span class="chip pd">Paid</span>' : '<span class="chip wn">Invoice sent</span>';
    return x.quote != null ? '<span class="chip">Quoted ' + money(x.quote) + '</span>' : '';
  }

  /* ---------- calculator ---------- */
  // Start from their quote: map the quote's lines back onto the calculator buttons. Anything else stays as its own line.
  function seed(x) {
    c = freshCalc(x ? x.id : 'other');
    (x && x.qlines || []).forEach(function (l) {
      var n = String(l[0] || ''), q = +l[1] || 1, p = +l[2] || 0, k = null;
      LOADS.forEach(function (lo) { if (lo[1].toLowerCase() === n.toLowerCase()) k = lo[0]; });
      // Quote lines are worded a few ways ("1 pickup bed (¼ trailer)", "Quarter load"): still select the right tile (his call 12/17).
      if (!k && !/heavy|extra|discount/i.test(n)) k = /single item/i.test(n) ? 's' : /(¼|1\/4|quarter|pickup)/i.test(n) ? 'q' : /(½|1\/2|half)/i.test(n) ? 'h' : /(¾|3\/4|three.?quarter)/i.test(n) ? 't' : /full (trailer|load)/i.test(n) ? 'f' : null;
      if (k) { for (var i = 0; i < q; i++) c.loads.push({ k: k, h: false }); return; }
      if (/^(mattress|box spring)$/i.test(n)) { c.adds.mat = (c.adds.mat || 0) + q; return; }
      if (/^freon/i.test(n)) { c.adds.fr = (c.adds.fr || 0) + q; return; }
      if (/^electronics/i.test(n)) { c.adds.tv = (c.adds.tv || 0) + q; return; }
      if (/^stairs/i.test(n)) { c.adds.st = (c.adds.st || 0) + q; return; }
      if (/^trip fee/i.test(n) && p > 0) { c.trip = p; return; }
      if (/^military discount/i.test(n)) { c.mil = true; return; } // recomputed from the toggle below
      c.extra.push([n, q, p]); // e.g. "Mattress pickup" $99, "1.75 trailers"; $0 'price on site' + negative lines stay visible
    });
    c.loads.sort(function (a, b) { return (b.k === 'f') - (a.k === 'f'); });
    saveCalc();
  }
  // Military / first responder 10% off (moved off the website 12/19; crew lead only). 10% of everything but the trip fee,
  // whole dollars. The backend (crewFinish_) does the same math again and never trusts this number.
  var MIL = 'Military discount 10%';
  function milOff(ls) { var b = Math.round(ls.filter(function (l) { return !/^trip fee/i.test(l[0]) && l[0] !== MIL; }).reduce(function (t, l) { return t + l[1] * l[2]; }, 0) * 100) / 100; return b > 0 ? Math.round(b * 0.1) : 0; }
  function lines() {
    var out = c.extra.slice();
    c.loads.forEach(function (x) { var l = ld(x.k); out.push([l[1], 1, l[2]]); if (x.h) out.push(['Heavy material (' + l[1] + ')', 1, O.heavyPerLoad]); });
    ADDS.forEach(function (a) { var n = +c.adds[a[0]] || 0; if (n > 0) out.push([a[0] === 'st' ? 'Stairs (per flight)' : a[1], n, a[2]]); });
    if (+c.demo > 0) out.push(['Demolition' + (c.demonote ? ': ' + c.demonote : ''), 1, +c.demo]);
    var base = out.reduce(function (t, l) { return t + l[1] * l[2]; }, 0);
    if (!c.loads.length && !c.extra.some(function (l) { return l[2] > 0; }) && base > 0 && base < L.s) { out.push(['Minimum pickup', 1, L.s - base]); base = L.s; } // same $150 minimum as the website
    if (c.haz && base > 0) out.push(['Hazardous condition +' + O.hazardousPct + '%' + (c.haznote ? ' (' + c.haznote + ')' : ''), 1, Math.round(base * O.hazardousPct / 100)]);
    var sub = out.reduce(function (t, l) { return t + l[1] * l[2]; }, 0);
    var pct = Math.min(100, Math.max(0, +c.disc || 0));
    if (pct > 0 && sub > 0) out.push(['Discount ' + pct + '%' + (c.dnote ? ' (' + c.dnote + ')' : ''), 1, -Math.round(sub * pct) / 100]);
    if (c.mil) { var off = milOff(out); if (off > 0) out.push([MIL, 1, -off]); }
    if (+c.trip > 0) { var t = TRIPS.filter(function (x) { return x[0] === +c.trip; })[0]; out.push([t ? t[1] : 'Trip fee', 1, +c.trip]); }
    return out;
  }
  var total = function (ls) { return Math.round((ls || lines()).reduce(function (t, l) { return t + l[1] * l[2]; }, 0) * 100) / 100; };
  function hasEst(x) { return !!(x && x.quote > 0 && x.qlines && x.qlines.length); }
  // Job clock: one key per job, so a request and the job it became share one log (12/17).
  function ckey(x) { return !x ? '' : x.kind === 'job' ? 'J' + x.num : x.jnum ? 'J' + x.jnum : 'R' + x.rid; }
  function clog(k) { return PCLOCK[k] || (T && T.clock && T.clock[k]) || []; }
  function mine(k) { return clog(k).filter(function (e) { return e.me && e.open; })[0]; }
  function ck4(s) { return s ? s.slice(0, 2) + ':' + s.slice(2) : ''; }
  // Manual times (his call 12/17): small "Edit" links open the phone's time picker. A reason is required; the owner gets an email.
  var CEDIT = null; // { k, where, f: 's' | 'e' | 'se' }
  function hm5(s) { s = String(s || ''); return s.length === 4 ? s.slice(0, 2) + ':' + s.slice(2) : ''; }
  function nowHM() { var d = new Date(); return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2); }
  function cform(k, f, e) {
    var tf = function (id, lab, v) { return '<label class="fld" style="margin:0 0 10px">' + lab + '<input type="time" id="' + id + '" value="' + esc(v || nowHM()) + '" required></label>'; };
    return '<div style="margin-top:10px">' + (f.indexOf('s') >= 0 ? tf('cs', 'Start time', e && hm5(e.start)) : '') + (f.indexOf('e') >= 0 ? tf('ce', 'End time', e && hm5(e.end)) : '') +
      '<label class="fld" style="margin:0 0 10px">Why are you typing it in?<input type="text" id="cwhy" maxlength="200" placeholder="Forgot to tap Start, no signal…"></label>' +
      '<p class="sub" style="margin:0 0 10px">Matthew gets an email with the old and new times.</p>' +
      '<button type="button" class="cta wide" data-csave="' + f + '" data-cst="' + esc(e && e.start ? hm5(e.start) : '') + '">Save time</button><button type="button" class="cta2 wide" style="margin-top:8px" data-cedit="">Cancel</button></div>';
  }
  function elink(f, txt) { return ' <button type="button" class="linkbtn" style="background:none;border:0;padding:0;color:var(--g);text-decoration:underline;font:inherit;cursor:pointer" data-cedit="' + f + '">' + txt + '</button>'; }
  function clockCard(k, where) {
    var m = mine(k), all = clog(k), ended = all.filter(function (e) { return e.me && !e.open; }).slice(-1)[0];
    var ed = CEDIT && CEDIT.k === k && CEDIT.where === where ? CEDIT.f : '';
    var list = all.length ? '<ul class="lines" style="margin-top:10px">' + all.map(function (e) { return '<li><span>' + esc(e.who) + (e.ed ? ' ✎' : '') + '</span><b>' + esc(ck4(e.start)) + ' – ' + (e.open ? 'now' : esc(ck4(e.end)) + ' · ' + esc(e.hrs) + ' h') + '</b></li>'; }).join('') + '</ul>' + (all.some(function (e) { return e.ed; }) ? '<p class="sub" style="margin:4px 0 0">✎ = time typed in by hand</p>' : '') : '';
    var btn;
    if (ed) btn = cform(k, ed, m || ended);
    else if (where === 'top') btn = m ? '<p class="sub" style="margin:0"><b>Job started ' + esc(ck4(m.start)) + '.</b> Tap End Job after payment.' + elink('s', 'Edit start time') + '</p>'
      : ended ? '<p class="sub" style="margin:0"><b>Job ended.</b>' + elink('se', 'Edit times') + '</p>'
      : '<button type="button" class="cta wide" data-clock="start">Start Job</button><p class="sub" style="margin:8px 0 0">' + elink('s', 'Started earlier? Set the start time') + '</p>';
    else btn = m ? '<label class="fld" style="margin:0 0 12px">Job notes<textarea id="jnote" maxlength="1500" rows="3" placeholder="Client preferences, extra items, damage, next pickup…">' + esc(JNOTE[k] || '') + '</textarea></label><button type="button" class="cta wide" data-clock="end">End Job</button><p class="sub" style="margin:8px 0 0">' + elink('e', 'Ended earlier? Set the end time') + ' ·' + elink('s', 'Edit start time') + '</p>'
      : ended ? '<p class="sub" style="margin:0"><b>Job ended.</b> ' + (k === 'R' + PRAC ? 'Practice: no hours logged.' : 'Your hours are logged.') + elink('se', 'Edit times') + '</p>'
      : '<p class="sub" style="margin:0">' + elink('se', 'Forgot to tap Start? Enter both times') + '</p>';
    return btn || list ? '<div class="card">' + btn + list + '<p class="err" id="cerr" role="alert"></p></div>' : '';
  }
  function csave(b, f, k, label) {
    var v = function (id) { var x = $(id); return x ? x.value : ''; }, why = v('cwhy').trim(), e = $('cerr');
    var st = f.indexOf('s') >= 0 ? v('cs') : '', en = f.indexOf('e') >= 0 ? v('ce') : '';
    if (why.length < 3) { if (e) e.textContent = 'Add a short reason.'; return; }
    var s0 = st || b.getAttribute('data-cst') || '';
    if (en && s0 && en <= s0) { if (e) e.textContent = 'End time has to be after the start time.'; return; }
    b.disabled = true;
    api({ type: 'crew_clock', act: 'set', key: k, label: label, start: st, end: en, why: why }).then(function (r) {
      if (r && r.auth === false) return signedOut();
      if (r && r.clock && T) T.clock = r.clock;
      if (r && r.ok) CEDIT = null;
      keep();
      if (!(r && r.ok)) { var x = $('cerr'); if (x) x.textContent = r && r.net ? 'No signal. Try again in a minute.' : { why: 'Add a short reason.', future: 'That time hasn\'t happened yet.', order: 'End time has to be after the start time.', needstart: 'Enter the start time too.', time: 'Pick a time.' }[r && r.error] || 'That didn\'t go through. Try again.'; }
    });
  }
  var JNOTE = {};
  function clock(b, act, k, label) {
    b.disabled = true;
    api({ type: 'crew_clock', act: act, key: k, label: label, note: act === 'end' ? String(JNOTE[k] || '').trim() : '' }).then(function (r) {
      if (r && r.ok && act === 'end') { if (k === 'R' + PRAC) pracMail('end', JNOTE[k]); delete JNOTE[k]; }
      if (r && r.auth === false) return signedOut();
      if (r && r.clock && T) T.clock = r.clock;
      keep();
      if (!(r && r.ok)) { var e = $('cerr'); if (e) e.textContent = r && r.net ? 'No signal. Try again in a minute.' : r && r.error === 'notstarted' ? 'You never tapped Start Job. Use Log My Hours.' : 'That didn\'t go through. Try again.'; }
    });
  }
  function cur() { return c.key && c.key !== 'other' ? byId(c.key) : null; }

  /* ---------- views ---------- */
  function show(id) { if (id !== 'prof' && typeof stopCam === 'function') stopCam(); ['out', 'in', 'loading', 'setkey', 'prof', 'onb', 'tlink'].forEach(function (x) { $(x).hidden = x !== id; }); $('dock').hidden = id !== 'in'; $('me').hidden = !(id === 'in' || id === 'prof'); }
  function tabOf(v) { return { est: 'today', price: 'today', pay: 'today', done: 'today', claim: 'jobs' }[v] || v; }
  // Each screen is a step the browser's own back arrow can return to (12/17).
  var JMSG = '', JMSGT = 0; // last archive / put-back result from Jobber, shown on Jobs for 30 s
  function jmsg(m) { JMSG = m; JMSGT = Date.now(); }
  function go(v) { if (!LEAD && /^(est|price|pay)$/.test(v)) v = 'jobs'; var st = history.state || {}; if (st.v !== v || st.k !== c.key) history.pushState({ v: v, k: c.key }, ''); V = v; draw(); window.scrollTo(0, 0); }
  window.addEventListener('popstate', function (e) {
    if (!D || !getS() || busy) return;
    var st = e.state || {}, v = VIEWS[st.v] ? st.v : 'today';
    if (/^(est|price|pay)$/.test(v) && (!c.key || st.k !== c.key)) v = 'jobs'; // that job was finished, archived or swapped
    if (v === 'done') v = 'today';
    $('sheet').hidden = true; V = v; show('in'); draw(); window.scrollTo(0, 0);
  });
  function keep() { var y = window.scrollY, f = document.activeElement && document.activeElement.id, op = document.querySelector('details.more[open]'); draw(); window.scrollTo(0, y); if (op && document.querySelector('details.more')) document.querySelector('details.more').open = true; if (f && $(f) && /INPUT|SELECT/.test($(f).tagName)) $(f).focus(); }

  /* customer photos from the Jobber quote: fetched once per job per visit */
  var PH = {};
  // Estimates are shown to the customer: ¼ trailer reads as a pickup-bed load (his call 12/17).
  function lbl(n) { return /^(1\/4|¼) trailer$/i.test(String(n).trim()) ? '¼ trailer (pickup bed load)' : n; }
  function photos(x) {
    var pk = x && (x.qid || (x.kind === 'req' && x.rid)); if (!pk) return '';
    var p = PH[pk];
    if (!p) {
      PH[pk] = p = { wait: true };
      api(x.qid ? { type: 'crew_photos', qid: x.qid } : { type: 'crew_photos', rid: x.rid }).then(function (r) {
        if (r && r.auth === false) return signedOut();
        if (r && r.stepup) { delete PH[pk]; return; }
        PH[pk] = r && r.ok ? { list: r.photos || [] } : { bad: true };
        if (V === 'est' || V === 'price') keep();
      });
    }
    if (p.wait) return '<p class="sub">Loading photos…</p>';
    if (p.bad) return '<p class="sub">Photos didn\'t load. Go back and open it again.</p>';
    if (!p.list.length) return '';
    return '<div class="card"><div class="lbl">Photos</div>' + p.list.map(function (f, i) { return '<a href="' + esc(f.full) + '" target="_blank" rel="noopener"><img src="' + esc(f.src) + '" alt="Customer photo ' + (i + 1) + '" style="display:block;width:100%;height:auto;border-radius:10px;margin-top:8px"></a>'; }).join('') + '</div>';
  }

  function draw() {
    document.querySelectorAll('.tabs [data-tab]').forEach(function (b) { if (b.getAttribute('data-tab') === tabOf(V)) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    var r = (VIEWS[V] || VIEWS.today)();
    $('view').innerHTML = r[0]; $('act').innerHTML = r[1] || '';
  }
  var first = function () { return (D && D.first) || 'there'; };
  var VIEWS = {
    today: function () {
      if (LEAD) {
        if (T === null) return ['<h1>Hi ' + esc(first()) + '</h1><div class="empty">Loading today\'s jobs…</div>'];
        if (T.lock) return ['<h1>Hi ' + esc(first()) + '</h1>' + lockCard()];
        var j = nextJob();
        var later = items().filter(function (x) { return (!j || x.id !== j.id) && !isPaid(x) && finishedToday().indexOf(x.id) < 0; }).slice(0, 3);
        var h = '<h1>Hi ' + esc(first()) + '</h1>';
        if (j) {
          var t = hhmm(j.time);
          h += '<div class="card today"><div class="lbl">Next job · #' + esc(j.num) + '</div><div class="time">' + esc(t.t) + ' <small>' + esc(t.ap) + '</small></div>' +
            '<div class="who">' + esc(j.first) + (j.city ? ' · ' + esc(j.city) : '') + '</div>' +
            (j.addr ? '<a class="addr" target="_blank" rel="noopener" href="' + esc(mapUrl(j.addr + (j.city ? ', ' + j.city : ''))) + '"><span><small>Address</small><b>' + esc(j.addr) + '</b></span><span class="go">Map ›</span></a>' : '') +
            '<div class="chips">' + stat(j) + '</div></div>';
        } else {
          h += '<div class="card today"><div class="lbl">Today</div><p style="margin:8px 0 0;font-size:17px">' + (T.err ? 'Couldn\'t reach the job list. Pull down to refresh.' : 'Nothing else scheduled today.') + '</p>' +
            (later.length ? '<p class="sub" style="margin:6px 0 0">Doing one of these? Tap it below.</p>' : '') + '</div>';
        }
        if (later.length) h += '<div class="card"><div class="lbl">Also open</div>' + later.map(function (x) { return '<button type="button" class="later" data-item="' + esc(x.id) + '"><span><b>' + esc(x.first + (x.city ? ' · ' + x.city : '')) + '</b><small>' + esc(when(x)) + '</small></span>' + stat(x) + '</button>'; }).join('') + '</div>';
        if (j) return [h, '<button type="button" class="cta" data-item="' + esc(j.id) + '">Open Estimate</button>'];
        return [h, '<button type="button" class="cta2" data-go="jobs">All Jobs</button><button type="button" class="cta" data-item="other">Price a Job</button>'];
      }
      var m = (D.mine || [])[0], h2 = '<h1>Hi ' + esc(first()) + '</h1>';
      if (!onb()) return [h2 + obCard(), '<button type="button" class="cta" data-onbstart="1">Start Onboarding</button>'];
      if (D.needPhoto) return [h2 + photoCard(), '<button type="button" class="cta" data-prof="photo">Add My Photo</button>'];
      if (D.needLicense) return [h2 + licHomeCard(), '<button type="button" class="cta" data-prof="lic">Add My License</button>']; // 12/22: crew onboarded before the license rule
      if (D.registry === 'pending') h2 += regCard(); // 12/22: claims open once the owner's registry check is done
      if (!m) return [h2 + '<div class="card today"><div class="lbl">Your next job</div><p style="margin:8px 0 0;font-size:17px">None yet. Open jobs go first come, first served.</p></div>' + alertPrompt(), '<button type="button" class="cta" data-go="jobs">See Open Jobs' + (D.open && D.open.length ? ' (' + D.open.length + ')' : '') + '</button>'];
      h2 += '<div class="card today"><div class="lbl">Your next job · ' + esc(m.date) + '</div><div class="time">' + esc(m.start) + '</div><div class="who">' + esc(m.area) + (m.pay ? ' · ' + esc(m.pay) : '') + '</div>' + nearLine(m) +
        '<a class="addr" target="_blank" rel="noopener" href="' + esc(m.meet ? mapUrl(m.meet) : '#') + '"' + (m.meet ? '' : ' aria-disabled="true"') + '><span><small>Meet point</small><b>' + esc(m.meet || 'We\'ll text it to you') + '</b></span>' + (m.meet ? '<span class="go">Map ›</span>' : '') + '</a>' +
        (m.notes ? '<p class="sub" style="margin:10px 0 0">' + esc(m.notes) + '</p>' : '') +
        '<div class="chips"><span class="chip">Bring gloves, boots, glasses</span></div></div>' +
        (calLink(m) ? '<a class="cta2 wide" target="_blank" rel="noopener" href="' + esc(calLink(m)) + '">Add to Calendar</a>' : '') +
        '<button type="button" class="cta2 wide" data-drop="' + esc(m.id) + '">Can\'t Make It</button>' + alertPrompt();
      return [h2, m.meet ? '<a class="cta" target="_blank" rel="noopener" href="' + esc(mapUrl(m.meet)) + '">Directions to Meet Point</a>' : '<button type="button" class="cta" data-go="hours">Log My Hours</button>'];
    },
    jobs: function () {
      var h = '<h1>Jobs</h1>';
      if (LEAD) {
        var it = items();
        h += '<p class="sub">Tap one to price it and get paid.</p>';
        var jobs = it.filter(function (x) { return x.kind === 'job'; }), reqs = it.filter(function (x) { return x.kind === 'req'; });
        if (T === null) h += '<div class="empty">Loading…</div>';
        else if (T.lock) h += lockCard();
        else {
          h += '<div class="sec">Today</div>' + (jobs.length ? jobs.map(jrow).join('') : '<div class="empty">No scheduled jobs today.</div>');
          h += '<div class="sec">Requests: Thumbtack + website</div>' + (reqs.length ? reqs.map(reqRow).join('') : '<div class="empty">No requests in the last 30 days.</div>');
          h += '<button type="button" class="row" data-item="other"><span><b>Not listed</b><small>Price it, then type their first name</small></span><span class="r">›</span></button>';
          if ((T.arch || []).length) h += '<details class="card more"><summary>Archived (' + T.arch.length + ')</summary>' + T.arch.map(function (r) { return '<div class="step"><span>' + esc(r.first + (r.city ? ' · ' + r.city : '')) + '<small>' + esc(r.date) + '</small></span><button type="button" class="cta2" data-unarch="' + esc(r.rid) + '">Put Back</button></div>'; }).join('') + '</details>';
          h += (JMSG && Date.now() - JMSGT < 30000 ? '<div class="note pd" role="status">' + esc(JMSG) + '</div>' : '') + '<p class="err" id="uerr" role="alert"></p>';
          var sh = T.shifts || [];
          h += '<div class="sec">Meet points: crew see this after they claim</div>' + (sh.length ? sh.map(meetCard).join('') : '<div class="empty">No crew shifts posted.</div>');
        }
      }
      var mine = (D.mine || []), open = (D.open || []);
      h += '<div class="sec">My shifts</div>' + (mine.length ? mine.map(function (j) { return shift(j, true); }).join('') : '<div class="empty">No shifts yet.</div>');
      h += '<div class="sec">Open shifts: first tap gets it</div>' + (onb() && D.registry === 'pending' ? regCard() : '') + (!onb() ? obCard() : open.length ? open.map(function (j) { return shift(j, false); }).join('') : '<div class="empty">None right now. We email the crew the moment one opens.</div>');
      return [h];
    },
    // What the customer was quoted, first. The calculator only opens from "Change Price" (his call 12/17).
    est: function () {
      var x = cur(); if (!hasEst(x)) return VIEWS.price();
      if (!lines().length) seed(x);
      var ls = lines(), t = total(ls), ok = t > 0 && !(+c.disc > 0 && !String(c.dnote).trim()), changed = Math.abs(t - x.quote) > 0.005;
      var h = '<button type="button" class="back" data-go="' + (x.kind === 'job' ? 'today' : 'jobs') + '">‹ Back</button><h1>' + esc(x.first) + '\'s estimate</h1>' +
        clockCard(ckey(x), 'top') +
        (x.addr ? '<p class="sub"><a href="' + esc(mapUrl(x.addr + (x.city ? ', ' + x.city : ''))) + '" target="_blank" rel="noopener">' + esc(x.addr + (x.city ? ', ' + x.city : '')) + '</a></p>' : '') +
        '<div class="card"><ul class="lines">' + ls.map(function (l) { return '<li><span>' + esc(lbl(l[0])) + (l[1] > 1 ? ' × ' + l[1] : '') + '</span><b>' + money(l[1] * l[2]) + '</b></li>'; }).join('') + '<li><b>Total</b><b>' + money(t) + '</b></li></ul>' +
        (changed ? '<p class="sub" style="margin:10px 0 0">You changed this. Their quote was ' + money(x.quote) + '. <button type="button" class="lnk" data-requote="1">Go back to their quote</button></p>' : '') +
        (isPaid(x) ? '<div class="note pd">Prepaid: invoice #' + esc(x.inv.num) + ' (' + money(x.inv.total) + ') is <b>PAID</b>. Anything they add on site goes on a separate invoice.</div>' : '') +
        '<button type="button" class="cta2 wide" style="margin-top:12px" data-go="price">' + (isPaid(x) ? 'Add Items' : 'Change Price') + '</button></div>' + photos(x) +
        (x.kind === 'req' ? '<button type="button" class="cta2 wide" style="margin-top:14px" data-arch="' + esc(x.rid) + '">Archive This Request</button><p class="err" id="aerr" role="alert"></p>' : '');
      var pre = isPaid(x) && x.inv.total != null ? Math.round((t - x.inv.total) * 100) / 100 : null; // 12/22: prepaid shows what's still owed
      return [h, '<div class="tot"><small>' + (pre == null ? 'Tell them before you load' : pre > 0 ? 'Added items to collect' : 'Prepaid, nothing to collect') + '</small><b>' + money(pre == null ? t : Math.max(0, pre)) + '</b></div><button type="button" class="cta" data-go="pay"' + (ok ? '' : ' disabled') + '>Next: Payment</button>'];
    },
    price: function () {
      var x = cur(), ls = lines(), warn = +c.disc > 0 && !String(c.dnote).trim();
      var h = '<button type="button" class="back" data-go="' + (hasEst(x) ? 'est' : x && x.kind === 'job' ? 'today' : 'jobs') + '">‹ Back</button><h1>Price it' + (x ? ': ' + esc(x.first) : '') + '</h1>' +
        (x && x.quote != null ? '<p class="from">Started from their quote (' + money(x.quote) + '). Change what you see on site.</p>' : '<p class="from">Tap what you\'re hauling.</p>');
      if (!hasEst(x)) h += photos(x);
      if (!x) h += '<div class="card"><label class="fld">Customer first name<input id="ccust" type="text" maxlength="40" autocomplete="off" value="' + esc(c.cust) + '"></label></div>';
      h += '<div class="card"><div class="lbl">Loads</div><div class="grid">' + LOADS.map(function (l) { var on = c.loads.some(function (o) { return o.k === l[0]; }); return '<button type="button" class="big' + (l[0] === 'f' ? ' full' : '') + (on ? ' on' : '') + '" aria-pressed="' + on + '" data-load="' + l[0] + '">' + esc(l[1]) + (l[3] ? '<small>' + l[3] + '</small>' : '') + '<b>' + money(l[2]) + '</b></button>'; }).join('') + '</div>' +
        c.extra.map(function (e, i) { return '<div class="ld"><span>' + esc(e[0]) + (e[1] > 1 ? ' × ' + e[1] : '') + ' ' + money(e[1] * e[2]) + '</span><span class="bt"><button type="button" class="sm" data-xrm="' + i + '" aria-label="Remove ' + esc(e[0]) + '">✕</button></span></div>'; }).join('') +
        c.loads.map(function (o, i) { var l = ld(o.k); return '<div class="ld"><span>' + esc(l[1]) + (o.h ? ' + heavy' : '') + '</span><span class="bt"><button type="button" class="sm' + (o.h ? ' on' : '') + '" data-heavy="' + i + '" aria-pressed="' + !!o.h + '">Heavy</button><button type="button" class="sm" data-rm="' + i + '" aria-label="Remove ' + esc(l[1]) + '">✕</button></span></div>'; }).join('') +
        '<p class="sub" style="margin:10px 0 0">Full trailers stack. A smaller size replaces the last partial load. Heavy = rocks, concrete, dirt, brick: +' + money(O.heavyPerLoad) + ' per load.</p></div>' +
        '<div class="card"><div class="lbl">Add-ons</div>' + ADDS.map(function (a) { var n = +c.adds[a[0]] || 0; return '<div class="step"><span>' + esc(a[1]) + '<small>' + money(a[2]) + (a[3] ? ' · ' + a[3] : '') + '</small></span><span class="n"><button type="button" class="sm" data-add="' + a[0] + '" data-d="-1" aria-label="One less ' + esc(a[1]) + '">−</button><b aria-live="polite">' + n + '</b><button type="button" class="sm" data-add="' + a[0] + '" data-d="1" aria-label="One more ' + esc(a[1]) + '">+</button></span></div>'; }).join('') + '</div>' +
        '<div class="card"><label class="step" style="cursor:pointer;margin:0"><span>Military / first responder 10% off<small>Ask for ID. Not on the trip fee. Shows on the invoice.</small></span><input type="checkbox" id="cmil"' + (c.mil ? ' checked' : '') + '></label></div>' +
        '<details class="card more"' + (c.trip || c.disc || c.haz || c.demo ? ' open' : '') + '><summary>Trip fee, discount, special</summary>' +
        '<label class="fld">Trip fee<select id="ctrip">' + TRIPS.map(function (t) { return '<option value="' + t[0] + '"' + (+c.trip === t[0] ? ' selected' : '') + '>' + esc(t[1]) + (t[0] ? ' · ' + money(t[0]) : '') + '</option>'; }).join('') + '</select></label>' +
        '<div class="pair"><label class="fld">Discount %<input id="cdisc" type="number" inputmode="numeric" min="0" max="100" value="' + (+c.disc || '') + '"></label><label class="fld">Reason' + (+c.disc ? ' (required)' : '') + '<input id="cdnote" type="text" maxlength="60" placeholder="e.g. Repeat customer" value="' + esc(c.dnote) + '"' + (warn ? ' aria-invalid="true"' : '') + '></label></div>' +
        (warn ? '<p class="err" role="alert" style="margin-top:8px">Add a reason for the discount.</p>' : '') +
        '<label class="step" style="cursor:pointer;margin-top:6px"><span>Hazardous condition +' + O.hazardousPct + '%<small>hoarding, black mold, animal waste, soiled items</small></span><input type="checkbox" id="chaz"' + (c.haz ? ' checked' : '') + '></label>' +
        (c.haz ? '<label class="fld">What (shows on the invoice)<input id="chaznote" type="text" maxlength="60" value="' + esc(c.haznote) + '"></label>' : '') +
        '<div class="pair"><label class="fld">Demolition $<input id="cdemo" type="number" inputmode="numeric" min="0" value="' + (+c.demo || '') + '"></label><label class="fld">What<input id="cdemonote" type="text" maxlength="60" value="' + esc(c.demonote) + '"></label></div>' +
        '<p class="sub" style="margin:10px 0 0">Needles, bodily fluids or a crime scene: stop. We refer those out.</p></details>' +
        (ls.length ? '<button type="button" class="lnk" data-reset="1">Start over</button>' : '') +
        (x && x.kind === 'req' && !hasEst(x) ? '<button type="button" class="cta2 wide" style="margin-top:14px" data-arch="' + esc(x.rid) + '">Archive This Request</button><p class="err" id="aerr" role="alert"></p>' : '');
      var ok = ls.length && total(ls) > 0 && !warn && (x || c.cust);
      return [h, '<div class="tot"><small>Tell them before you load</small><b>' + money(total(ls)) + '</b></div><button type="button" class="cta" data-go="pay"' + (ok ? '' : ' disabled') + '>Next: Payment</button>'];
    },
    pay: function () {
      var x = cur(), ls = lines(), paid = isPaid(x), who = x ? x.first : c.cust;
      var add = paid && x.inv.total != null ? Math.round((total(ls) - x.inv.total) * 100) / 100 : 0, due = add > 0 ? add : total(ls); // 12/22: prepaid + items added on site
      var h = '<button type="button" class="back" data-go="' + (hasEst(x) ? 'est' : 'price') + '">‹ Back</button><h1>Get paid</h1>' +
        '<div class="card"><div class="lbl">' + esc(who) + (x && x.city ? ' · ' + esc(x.city) : '') + '</div><ul class="lines">' +
        ls.map(function (l) { return '<li><span>' + esc(lbl(l[0])) + (l[1] > 1 ? ' × ' + l[1] : '') + '</span><b>' + money(l[1] * l[2]) + '</b></li>'; }).join('') + '<li><b>Total</b><b>' + money(total(ls)) + '</b></li></ul>' +
        (x && x.inv ? (paid ? (add > 0 ? '<div class="note wn">Invoice #' + esc(x.inv.num) + ' (' + money(x.inv.total) + ') is <b>PAID</b>. You added items, so finishing bills only the extra <b>' + money(add) + '</b> on a new invoice.</div>' : '<div class="note pd">Invoice #' + esc(x.inv.num) + ' is <b>PAID</b>. Nothing to collect. Did they add anything? Tap Add Items.</div>')
          : '<div class="note wn">Invoice #' + esc(x.inv.num) + (x.inv.total != null ? ' (' + money(x.inv.total) + ')' : '') + ' isn\'t paid yet. Finishing makes a <b>new invoice</b> with these lines and closes the old #' + esc(x.inv.num) + ' so they only see one.</div>')
          : '<div class="note">Finishing makes the invoice' + (x && c.pay === 'card' ? ' and emails ' + esc(x.first) + ' the pay link' : '') + '.</div>') + '</div>';
      if (paid && !(add > 0)) return [h, '<button type="button" class="cta2 wide" data-go="price" style="margin-bottom:8px">Add Items</button><button type="button" class="cta" data-go="today">Done</button>'];
      var pb = function (k, t, s) { return '<button type="button" class="big' + (c.pay === k ? ' on' : '') + '" data-pay="' + k + '" aria-pressed="' + (c.pay === k) + '">' + t + '<small>' + s + '</small></button>'; };
      h += '<div class="card"><div class="lbl">How are they paying?</div><p class="sub" style="margin:4px 0 10px">Ask for cash or check first.</p><div class="pay3">' +
        pb('cash', 'Cash', 'no fee') + pb('check', 'Check', 'to KC Junk Haulers LLC') + pb('card', 'Card', 'only if they ask') + '</div>' +
        (c.pay === 'check' ? '<label class="fld" style="margin-top:10px">Check number<input id="cchk" type="text" inputmode="numeric" maxlength="20" autocomplete="off" value="' + esc(c.chk) + '"></label>' : '') +
        (c.pay === 'card' ? '<div class="note">They pay ' + money(due) + ' on a secure Jobber page: on your phone (next screen) or from the link we email. No card fee for them, ever.</div><label class="fld" style="margin-top:10px">Email the pay link to<input id="cemail" type="email" inputmode="email" autocapitalize="off" maxlength="120" autocomplete="off" placeholder="Blank = email on file" value="' + esc(c.email || '') + '"></label>' : '') +
        '<p class="sub" style="margin:10px 0 0">No Zelle, Venmo or Cash App.</p></div><p class="err" id="ferr" role="alert"></p>';
      var ok = c.pay && (c.pay !== 'check' || c.chk) && !busy;
      return [h, '<button type="button" class="cta o" id="fin"' + (ok ? '' : ' disabled') + '>' + (busy ? 'Sending…' : 'Finish Job · ' + money(due)) + '</button>'];
    },
    done: function () {
      var d = DONE || {};
      var h = '<div class="card done"><div class="ck"><svg viewBox="0 0 24 24" fill="none" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></div>' +
        '<p>' + esc(d.who || '') + (d.invoice ? ' · invoice #' + esc(d.invoice) + (d.rebuilt ? ' updated' : ' sent') : ' · recorded') + '</p><h2>' + money(d.total) + '</h2>' +
        (d.method === 'card' && d.practice ? (d.approved ? '<p class="big-n" style="color:var(--g)">✓ Approved</p><p class="sub">Practice: no card was charged. ' + (d.rto ? 'Receipt emailed to you (' + esc(d.rto) + ').' : 'Sending the practice receipt…') + ' Next, End Job.</p>' : '<p><button type="button" class="cta wide" data-ppay="1">Pay ' + money(d.total) + ' Now</button></p><p class="sub">Practice: hand them the phone, or tap below as if they tapped their card. Nothing is charged.</p><p><button type="button" class="cta2 wide" data-ppay="1">Tap to Pay (practice)</button></p>')
          : d.method === 'card' ? (d.pay ? '<p><a class="cta wide" style="display:block" target="_blank" rel="noopener" href="' + esc(d.pay) + '">Pay ' + money(d.total) + ' Now</a></p><p class="sub">Tap it and hand them your phone to enter their card.</p>' : '') + (d.emailed ? '<p>Pay link emailed to ' + esc(d.to || d.who) + '.</p>' : d.invoice ? '<p>The pay link email didn\'t go out, so take the card now.</p>' : '<p><b>Don\'t take the card yet.</b> Matthew will send them a pay link today.</p>') +
          (d.invoice ? '<p><b>Or tap their card:</b></p><ol class="tap"><li>Open the Jobber app</li><li>Invoices › #' + esc(d.invoice) + '</li><li>Collect payment › Tap to Pay</li></ol>' : '')
          : d.method === 'check' ? '<p>Check #' + esc(d.chk) + ' recorded. Hand it to Matthew for the bank.</p>' : '<p>Cash recorded. Hand it to Matthew for the bank.</p>') +
        (d.invoice ? '' : '<p class="sub">Matthew will finish the invoice.</p>') + (d.quote ? '<p class="sub">Jobber ' + esc(d.quote) + '.</p>' : '') + (d.ck && clog(d.ck).length ? '' : '<p class="sub" style="margin-top:14px">Your hours next. About 20 seconds.</p>') + '</div>' + (d.ck ? clockCard(d.ck, 'bottom') : '');
      var run = d.ck && mine(d.ck), did = d.ck && clog(d.ck).some(function (e) { return e.me; });
      return [h, '<button type="button" class="cta2" data-go="today">Today</button>' + (run || did ? '' : '<button type="button" class="cta" data-hours="1">Log My Hours</button>')];
    },
    hours: function () {
      var w = HOURS && HOURS[0];
      var h = '<h1>Hours</h1>' + (w ? '<div class="card"><div class="lbl">' + esc(w.label) + '</div><p class="big-n">$' + esc(w.pay) + '</p><p class="sub" style="margin:2px 0 0">' + esc(w.hrs) + ' hrs · ' + (w.paid ? 'Paid' : 'Pending, paid by direct deposit') + '</p></div>' : '') +
        '<div class="card"><div class="lbl">History</div>' + (HOURS === null ? '<p class="sub" style="margin:8px 0 0">Loading your hours…</p>' : HOURS === false ? '<p class="sub" style="margin:8px 0 0">Couldn\'t load your hours. Try again in a minute.</p>' : !HOURS.length ? '<p class="sub" style="margin:8px 0 0">No hours yet. Tap Log My Hours after each job.</p>' :
          HOURS.map(function (x) { return '<details class="wk"><summary><span><b>' + esc(x.label) + '</b><small>' + esc(x.hrs) + ' hrs</small></span><span class="r"><b>$' + esc(x.pay) + '</b><span class="chip ' + (x.paid ? 'pd">Paid' : 'wn">Pending') + '</span></span></summary>' +
            x.days.map(function (y) { return '<div class="wkd"><span>' + esc(y.label) + (y.time ? '<small>' + esc(y.time) + '</small>' : '') + '</span><span>' + esc(y.hrs) + ' hrs · $' + esc(y.pay) + '</span></div>'; }).join('') + '</details>'; }).join('')) + '</div>' +
        '<p class="sub">$20/hr for the hours you log. ' + esc((D && D.payLine) || PAY_LINE) + '</p>';
      return [h, '<button type="button" class="cta" data-hours="1">Log My Hours</button>'];
    },
    // 12/22 crew app: a job alert (or the email button) opens straight to that job. Meet point still shows only after claiming.
    claim: function () {
      var id = CLAIM, j = (D.open || []).filter(function (x) { return x.id === id; })[0], m = (D.mine || []).filter(function (x) { return x.id === id; })[0];
      var h = '<button type="button" class="back" data-go="jobs">‹ All Jobs</button>';
      if (m) return [h + '<h1>You\'re on this one</h1>' + shift(m, true), '<button type="button" class="cta" data-go="today">Today</button>'];
      if (!onb()) return [h + '<h1>New job</h1>' + obCard(), '<button type="button" class="cta" data-onbstart="1">Start Onboarding</button>'];
      if (!j) return [h + '<h1>New job</h1><div class="card today"><div class="lbl">Taken</div><p style="margin:8px 0 0;font-size:17px">Someone already claimed it, or it closed. We\'ll send the next one as soon as it posts.</p></div>', '<button type="button" class="cta" data-go="jobs">See Open Jobs</button>'];
      h += '<h1>New job</h1><div class="card today"><div class="lbl">Open · ' + esc(j.date) + '</div><div class="time">' + esc(t12(j.start)) + '</div>' + nearLine(j) +
        '<div class="chips">' + (j.load ? '<span class="chip">' + esc(j.load) + '</span>' : '') + (j.hrs ? '<span class="chip">About ' + esc(j.hrs) + ' hrs</span>' : '') + (j.pay ? '<span class="chip pd">' + esc(j.pay) + '</span>' : '') + '</div>' +
        '<p class="sub" style="margin:12px 0 0">The meet point shows after you claim it. First to claim gets it.</p></div>' +
        '<button type="button" class="cta2 wide" data-pass="' + esc(j.id) + '">Not This One</button>';
      return [h, '<button type="button" class="cta" data-claim="' + esc(j.id) + '">Claim This Job</button>'];
    },
    rules: function () {
      return ['<h1>Rules</h1><div class="card"><ol class="rules">' +
        '<li>Wear the gear: gloves, closed-toe work boots, safety glasses, and an N95 mask for dust or mold.</li>' +
        '<li>Protect customers\' walls, floors and doorways. Report any damage right away.</li>' +
        '<li>Team-lift anything over about 50 lb. Dolly and straps for appliances.</li>' +
        '<li>No alcohol, drugs or impairment on the job or while driving for a job.</li>' +
        '<li>No hazardous materials (paint, chemicals, propane, asbestos, needles, biohazards). Stop and call the crew lead.</li>' +
        '<li>Never take items home without asking. Once we haul it, it\'s the company\'s.</li>' +
        '<li>Follow traffic laws. Load trailers safely and strapped.</li>' +
        '<li>Report any injury, near miss or property damage to the crew lead right away.</li></ol></div>' +
        '<p class="sub">Safety rules from your signed crew agreement.</p>'];
    }
  };
  /* ---------- onboarding gate (12/19): no claims or job alerts until the paperwork is signed ---------- */
  var PAY_LINE = 'Paid every Friday by direct deposit for the prior week\'s approved hours (Mon–Sun). If Friday is a bank holiday, pay arrives Thursday.';
  function onb() { return !!(D && D.profile && D.profile.onboarded); }
  function obCard() { return '<div class="card today"><div class="lbl">Finish onboarding first</div><p style="margin:8px 0 0;font-size:17px">Sign your crew paperwork to claim jobs and get job alerts. About 10 minutes' + (APP ? ', on the website.' : ', right here.') + '</p></div>'; }
  // 12/22 owner: in the installed app, onboarding opens on the website in the browser (sign in there with the same email + password).
  var ONB_URL = 'https://kcjunkhaulers.com/crew-portal.html';
  function onbAppCard() {
    return '<button type="button" class="back" data-onbback="1">‹ Back</button><h1>Onboarding</h1><div class="card"><p style="margin:0 0 12px">Onboarding opens on the website. Sign in there with the same email and password, sign your paperwork, then come back to the app.</p>' +
      '<a class="cta wide" href="' + ONB_URL + '" target="_blank" rel="noopener">Open Onboarding in Browser</a><p class="sub" style="margin:8px 0 0">About 10 minutes. Have your bank and tax info handy.</p></div>';
  }
  document.addEventListener('click', function (e) { var b = e.target.closest && e.target.closest('[data-onbback]'); if (b) { e.preventDefault(); show('in'); draw(); } });
  function startOnb() {
    if (APP) { show('onb'); $('me').hidden = true; $('onbv').innerHTML = onbAppCard(); window.scrollTo(0, 0); return; }
    if (!window.KCJH_ONB) return;
    show('onb'); $('me').hidden = true;
    window.KCJH_ONB.open({ el: $('onbv'), api: api, onClose: function (out) { if (out) return signedOut(); show('in'); draw(); }, onDone: function () { show('loading'); load(); go('jobs'); },
      // 12/22 no passwords: a paperwork redo is confirmed with Face ID right before Submit, or (no passkey) started from a fresh emailed link
      verify: function () { return STEP ? STEP.verify(api) : Promise.resolve({ ok: false, error: 'nokey' }); },
      sendLink: function () { return post({ type: 'crew_login', email: (D && D.profile && D.profile.email) || '' }); },
      face: IOS ? 'Face ID' : 'your fingerprint',
      onPhotoSaved: function (p) { if (D && p) { D.photo = p; D.needPhoto = false; } } }); // 12/22: the face photo is taken inside onboarding now
  }
  document.addEventListener('click', function (e) { var b = e.target.closest && e.target.closest('[data-onbstart]'); if (b) { e.preventDefault(); startOnb(); } });
  // Only the owner archives straight from the list; a crew lead opens the request first (his call 12/17).
  var OWNER = function () { return /^KCJH-001$/i.test(String((D && D.kcjhId) || '').trim()); };
  function reqRow(x) {
    return OWNER() ? '<div class="rowx">' + jrow(x) + '<button type="button" class="cta2" data-arch="' + esc(x.rid) + '" aria-label="Archive ' + esc(x.first) + '">Archive</button></div>' : jrow(x);
  }
  function jrow(x) {
    // Date + time up front (his call 12/17): scheduled visit if there is one, else when they asked.
    var sub = when(x);
    return '<button type="button" class="row" data-item="' + esc(x.id) + '"><span><b>' + esc(x.first + (x.city ? ' · ' + x.city : '')) + '</b><small style="color:var(--ink);font-weight:600">' + esc(sub) + '</small></span><span class="r">' + stat(x) + '</span></button>';
  }
  function when(x) {
    return x.kind === 'job' ? 'Today · ' + hhmm(x.time).t + ' ' + hhmm(x.time).ap + ' · job #' + x.num
      : x.when ? x.when.d + ' · ' + hhmm(x.when.t).t + ' ' + hhmm(x.when.t).ap + (x.jnum ? ' · job #' + x.jnum : '')
      : 'Asked ' + x.date + ' · ' + x.src + ' · not scheduled';
  }
  var MEDIT = null, MHOME = false;
  function meetCard(j) {
    var h = '<div class="card shift"><b>' + esc(j.date + ' · ' + j.start) + '</b><small style="display:block;color:var(--mute);font-size:13px">' + esc(j.area + ' · ' + (j.crew ? j.crew + ' crew on it' : 'no crew yet')) + '<br>Meet point: ' + esc(j.meet || 'not set') + '</small>';
    if (MEDIT !== j.id) return h + '<div class="btns"><button type="button" class="cta2" data-meet="' + esc(j.id) + '">' + (j.meet ? 'Change' : 'Set Meet Point') + '</button></div></div>';
    return h + '<div class="btns"><button type="button" class="cta2' + (MHOME ? ' on' : '') + '" data-meethome="1" aria-pressed="' + MHOME + '">McCoy\'s</button><button type="button" class="cta2' + (MHOME ? '' : ' on') + '" data-meethome="0" aria-pressed="' + !MHOME + '">Near the job</button></div>' +
      '<label class="fld">' + (MHOME ? 'McCoy\'s address' : 'Spot near the job (not their address)') + '<input id="cmeet" type="text" maxlength="140" placeholder="' + (MHOME ? 'Street, city' : 'e.g. QuikTrip, 75th & Metcalf') + '" value="' + esc(MHOME ? (T.home || '') : (j.meet && j.meet !== T.home ? j.meet : '')) + '"></label>' +
      '<div class="btns"><button type="button" class="cta" data-meetsave="' + esc(j.id) + '">Save' + (j.crew ? ' + Tell Crew' : '') + '</button><button type="button" class="cta2" data-meet="">Cancel</button></div></div>';
  }
  function saveMeet(b, id) {
    var v = ($('cmeet') && $('cmeet').value || '').trim(); if (!v) { $('cmeet').focus(); return; }
    b.disabled = true; b.textContent = 'Saving…';
    api({ type: 'crew_meet', id: id, meet: v, home: MHOME }).then(function (r) {
      if (r && r.auth === false) return signedOut();
      if (r && r.stepup) return; // needStep() locked the screen: confirm it's you, then save again
      if (r && r.ok) { (T.shifts || []).forEach(function (x) { if (x.id === id) x.meet = r.meet; }); if (MHOME) T.home = r.meet; MEDIT = null; keep(); }
      else { b.disabled = false; b.textContent = (r && r.error) || 'Try again'; }
    });
  }
  function shift(j, mine) {
    return '<div class="card shift" data-id="' + esc(j.id) + '"><b>' + esc(j.date + ' · ' + j.start) + '</b><small style="display:block;color:var(--mute);font-size:13px">' + esc(j.area + (j.pay ? ' · ' + j.pay : '')) + (j.load || j.hrs ? '<br>' + esc([j.load, j.hrs ? 'about ' + j.hrs + ' hrs' : ''].filter(String).join(' · ')) : '') + (mine && j.meet ? '<br>Meet point: ' + esc(j.meet) : '') + '</small>' + nearLine(j) + '<div class="btns">' +
      (mine ? '<button type="button" class="cta2" data-drop="' + esc(j.id) + '">Can\'t Make It</button>' : '<button type="button" class="cta" data-claim="' + esc(j.id) + '">Claim It</button><button type="button" class="cta2" data-pass="' + esc(j.id) + '">Pass</button>') + '</div></div>';
  }
  function calLink(j) {
    if (!j.iso) return '';
    var hm = String(j.start || '').replace(/\D/g, ''); var pm = /pm/i.test(j.start); if (hm.length === 3) hm = '0' + hm;
    if (hm.length === 4 && pm && +hm.slice(0, 2) < 12) hm = String(+hm.slice(0, 2) + 12) + hm.slice(2);
    var t = hm.length === 4 ? 'T' + hm + '00' : '', t2 = hm.length === 4 ? 'T' + ('0' + Math.min(23, +hm.slice(0, 2) + 3)).slice(-2) + hm.slice(2) + '00' : '';
    return 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + encodeURIComponent('KCJH job: ' + j.area) + '&dates=' + (t ? j.iso + t + '/' + j.iso + t2 : j.iso + '/' + j.iso) +
      '&ctz=America/Chicago&details=' + encodeURIComponent('Meet point: ' + (j.meet || 'we will text you') + (j.notes ? '\n' + j.notes : ''));
  }

  /* ---------- confirm sheet (no browser pop-ups) ---------- */
  var sheetYes = null, sheetBack = null;
  function sheetClose() { $('sheet').hidden = true; if (sheetBack && document.body.contains(sheetBack)) sheetBack.focus(); sheetBack = null; } // a11y 12/19: focus goes back to what opened it
  function ask(title, text, yes, fn) { sheetBack = document.activeElement; $('shh').textContent = title; $('shp').textContent = text; $('shy').textContent = yes; sheetYes = fn; $('sheet').hidden = false; $('shy').focus(); }
  $('shn').addEventListener('click', function () { sheetYes = null; sheetClose(); });
  $('shy').addEventListener('click', function () { var f = sheetYes; sheetYes = null; sheetClose(); if (f) f(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !$('sheet').hidden) { sheetYes = null; sheetClose(); } });

  /* ---------- actions ---------- */
  function openItem(id) {
    if (id === 'other') { if (c.key !== 'other') { c = freshCalc('other'); saveCalc(); } return go('price'); }
    var x = byId(id); if (!x) return;
    if (c.key !== x.id) seed(x);
    var pk0 = x.qid || x.rid; if (PH[pk0] && PH[pk0].bad) delete PH[pk0];
    go(hasEst(x) ? 'est' : isPaid(x) ? 'pay' : 'price'); // 12/22: prepaid jobs open their quote too, with Add Items in place of Change Price
  }
  function finish() {
    var x = cur(), ls = lines(), tot = total(ls), who = x ? x.first : c.cust;
    ask('Finish ' + (who || 'this job') + ' for ' + money(tot) + '?', (c.pay === 'card' ? 'Card. We email them the invoice with a pay link.' : c.pay === 'check' ? 'Check #' + c.chk + '.' : 'Cash.') + (x && x.inv ? ' Invoice #' + x.inv.num + ' gets these lines.' : ''), 'Yes, Finish', function () {
      busy = true; keep();
      api({ type: 'crew_finish', job: x && x.kind === 'job' ? x.num : '', req: x && x.kind === 'req' ? x.rid : '', customer: who, lines: ls, military: !!c.mil, method: c.pay, check: c.chk, email: c.pay === 'card' ? String(c.email || '').trim() : '' }).then(function (r) {
        busy = false;
        if (r && r.ok) {
          DONE = { practice: !!r.practice, lines: Array.isArray(r.lines) ? r.lines : ls, ck: ckey(x), label: x ? (x.kind === 'job' || x.jnum ? 'Job #' + (x.num || x.jnum) + ' ' : '') + who : who, who: who, total: r.total, method: r.method, invoice: r.invoice || '', emailed: !!r.emailed, rebuilt: !!r.rebuilt, quote: r.quote || '', chk: c.chk, pay: /^https:/.test(r.pay || '') ? r.pay : '', to: r.to || '' };
          if (x && !x.practice) markFinished(x.id); c = freshCalc(); saveCalc(); go('done'); refreshToday();
          if (r.practice && r.method !== 'card') pracMail('paid'); // cash/check: paid on the spot, so the receipt follows right away
          return;
        }
        if (r && r.auth === false) return signedOut();
        if (r && r.stepup) return;
        keep(); $('ferr').textContent = r && r.net ? 'No signal? Your numbers are saved on this phone. Try again in a minute.' : 'That didn\'t go through. Your numbers are saved. Try again, or text Matthew the total.';
      });
    });
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('button'); if (!b || !$('in').contains(b) && !$('dock').contains(b)) return;
    var g = function (a) { return b.getAttribute(a); };
    if (g('data-tab')) { go(g('data-tab')); if (g('data-tab') === 'hours') loadHours(); if (g('data-tab') !== 'hours' && LEAD && g('data-tab') !== 'rules') refreshToday(); return; }
    if (g('data-go')) { if (g('data-go') === 'pay' && b.disabled) return; return go(g('data-go')); }
    if (g('data-item')) return openItem(g('data-item'));
    if (g('data-ppay')) { b.disabled = true; b.textContent = 'Processing…'; return setTimeout(function () { if (DONE) { DONE.approved = true; pracMail('paid'); } keep(); }, 1200); }
    if (b.hasAttribute('data-cedit')) { var cf = g('data-cedit'), kx = V === 'done' ? DONE && DONE.ck : (cur() ? ckey(cur()) : null); CEDIT = cf && kx ? { k: kx, where: V === 'done' ? 'bottom' : 'top', f: cf } : null; return keep(); }
    if (g('data-csave')) { var cy = V === 'done' ? null : cur(); return csave(b, g('data-csave'), cy ? ckey(cy) : DONE && DONE.ck, cy ? (cy.kind === 'job' || cy.jnum ? 'Job #' + (cy.num || cy.jnum) + ' ' : '') + cy.first : DONE && DONE.label); }
    if (g('data-clock')) { var cx = V === 'done' ? null : cur(); return clock(b, g('data-clock'), cx ? ckey(cx) : DONE && DONE.ck, cx ? (cx.kind === 'job' || cx.jnum ? 'Job #' + (cx.num || cx.jnum) + ' ' : '') + cx.first : DONE && DONE.label); }
    if (g('data-hours')) return openHours();
    if (g('data-meet') != null) { MEDIT = g('data-meet') || null; MHOME = !!(T && T.home); return keep(); }
    if (g('data-meethome') != null) { MHOME = g('data-meethome') === '1'; return keep(); }
    if (g('data-meetsave')) return saveMeet(b, g('data-meetsave'));
    if (g('data-claim')) return claim(b, g('data-claim'));
    if (g('data-pass')) return ask('Pass on this job?', 'It comes off your list and you won\'t get asked again.', 'Yes, Pass', function () { pass(b, g('data-pass'), false); });
    if (g('data-drop')) return ask('Drop this job?', 'We\'ll offer it to the rest of the crew and let Matthew know.', 'Yes, Drop It', function () { pass(b, g('data-drop'), true); });
    if (b.id === 'fin') return finish();
    if (g('data-arch')) { var ar = g('data-arch'), ax = byId('r:' + ar); return ask('Archive ' + ((ax && ax.first) || 'this request') + '?', 'In Jobber this archives the request and its quote and closes the job. Invoices are never touched. Nothing is deleted, and you can put the request back from Jobs.', 'Yes, Archive', function () {
      api({ type: 'crew_archive', req: ar }).then(function (r) {
        if (r && r.auth === false) return signedOut();
        if (r && r.stepup) return;
        if (!r || !r.ok) return err($('aerr') ? 'aerr' : 'uerr', 'Couldn\'t archive it. Try again.');
        var y = (T.reqs || []).filter(function (q) { return q.rid === ar; })[0]; jmsg(r.msg || 'Archived in Jobber.');
        T.reqs = (T.reqs || []).filter(function (q) { return q.rid !== ar; }); if (y) T.arch = [y].concat(T.arch || []);
        if (c.key === 'r:' + ar) { c = freshCalc(); saveCalc(); }
        if (V === 'jobs') keep(); else go('jobs');
      });
    }); }
    if (g('data-unarch')) { b.disabled = true; return api({ type: 'crew_archive', req: g('data-unarch'), undo: true }).then(function (r) {
      if (r && r.auth === false) return signedOut();
      if (r && r.stepup) return;
      if (!r || !r.ok) { b.disabled = false; return err('uerr', 'Couldn\'t put it back. Try again.'); }
      jmsg(r.msg || 'Put back in Jobber.'); T.arch = T.arch.filter(function (q) { return q.rid !== g('data-unarch'); }); keep(); refreshToday();
    }); }
    if (g('data-requote')) { seed(cur()); return keep(); }
    if (g('data-reset')) return ask('Start over?', 'This clears the loads and add-ons for this job.', 'Yes, Start Over', function () { var x = cur(); if (x) seed(x); else { c = freshCalc('other'); saveCalc(); } keep(); });
    // Tap a selected size again to unselect it (Full trailer keeps stacking; its ✕ removes one), then pick another (his call 12/17).
    if (g('data-load') && g('data-load') !== 'f' && b.getAttribute('aria-pressed') === 'true') { var uk = g('data-load'), ui = -1; c.loads.forEach(function (o, i) { if (o.k === uk) ui = i; }); if (ui >= 0) c.loads.splice(ui, 1); }
    else if (g('data-load')) { var k = g('data-load'); if (k !== 'f') c.loads = c.loads.filter(function (o) { return o.k === 'f'; }); c.loads.push({ k: k, h: false }); c.loads.sort(function (p, q) { return (q.k === 'f') - (p.k === 'f'); }); }
    else if (g('data-heavy') != null) { var o = c.loads[+g('data-heavy')]; if (o) o.h = !o.h; }
    else if (g('data-rm') != null) c.loads.splice(+g('data-rm'), 1);
    else if (g('data-xrm') != null) c.extra.splice(+g('data-xrm'), 1);
    else if (g('data-add')) { var a = g('data-add'); c.adds[a] = Math.max(0, (+c.adds[a] || 0) + +g('data-d')); }
    else if (g('data-pay')) c.pay = g('data-pay');
    else return;
    saveCalc(); keep();
  });
  function onField(e) {
    var t = e.target, id = t.id; if (!$('in').contains(t)) return;
    if (id === 'ccust') c.cust = t.value.trim();
    else if (id === 'cemail') c.email = t.value;
    else if (id === 'jnote') { var jk = V === 'done' ? DONE && DONE.ck : ckey(cur()); if (jk) JNOTE[jk] = t.value; }
    else if (id === 'cchk') c.chk = t.value.replace(/[^0-9A-Za-z-]/g, '');
    else if (id === 'chaznote') c.haznote = t.value.trim();
    else if (id === 'cdemonote') c.demonote = t.value.trim();
    else if (id === 'cdnote') c.dnote = t.value.trim();
    else if (id === 'cdemo') c.demo = Math.max(0, Math.round(+t.value || 0));
    else if (id === 'cdisc') c.disc = Math.min(100, Math.max(0, Math.round(+t.value || 0)));
    else if (id === 'ctrip') c.trip = +t.value || 0;
    else if (id === 'chaz') c.haz = t.checked;
    else if (id === 'cmil') c.mil = t.checked;
    else return;
    saveCalc();
    if (e.type === 'change' || t.type === 'number' || id === 'cchk' || id === 'ccust' || id === 'cdnote') { // refresh the total + button without losing the keyboard
      var r = VIEWS[V](); $('act').innerHTML = r[1] || '';
      if (e.type === 'change' && (t.type === 'checkbox' || t.tagName === 'SELECT')) keep();
    }
  }
  document.addEventListener('input', onField); document.addEventListener('change', onField);

  function claim(b, id) {
    b.disabled = true; b.textContent = 'Claiming…';
    api({ type: 'crew_claim', id: id }).then(function (r) {
      if (r && r.auth === false) return signedOut();
      if (r && r.error === 'onboard') { b.textContent = 'Finish onboarding first'; return startOnb(); }
      if (r && r.error === 'license') { b.textContent = 'Add your license first'; if (D) { D.needLicense = true; render(D); } history.pushState({ v: V }, ''); show('prof'); var lc = $('licCard'); if (lc) lc.scrollIntoView(); return; } // 12/22 owner: legacy crew too
      if (r && r.error === 'registry') { b.textContent = 'Registry check not done yet'; if (D) D.registry = 'pending'; return; } // 12/22: the Jobs and Today cards explain it
      if (r && r.error === 'photo') { b.textContent = 'Add your photo first'; history.pushState({ v: V }, ''); show('prof'); var pc = $('photoCard'); if (pc) pc.scrollIntoView(); return; }
      b.textContent = r && r.ok ? 'You\'re on!' : r && r.net ? 'No signal, checking…' : 'Taken'; setTimeout(load, 1000);
    });
  }
  function pass(b, id, drop) {
    b.disabled = true; b.textContent = drop ? 'Dropping…' : 'Saving…';
    api({ type: 'crew_decline', id: id }).then(function (r) { if (r && r.auth === false) return signedOut(); if (V === 'claim') { V = 'jobs'; history.replaceState({ v: 'jobs', k: c.key }, ''); } setTimeout(load, 600); });
  }

  /* ---------- hours ---------- */
  var HOURS = null;
  function loadHours() {
    api({ type: 'crew_hourslog' }).then(function (r) {
      if (r && r.auth === false) return signedOut();
      HOURS = r && r.ok ? r.weeks || [] : false; if (V === 'hours') keep();
    });
  }
  function openHours() {
    var name = (D && D.profile && D.profile.name) || '';
    $('hoursFr').src = 'crew-hours.html?name=' + encodeURIComponent(name);
    $('hoursOv').hidden = false; document.body.style.overflow = 'hidden';
  }
  window.addEventListener('message', function (e) {
    if (e.origin !== location.origin || !e.data || !e.data.kcjhTimesheetClose) return;
    $('hoursOv').hidden = true; $('hoursFr').src = 'about:blank'; document.body.style.overflow = '';
    if (e.data.refresh) { loadHours(); go('hours'); }
  });

  /* ---------- 12/22 crew app: job location, alerts, Face ID check for leads ---------- */
  var CLAIM = '', PEND = '', LOCK = null, KEYOK = false, OFFER = false, LASTLOAD = 0;
  if (STEP) STEP.available().then(function (v) { KEYOK = !!v; });
  function t12(s) { var x = hhmm(s); return x.ap ? x.t + ' ' + x.ap : String(s || ''); }
  // "Near A & B" links to the intersection on Google Maps (never the house). No intersection found = city + ZIP only.
  var NEAR_RE = /^https:\/\/www\.google\.com\/maps\/search\/\?api=1&query=/;
  function nearLine(j) {
    if (j && j.near && NEAR_RE.test(j.nearUrl || '')) return '<a class="near" target="_blank" rel="noopener" href="' + esc(j.nearUrl) + '"><span>Near ' + esc(j.near) + (j.place ? '<small>' + esc(String(j.place).replace(/\s*\d{5}(-\d{4})?$/, '')) + '</small>' : '') + '</span><span class="go">Map ›</span></a>';
    return j && j.place ? '<p class="sub" style="margin:8px 0 0">' + esc(j.place) + '</p>' : '';
  }
  function needStep(r) {
    LOCK = { keys: (r && r.keys) || (LOCK && LOCK.keys) || (D && D.keys) || 0 }; if (STEP) STEP.clear();
    if (LEAD) { T = { lock: true, jobs: [], reqs: [], arch: [], shifts: [], home: '', clock: {} }; busy = false; if (/^(est|price|pay|done)$/.test(V)) go('today'); else if (!$('in').hidden) keep(); }
  }
  function lockCard() {
    var keys = LOCK && LOCK.keys, IOSX = PUSH ? PUSH.ios : IOS;
    var h = '<div class="card today" id="lockCard"><div class="lbl">Confirm it\'s you</div><p style="margin:8px 0 0;font-size:17px">Customer names, addresses and phones stay locked until you confirm. Once a day.</p>';
    if (OFFER) return h + '<p class="sub" style="margin:12px 0 0"><b>Unlocked.</b> Set up ' + (IOSX ? 'Face ID' : 'your fingerprint') + ' now? Your password stops working after that, and ' + (IOSX ? 'Face ID' : 'your fingerprint') + ' becomes your sign-in.</p><button type="button" class="cta wide" style="margin-top:10px" data-addkey="1">Set Up ' + (IOSX ? 'Face ID' : 'Fingerprint') + '</button><button type="button" class="cta2 wide" data-addkey="">Not Now</button><p class="err" id="ulerr" role="alert"></p></div>';
    if (KEYOK && keys) h += '<button type="button" class="cta wide" style="margin-top:12px" data-unlock="key">Use ' + (IOSX ? 'Face ID' : 'Fingerprint') + '</button>';
    // 12/22 no passwords: the old password works here only until this lead sets up Face ID. No passkey on this phone = recovery by link.
    if (D && D.legacyPw) return h + '<form id="unlockPw" style="margin-top:12px" novalidate><input type="email" autocomplete="username" hidden value="' + esc((D && D.profile && D.profile.email) || '') + '"><label class="fld">Password<input id="ulpw" type="password" autocomplete="current-password" maxlength="100"></label>' +
      '<button type="submit" class="cta2 wide" style="margin-top:10px">Unlock with Password</button></form><p class="err" id="ulerr" role="alert"></p></div>';
    return h + '<p class="sub" style="margin:12px 0 0">' + (keys ? 'New phone?' : 'No ' + (IOSX ? 'Face ID' : 'fingerprint') + ' set up yet?') + ' Email yourself a sign-in link, open it on this phone, then tap Set Up ' + (IOSX ? 'Face ID' : 'Fingerprint') + '.</p>' +
      '<button type="button" class="cta2 wide" style="margin-top:10px" data-unlock="link">Email Me a Sign-In Link</button><p class="err" id="ulerr" role="alert"></p></div>';
  }
  function unlocked(r) {
    LOCK = { keys: (r && r.keys != null) ? r.keys : (LOCK && LOCK.keys) || 0 }; T = null; keep(); refreshToday();
    if (D && D.canTitle) api({ type: 'crew_data' }).then(function (d) { if (d && d.ok && d.team && D) { D.team = d.team; D.teamLocked = undefined; team(D); } }); // 12/22 M1: crew list comes after the check
  }
  function ulerr(t) { var e = $('ulerr'); if (e) e.textContent = t; }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-unlock],[data-addkey]'); if (!b || !STEP) return;
    if (b.getAttribute('data-unlock') === 'link') {
      b.disabled = true; ulerr('');
      post({ type: 'crew_login', email: (D && D.profile && D.profile.email) || '' }).then(function (r) { ulerr(r && r.ok ? 'Sent. Open the link in your email on this phone within 15 minutes.' : 'Couldn\'t send it. Check your signal and try again.'); });
    } else if (b.hasAttribute('data-unlock')) {
      b.disabled = true; ulerr('');
      STEP.verify(api).then(function (r) { b.disabled = false; if (r && r.auth === false) return signedOut(); if (r && r.ok) return unlocked(r); ulerr(r && r.error === 'cancel' ? 'Cancelled. Try again.' : r && r.error === 'busy' ? 'Too many tries. Wait a few minutes.' : 'That didn\'t work. Try again, or text Matthew.'); });
    } else if (b.getAttribute('data-addkey') === '1') {
      b.disabled = true; ulerr('');
      STEP.addKey(api).then(function (r) { b.disabled = false; if (r && r.ok) { OFFER = false; LOCK = { keys: r.keys || 1 }; keep(); return; } ulerr(r && r.error === 'cancel' ? 'Cancelled. You can set it up tomorrow.' : 'Setup didn\'t finish. You can try again tomorrow.'); });
    } else { OFFER = false; keep(); }
  });
  document.addEventListener('submit', function (e) {
    if (!e.target || e.target.id !== 'unlockPw' || !STEP) return; e.preventDefault();
    var pw = $('ulpw').value, b = e.target.querySelector('button[type=submit]'); if (!pw) return ulerr('Enter your password.');
    b.disabled = true; ulerr('');
    STEP.password(api, pw).then(function (r) {
      b.disabled = false; if (r && r.auth === false) return signedOut();
      if (r && r.ok) { $('ulpw').value = ''; OFFER = KEYOK && !r.keys; return unlocked(r); }
      ulerr(r && r.error === 'locked' ? 'Too many tries. Wait 15 minutes.' : r && r.error === 'bad' ? 'Wrong password. Try again.' : 'Couldn\'t reach the server. Try again.');
    });
  });
  // Job alerts: Profile card + a Today reminder until this phone has them.
  var ASTATE_TXT = {
    install: '<div class="note">On iPhone: tap Share, then Add to Home Screen. Open KCJH Crew from your home screen and turn alerts on there.</div>',
    denied: '<div class="note wn">Alerts are blocked for this app. Turn on notifications for KCJH Crew in your phone\'s Settings, then come back.</div>',
    unsupported: '<p class="sub" style="margin:8px 0 0">This browser can\'t show job alerts. You still get every job by email.</p>',
    soon: '<p class="sub" style="margin:8px 0 0">Phone alerts are coming soon. You get every job by email.</p>'
  };
  function alertsCard(d) {
    var st = PUSH ? PUSH.state() : 'unsupported', a = d.alerts || { phone: true, email: true };
    var h = '<div class="card" id="alertsCard"><h2 class="th">Job alerts</h2>';
    if (!(d.profile && d.profile.onboarded)) return h + '<p class="sub" style="margin:0">Finish onboarding to get job alerts.</p></div>';
    h += '<label class="step" style="cursor:pointer"><span>Phone alerts<small>New jobs on your lock screen</small></span><input type="checkbox" id="aPhone"' + (a.phone ? ' checked' : '') + '></label>' +
      '<label class="step" style="cursor:pointer"><span>Email alerts<small>The backup. Stays on until a phone has alerts.</small></span><input type="checkbox" id="aEmail"' + (a.email ? ' checked' : '') + '></label>';
    if (st === 'on') h += '<p class="sub" style="margin:8px 0 0"><b>On for this phone.</b>' + (a.phone ? '' : ' Phone alerts are switched off above.') + '</p><button type="button" class="linkbtn" data-push="off">Turn off alerts on this phone</button>';
    else if (st === 'off') h += '<button type="button" class="cta wide" style="margin-top:10px" data-push="on">Turn On Alerts on This Phone</button>';
    else h += ASTATE_TXT[st] || '';
    if (PUSH && PUSH.canInstall()) h += '<button type="button" class="cta2 wide" style="margin-top:10px" data-push="install">Install the Crew App</button>';
    return h + '<p class="sub" id="aMsg" role="status" aria-live="polite"></p></div>';
  }
  function redrawAlerts(msg) { var el = $('alertsCard'); if (el && D) { el.outerHTML = alertsCard(D); if (msg && $('aMsg')) $('aMsg').textContent = msg; } if (!$('in').hidden && V === 'today') keep(); }
  function alertPrompt() {
    var st = PUSH ? PUSH.state() : 'unsupported'; if (!onb() || (st !== 'off' && st !== 'install')) return '';
    try { if (Number(localStorage.getItem('kcjh_push_hide') || 0) > Date.now()) return ''; } catch (e) {}
    return '<div class="card"><div class="lbl">Job alerts</div><p style="margin:8px 0 0">Get new jobs on your lock screen the minute they post. Email stays on too.</p>' +
      (st === 'off' ? '<button type="button" class="cta2 wide" style="margin-top:10px" data-push="on">Turn On Job Alerts</button>' : ASTATE_TXT.install) +
      '<button type="button" class="linkbtn" data-push="hide">Not now</button><p class="sub" id="aMsg2" role="status" aria-live="polite"></p></div>';
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-push]'); if (!b || !PUSH) return;
    var k = b.getAttribute('data-push'), say = function (t) { var m = $('aMsg2') || $('aMsg'); if (m) m.textContent = t; };
    if (k === 'hide') { try { localStorage.setItem('kcjh_push_hide', String(Date.now() + 7 * 864e5)); } catch (x) {} return keep(); }
    if (k === 'install') return PUSH.install();
    b.disabled = true;
    if (k === 'off') return PUSH.off(api).then(function () { redrawAlerts('Alerts are off for this phone.'); });
    say('Turning on…');
    PUSH.enable(api).then(function (r) { // must start inside the tap (iPhone permission rule)
      b.disabled = false;
      if (r && r.auth === false) return signedOut();
      if (r && r.ok) { if (D && r.alerts) D.alerts = r.alerts; return redrawAlerts('Alerts are on for this phone.'); }
      say(r && r.error === 'denied' ? 'Alerts were not allowed. Turn on notifications for KCJH Crew in your phone\'s Settings.' : r && r.error === 'onboard' ? 'Finish onboarding first.' : 'That didn\'t work. Try again in a minute.');
    });
  });
  document.addEventListener('change', function (e) {
    var t = e.target; if (!t || (t.id !== 'aPhone' && t.id !== 'aEmail')) return;
    var p = $('aPhone'), m = $('aEmail'); p.disabled = m.disabled = true;
    api({ type: 'crew_alerts', phone: !!p.checked, email: !!m.checked }).then(function (r) {
      p.disabled = m.disabled = false;
      if (r && r.auth === false) return signedOut();
      if (r && r.ok) { D.alerts = r.alerts; redrawAlerts(!r.alerts.email && !(r.alerts.phone && r.devices) ? 'Saved. Email stays on until a phone has alerts.' : 'Saved.'); }
      else { t.checked = !t.checked; var x = $('aMsg'); if (x) x.textContent = 'Not saved. Try again.'; }
    });
  });
  if (PUSH) PUSH.onMessage(function (msg) {
    if (msg.install) return redrawAlerts();
    if (msg.job) { PEND = msg.job; if (getS()) load(); return; }
    if (msg.push && D && getS() && !$('in').hidden && /^(today|jobs|claim)$/.test(V)) load(); // new job posted while the app is open
  });
  // Back in the app after a while (or after onboarding on the website): fresh data, without leaving the screen they're on.
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState !== 'visible' || !D || !getS() || $('in').hidden || !/^(today|jobs|claim)$/.test(V) || busy) return;
    if (Date.now() - LASTLOAD > 120000) load();
  });

  /* ---------- sign-in, profile, data ---------- */
  var LEADS = ['KCJH-001', 'KCJH-002', 'TESTCREW-LEAD', 'TEST-LEAD']; // server checks again
  var initials = function (n) { return String(n || '').trim().split(/\s+/).map(function (w) { return w.charAt(0); }).slice(0, 2).join('').toUpperCase() || '?'; };
  // 12/19 speed fix: keep the last profile + jobs on this phone (tied to this sign-in) so the
  // screen shows instantly, then refresh from the backend in the background.
  var XKEY = 'kcjh_crewcache';
  function cacheGet() { try { var c = JSON.parse(localStorage.getItem(XKEY) || 'null'); return c && c.s === getS() ? c : null; } catch (e) { return null; } }
  function cachePut(k, v) { try { var c = cacheGet() || { s: getS() }; c[k] = v; c.at = Date.now(); localStorage.setItem(XKEY, JSON.stringify(c)); } catch (e) {} }
  function signedOut() { localStorage.removeItem(KEY); sessionStorage.removeItem(KEY); localStorage.removeItem(XKEY); if (STEP) STEP.clear(); T = null; LOCK = null; show('out'); }
  function refreshToday() {
    if (!LEAD) return;
    api({ type: 'crew_today' }).then(function (r) {
      if (r && r.auth === false) return signedOut();
      if (r && r.stepup) return; // needStep() already locked the screen
      T = r && r.ok ? { jobs: r.jobs || [], reqs: r.reqs || [], arch: r.arch || [], shifts: r.shifts || [], home: r.home || '', clock: r.clock || {}, err: r.err } : { jobs: [], reqs: [], shifts: [], home: '', err: 1 };
      // 12/22: customer jobs are no longer saved on the phone (only kept in memory while the page is open).
      if (/today|jobs/.test(V)) keep();
    });
  }
  // 12/19 owner: Matthew + McCoy set titles; Matthew (admin) sees and edits everyone. Every crew member adds a real face photo.
  var DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], TIMES = ['Mornings', 'Afternoons', 'Evenings'];
  function avHtml(photo, name) { return photo ? '<img src="' + esc(photo) + '" alt="">' : esc(initials(name)); }
  function checks(nm, all, have) { var h = String(have || '').split(/,\s*/); return '<div class="chips" role="group" aria-label="' + (nm === 'days' ? 'Days you can work' : 'Times you can work') + '">' + all.map(function (x) { return '<label class="chip"><input type="checkbox" name="' + nm + '" value="' + x + '"' + (h.indexOf(x) >= 0 ? ' checked' : '') + '> ' + x + '</label>'; }).join('') + '</div>'; }
  function profileCards(d) {
    var me = d.profile || {}, a = d.avail || {};
    var ph = '<div class="card" id="photoCard"><h2 class="th">Your face photo</h2>' +
      (d.photo ? '<p class="sub">On file. Take a new one any time.</p>' : '<p class="sub">' + (/reject/i.test(d.photoStatus || '') ? 'Your last photo was not accepted. Please take a new one.' : 'Required to claim jobs, so customers and crew know who is coming.') + '</p>') +
      '<p class="sub">Taken live with your camera. Face the camera in good light, no hat or sunglasses.</p>' +
      '<button type="button" class="cta2 wide" id="phTake">' + (d.photo ? 'Retake Photo' : 'Take Photo') + '</button>' +
      '<div id="phCam" hidden><div class="phwin"><video id="phVid" playsinline muted aria-label="Camera preview"></video></div><button type="button" class="cta wide" id="phSnap">Snap</button></div>' +
      '<div id="phPrev" hidden><img id="phImg" alt="Your new photo" class="phprev"><button type="button" class="cta wide" id="phSave">Save Photo</button><button type="button" class="cta2 wide" id="phTake2">Try Again</button></div>' +
      '<p class="sub" id="phMsg" role="status" aria-live="polite"></p></div>';
    var info = '<form class="card" id="meForm"><h2 class="th">My info</h2>' +
      '<label class="fld">Name you go by<input id="mGoes" autocomplete="nickname" maxlength="20" value="' + esc(d.goesBy || '') + '" placeholder="' + esc(me.first || '') + '"></label>' +
      '<label class="fld">Phone<input id="mPhone" type="tel" autocomplete="tel" value="' + esc(me.phone || '') + '"></label>' +
      '<div class="fld">Days you can work' + checks('days', DAYS, a.days) + '</div><div class="fld">Times you can work' + checks('times', TIMES, a.times) + '</div>' +
      '<button type="submit" class="cta wide">Save My Info</button><p class="sub" id="mMsg" role="status" aria-live="polite"></p>' +
      '</form>';
    return ph + info;
  }
  function team(d) {
    var el = $('team'), list = d.team; if (!el) return;
    if (d.canTitle && d.teamLocked) { el.hidden = false; el.innerHTML = '<h2 class="th">' + (d.owner ? 'Crew (admin)' : 'Crew titles') + '</h2><p class="sub" style="margin:0">Locked until you confirm it\'s you on the Today screen (once a day).</p>'; return; }
    if (!d.canTitle || !list || !list.length) { el.innerHTML = ''; el.hidden = true; return; }
    el.hidden = false; var mine = String(d.kcjhId || '').toUpperCase();
    el.innerHTML = '<h2 class="th">' + (d.owner ? 'Crew (admin)' : 'Crew titles') + '</h2>' + list.map(function (p) {
      var who = '<span class="av avs" aria-hidden="true">' + avHtml(p.photo, p.first) + '</span><span>' + esc(p.first) + ' <span class="tid">' + esc(p.id) + '</span></span>';
      var pick = p.owner || p.id.toUpperCase() === mine ? '<span class="tfix">' + esc(p.title) + '</span>' :
        '<select id="t_' + esc(p.id) + '" data-title="' + esc(p.id) + '" aria-label="Title for ' + esc(p.first) + '">' + ['Crew Leader', 'Crew'].map(function (t) { return '<option' + (t === p.title ? ' selected' : '') + '>' + t + '</option>'; }).join('') + '</select>';
      var rej = p.photo && !p.owner ? '<button type="button" class="linkbtn" data-phrej="' + esc(p.id) + '">Reject photo</button>' : (!p.photo && !p.owner ? '<span class="tid">No photo yet</span>' : '');
      if (!d.owner) return '<div class="trow"><span class="tw">' + who + '</span><span class="tr">' + pick + rej + '</span></div>';
      return '<details class="trow full"><summary><span class="tw">' + who + '</span><span class="tid">' + esc(p.title) + '</span></summary>' +
        (p.photo ? '<img class="phprev" src="' + esc(p.photo) + '" alt="Photo of ' + esc(p.first) + '">' : '') +
        '<dl class="pdl"><dt>Name</dt><dd>' + esc(p.name || '') + '</dd><dt>Email</dt><dd>' + esc(p.email || '-') + '</dd><dt>Onboarding</dt><dd>' + (p.onboarded ? 'Complete' : 'Not finished') + '</dd><dt>Days</dt><dd>' + esc(p.days || '-') + '</dd><dt>Times</dt><dd>' + esc(p.times || '-') + '</dd><dt>Photo</dt><dd>' + esc(p.photo ? (p.photoStatus || 'On file') : (p.photoStatus || 'None')) + '</dd><dt>License</dt><dd>' + esc(p.license || '-') + '</dd><dt>Registry</dt><dd>' + esc(p.registry || '-') + '</dd></dl>' +
        (p.owner ? '' : '<div class="trow"><span>Title</span><span class="tr">' + pick + '</span></div>') +
        '<label class="fld">Goes by<input data-ag="' + esc(p.id) + '" maxlength="20" value="' + esc(p.goesBy || '') + '"></label><label class="fld">Phone<input type="tel" data-ap="' + esc(p.id) + '" value="' + esc(p.phone || '') + '"></label>' +
        '<button type="button" class="cta2 wide" data-asave="' + esc(p.id) + '">Save ' + esc(p.first) + '</button>' + (p.photo && !p.owner ? '<button type="button" class="linkbtn" data-phrej="' + esc(p.id) + '">Reject photo</button>' : '') + '</details>';
    }).join('') + '<p class="sub" id="tmsg" role="status" aria-live="polite"></p>';
  }
  function tmsg(t) { var m = $('tmsg'); if (m) m.textContent = t; }
  function nosave(r) { return r && r.stepup ? 'Confirm it\'s you on the Today screen first, then try again.' : 'Not saved. Try again.'; }
  function teamBack(r) { if (r && r.team && D) { D.team = r.team; team(D); } }
  // 12/22 M1: the crew list (emails, phones) is never saved on the phone; only kept in memory while the page is open.
  function noTeam(d) { var o = {}; for (var k in d) if (Object.prototype.hasOwnProperty.call(d, k) && k !== 'team') o[k] = d[k]; if (d.canTitle) o.teamLocked = true; return o; }
  document.addEventListener('change', function (ev) {
    var sel = ev.target && ev.target.closest && ev.target.closest('select[data-title]'); if (!sel) return;
    var id = sel.getAttribute('data-title'), was = sel.value === 'Crew' ? 'Crew Leader' : 'Crew';
    sel.disabled = true; tmsg('Saving...');
    api({ type: 'crew_title', id: id, title: sel.value }).then(function (r) {
      sel.disabled = false;
      if (r && r.ok) { var v = sel.value; teamBack(r); tmsg('Saved: ' + id + ' is now ' + v + '.'); } else { sel.value = was; tmsg(nosave(r)); }
    });
  });
  document.addEventListener('click', function (ev) {
    var t = ev.target && ev.target.closest ? ev.target : null; if (!t) return;
    var rj = t.closest('[data-phrej]'), sv = t.closest('[data-asave]');
    if (rj) { var id = rj.getAttribute('data-phrej'); rj.disabled = true; tmsg('Rejecting...');
      api({ type: 'crew_photo_reject', id: id }).then(function (r) { rj.disabled = false; if (r && r.ok) { teamBack(r); tmsg(id + ' photo rejected. They\'ll be asked for a new one.'); } else tmsg(nosave(r)); }); }
    if (sv) { var i2 = sv.getAttribute('data-asave'), g = document.querySelector('[data-ag="' + i2 + '"]'), p = document.querySelector('[data-ap="' + i2 + '"]');
      sv.disabled = true; tmsg('Saving...');
      api({ type: 'crew_profile', id: i2, goesBy: g ? g.value : '', phone: p ? p.value : '' }).then(function (r) { sv.disabled = false; tmsg(r && r.ok ? 'Saved ' + i2 + '.' : r && r.stepup ? nosave(r) : r && r.error === 'phone' ? 'Phone needs 10 digits.' : r && r.error === 'goesBy' ? 'Goes by: one first name, letters only.' : 'Not saved. Try again.'); if (r && r.ok) load(); }); }
    if (t.closest('[data-prof]')) { var lic = t.closest('[data-prof]').getAttribute('data-prof') === 'lic'; $('me').click(); setTimeout(function () { var pc = $(lic ? 'licCard' : 'photoCard'); if (pc) pc.scrollIntoView(); }, 50); }
    if (t.closest('#licSave')) saveLic();
    if (t.closest('#phTake') || t.closest('#phTake2')) startCam();
    if (t.closest('#phSnap')) snap();
    if (t.closest('#phSave')) savePhoto();
  });
  document.addEventListener('submit', function (ev) {
    if (!ev.target || ev.target.id !== 'meForm') return; ev.preventDefault();
    var f = ev.target, b = f.querySelector('button[type=submit]'), got = function (n) { return [].slice.call(f.querySelectorAll('input[name=' + n + ']:checked')).map(function (x) { return x.value; }); };
    b.disabled = true; $('mMsg').textContent = 'Saving...';
    api({ type: 'crew_profile', goesBy: $('mGoes').value, phone: $('mPhone').value, days: got('days'), times: got('times') }).then(function (r) {
      b.disabled = false;
      if (r && r.auth === false) return signedOut();
      $('mMsg').textContent = r && r.ok ? 'Saved.' : r && r.error === 'phone' ? 'Phone needs 10 digits.' : r && r.error === 'goesBy' ? 'Name you go by: one first name, letters only.' : 'Not saved. Try again.';
      if (r && r.ok) load();
    });
  });
  // 12/19 owner: photo comes only from the live camera (no uploads), so it is a real photo taken right then.
  var PHOTO = '', CAM = null, PH_ZOOM = 0.6, PH_UP = 0.08;
  function stopCam() { if (CAM) { CAM.getTracks().forEach(function (t) { t.stop(); }); CAM = null; } }
  function startCam() {
    $('phPrev').hidden = true; PHOTO = '';
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { $('phMsg').textContent = 'This browser can\'t open the camera. Open the crew page on your phone in Safari or Chrome.'; return; }
    $('phMsg').textContent = 'Opening your camera...';
    navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 1280 } }, audio: false }).then(function (st) {
      stopCam(); CAM = st; var v = $('phVid'); v.srcObject = st; v.play(); $('phCam').hidden = false; $('phMsg').textContent = 'Hold your phone at arm\'s length, eye level. Fit your face in the circle, then tap Snap.'; $('phSnap').focus();
    }).catch(function () { $('phMsg').textContent = 'Camera blocked. Allow camera access for kcjunkhaulers.com in your browser settings, then tap Take Photo again.'; });
  }
  function snap() {
    var v = $('phVid'), w = v.videoWidth, h = v.videoHeight; if (!w) return;
    // 12/23 owner: zoom in so the face fills the photo at arm's length (close-up selfies distort the face).
    // Crop = the middle ZOOM share of the square, a little above center; the preview (.phwin) shows the same crop.
    var sz = 320, c = document.createElement('canvas'), m = Math.min(w, h) * PH_ZOOM; c.width = c.height = sz;
    var sx = (w - m) / 2, sy = Math.max(0, (h - m) / 2 - m * PH_UP);
    var x = c.getContext('2d'); x.translate(sz, 0); x.scale(-1, 1); x.drawImage(v, sx, sy, m, m, 0, 0, sz, sz); // mirror, like a selfie
    var q = 0.85, out = c.toDataURL('image/jpeg', q); while (out.length > 44000 && q > 0.4) { q -= 0.1; out = c.toDataURL('image/jpeg', q); }
    stopCam(); $('phCam').hidden = true; PHOTO = out; $('phImg').src = out; $('phPrev').hidden = false; $('phMsg').textContent = 'Look good? Tap Save Photo.'; $('phSave').focus();
  }
  function savePhoto() {
    if (!PHOTO) return;
    $('phSave').disabled = true; $('phMsg').textContent = 'Saving...';
    api({ type: 'crew_photo', img: PHOTO, live: true }).then(function (r) {
      $('phSave').disabled = false;
      if (r && r.auth === false) return signedOut();
      if (r && r.ok) { $('phMsg').textContent = 'Saved. Thanks!'; PHOTO = ''; load(); } else $('phMsg').textContent = 'Not saved. Try again.';
    });
  }
  /* 12/22 owner: driver's license photo for crew onboarded before it was required (new crew add it inside onboarding).
   * Camera or photo library; KCJH_ONB.shrink makes a JPEG; kept only in memory until Save; the server stores it only in the LOCKED folder. */
  var LIC = '';
  function licCard(d) {
    if (!d.needLicense) return '';
    return '<div class="card" id="licCard"><h2 class="th">Your driver\'s license</h2><p class="sub">Required for every crew member. Take a photo of the front, or pick one from your photos. It goes only into your private, locked file.</p>' +
      (LIC ? '<img class="licprev" src="' + esc(LIC) + '" alt="Your driver\'s license photo">' : '') +
      '<label class="cta2 wide onb-file">' + (LIC ? 'Use a Different Photo' : 'Add License Photo') + '<input type="file" accept="image/*" id="licFile"></label>' +
      '<label class="tick"><input type="checkbox" id="licName"><span>The name on my license matches my legal name: ' + esc((d.profile || {}).name || '') + '.</span></label>' +
      '<button type="button" class="cta wide" id="licSave"' + (LIC ? '' : ' hidden') + '>Save License</button><p class="sub" id="licMsg" role="status" aria-live="polite"></p></div>';
  }
  document.addEventListener('change', function (ev) {
    var f = ev.target; if (!f || f.id !== 'licFile' || !f.files || !f.files[0] || !window.KCJH_ONB) return;
    $('licMsg').textContent = 'Getting your photo ready...';
    window.KCJH_ONB.shrink(f.files[0]).then(function (img) { LIC = img; var c = $('licCard'), nm = $('licName').checked; c.outerHTML = licCard(D); $('licName').checked = nm; $('licMsg').textContent = 'Got it. Make sure your name is easy to read, then tap Save License.'; },
      function (er) { f.value = ''; $('licMsg').textContent = window.KCJH_ONB.shrinkMsg(er); });
  });
  function saveLic() {
    if (!LIC) return; if (!$('licName').checked) { $('licMsg').textContent = 'Check the box if the name on your license matches.'; return; }
    $('licSave').disabled = true; $('licMsg').textContent = 'Saving...';
    withFresh(function () { return api({ type: 'crew_license', lic: LIC, nameOk: true }); }).then(function (r) { // 12/22 R4-3: replacing one on file needs Face ID
      $('licSave').disabled = false;
      if (r && r.auth === false) return signedOut();
      if (r && r.ok) { LIC = ''; $('licMsg').textContent = 'Saved. Thanks!'; return load(); }
      $('licMsg').textContent = r && (r.error === 'fresh' || r.error === 'verify' || r.error === 'cancel') ? 'A license is already on file. Changing it needs ' + FACE + ' on a phone already set up. No ' + FACE + '? Text Matthew.' : r && r.error === 'lic' ? 'That photo didn\'t work. Take a clear photo of the front.' : r && r.error === 'busy' ? 'Too many tries. Wait an hour, or text Matthew.' : 'Not saved. Check your signal and try again.';
    });
  }
  function licHomeCard() { return '<div class="card today"><div class="lbl">Add your driver\'s license</div><p style="margin:8px 0 0;font-size:17px">Needed for every crew member. A photo of the front, in your profile.</p></div>'; }
  function regCard() { return '<div class="card"><div class="lbl">Almost done</div><p style="margin:8px 0 0">Thanks, you\'re all submitted. We\'ll contact you shortly.</p></div>'; }
  function photoCard() { return '<div class="card today"><div class="lbl">Add your face photo</div><p style="margin:8px 0 0;font-size:17px">Needed before you can claim jobs. Takes a minute in your profile.</p></div>'; }
  function render(d, fromCache) {
    D = d; LEAD = typeof d.lead === 'boolean' ? d.lead : LEADS.indexOf(String(d.kcjhId || '').trim().toUpperCase()) >= 0; // 12/19: server title decides
    var me = d.profile || { name: d.first };
    $('pname').textContent = me.first || d.first || ''; // 12/19 owner: first names only on the crew page
    $('pid').textContent = d.title || 'Crew'; $('pid').hidden = false;
    team(d); $('mine').innerHTML = alertsCard(d) + licCard(d) + profileCards(d);
    if ($('keysCard')) $('keysCard').innerHTML = keysCard(d); // 12/22: Face ID devices replace Change Password
    if (LEAD && LOCK === null && d.keys != null) LOCK = { keys: d.keys };
    $('ini').innerHTML = avHtml(d.photo, me.first || d.first); $('ini2').innerHTML = avHtml(d.photo, me.first || d.first);
    $('pemail').textContent = me.email || '-'; $('pphone').textContent = me.phone || '-';
    $('pob').textContent = me.onboarded ? 'Complete (' + (d.mode === 'w2' ? 'W-2' : '1099') + ')' : 'Not finished yet';
    var obTop = $('obTop'); // 12/22: Start Onboarding sits at the top of Profile until it's done
    if (obTop) { obTop.hidden = !!me.onboarded; obTop.innerHTML = me.onboarded ? '' : '<p style="margin:0 0 10px">Sign your crew paperwork to claim jobs. About 10 minutes' + (APP ? ', on the website.' : ', right here.') + '</p><button type="button" class="cta wide" data-onbstart="1">Start Onboarding</button>'; }
    $('obBtn').innerHTML = !me.onboarded ? (obTop ? '' : '<button type="button" class="cta wide" data-onbstart="1">Start Onboarding</button>') :
      '<button type="button" class="cta2 wide" data-onbstart="1">Update My Forms</button><span class="sub" style="display:block;margin-top:6px">Address, bank or tax info changed? Redo and re-sign your paperwork here. The new signed copy replaces the old one.</span>'; // 12/19 owner: crew update their own forms // 12/19: in the crew page, not the old Google Form
    if (PEND && !fromCache) { CLAIM = PEND; PEND = null; V = 'claim'; history.pushState({ v: 'claim', k: c.key }, ''); } // 12/22: opened from a job alert
    show('in'); draw();
    if (!fromCache) { cachePut('D', noTeam(d)); LASTLOAD = Date.now(); if (PUSH && me.onboarded) PUSH.refresh(api); }
  }
  function load() {
    if (!getS()) return signedOut();
    var c = cacheGet();
    if (c && c.D && Date.now() - c.at < 7 * 864e5) { // instant: last saved screen, then fresh data below
      if (c.T || c.D.team) { delete c.T; c.D = noTeam(c.D); try { localStorage.setItem(XKEY, JSON.stringify(c)); } catch (e) {} } // 12/22: drop customer jobs and the crew list saved by older versions
      render(c.D, true);
      if (LEAD) refreshToday(); // start the jobs refresh now, alongside crew_data
    }
    api({ type: 'crew_data' }).then(function (d) {
      if (!d || !d.ok) { if (d && d.net) { if (!c) $('loading').textContent = 'No signal. Pull down to try again.'; return; } return signedOut(); }
      var wasLead = LEAD; render(d);
      if (!(c && c.D && wasLead && LEAD)) refreshToday();
    });
  }
  function err(id, m) { $(id).textContent = m || ''; $(id).hidden = !m; }
  var okEmail = function (v) { return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v); };
  /* ---------- 12/22 owner decision: NO PASSWORDS. Sign in with Face ID / fingerprint (passkey); backup = emailed one-time link,
   * then "Use Face ID to sign in next time?". An old password still works only until that person sets up Face ID. ---------- */
  var FACE = IOS ? 'Face ID' : 'fingerprint', FACEC = IOS ? 'Face ID' : 'Fingerprint';
  $('kgo').textContent = 'Sign In with ' + FACEC;
  $('lkey').textContent = 'Use ' + FACE + ' for this email';
  function signedIn(r) { putS(r.session, true); if (STEP && r.sv) STEP.put(r.sv); show('loading'); load(); }
  function keyLogin(email, btn, errId) {
    if (!STEP) return err(errId, 'This browser can\'t use ' + FACE + '. Use Email Me a Sign-In Link below.');
    err('kerr'); err('lerr'); btn.disabled = true;
    STEP.login(post, email, APP).then(function (r) {
      btn.disabled = false;
      if (r && r.ok && r.session) return signedIn(r);
      err(errId, r && r.error === 'nokey' ? 'This browser can\'t use ' + FACE + '. Use Email Me a Sign-In Link below.' :
        r && r.error === 'cancel' ? 'No ' + FACE + ' sign-in for the crew page on this phone yet? Use Email Me a Sign-In Link below, then set it up.' :
        r && r.error === 'busy' ? 'Too many tries. Wait a few minutes, or use Email Me a Sign-In Link below.' :
        r && r.net ? 'No signal. Check your connection and try again.' : 'That didn\'t sign you in. Try again, or use Email Me a Sign-In Link below.');
    });
  }
  $('kgo').addEventListener('click', function () { keyLogin('', this, 'kerr'); });
  $('lkey').addEventListener('click', function () { var email = $('lemail').value.trim(); if (!okEmail(email)) { $('lemail').focus(); return err('lerr', 'Enter your crew email first.'); } keyLogin(email, this, 'lerr'); });
  $('login').addEventListener('submit', function (e) {
    e.preventDefault(); err('lerr'); var email = $('lemail').value.trim();
    if (!okEmail(email)) { $('lemail').focus(); return err('lerr', 'Enter your crew email.'); }
    $('lgo').disabled = true; $('lgo').textContent = 'Sending…';
    post({ type: 'crew_login', email: email }).then(function (r) {
      $('lgo').disabled = false;
      if (!r || !r.ok) { $('lgo').textContent = 'Email Me a Sign-In Link'; return err('lerr', 'Couldn\'t reach the server. Check your signal and try again.'); }
      $('lgo').textContent = 'Send It Again'; $('lsent').hidden = false;
      $('lsent').innerHTML = '<strong>Check the inbox for ' + esc(email) + '.</strong> If that\'s your crew email, a sign-in link is on its way. Open it on this phone. It works once and expires in 15 minutes.';
    });
  });
  $('lpwgo').addEventListener('click', function () { // legacy: only crew who set a password before passkeys
    err('lerr'); var email = $('lemail').value.trim(), pw = $('lpw').value, b = this;
    if (!okEmail(email)) { $('lemail').focus(); return err('lerr', 'Enter your crew email.'); }
    if (!pw) return err('lerr', 'Enter your password.');
    b.disabled = true;
    post({ type: 'crew_pwlogin', email: email, pw: pw, app: APP }).then(function (r) {
      b.disabled = false;
      if (r && r.ok && r.session) { $('lpw').value = ''; putS(r.session, true); return offerKey(true); }
      err('lerr', r && r.error === 'locked' ? 'Too many tries. Wait 15 minutes, or use Email Me a Sign-In Link.' : r && r.error === 'bad' ? 'That didn\'t work. Passwords stop working once you set up ' + FACE + '. Use Email Me a Sign-In Link.' : 'Couldn\'t reach the server. Check your signal and try again.');
    });
  });
  // After an emailed link or an old password: "Set up Face ID" (one big button). No passkey possible on this phone = plain message.
  function offerKey(first) {
    show('setkey'); err('skerr'); $('skgo').disabled = false;
    (STEP ? STEP.available() : Promise.resolve(false)).then(function (can) {
      if (!can) { $('skh').textContent = 'You\'re signed in'; $('skp').textContent = 'This phone or browser can\'t use ' + FACE + ' for the crew page. That\'s OK: each time you sign in, tap Email Me a Sign-In Link.'; $('skgo').hidden = true; $('skskip').textContent = 'Continue'; $('skskip').focus(); return; }
      $('skgo').hidden = false; $('skskip').textContent = 'Not Now';
      $('skh').textContent = first ? 'Set up ' + FACE : 'Use ' + FACE + ' to sign in next time?';
      $('skp').textContent = 'Next time you sign in with one tap. Nothing to remember, nothing to type.';
      $('skgo').textContent = 'Set Up ' + FACEC; $('skgo').focus();
    });
  }
  $('skgo').addEventListener('click', function () {
    var b = this; b.disabled = true; err('skerr');
    STEP.addKey(api).then(function (r) {
      b.disabled = false;
      if (r && r.auth === false) return signedOut();
      if (r && r.ok) { show('loading'); return load(); }
      err('skerr', r && r.error === 'cancel' ? 'Cancelled. Tap Set Up ' + FACEC + ' to try again, or Not Now.' : r && r.error === 'fresh' ? (r.need === 'pw' ? 'Crew leads: tap Not Now, confirm it\'s you with your old password on the Today screen, then set up ' + FACE + ' from Profile.' : r.need === 'key' ? 'You already have ' + FACE + ' on another phone. Tap Not Now, confirm with it, then add this phone from Profile.' : 'This sign-in is more than 15 minutes old. Tap Not Now, then set it up from Profile after a new sign-in link.') : 'Setup didn\'t finish. Try again, or tap Not Now.');
    });
  });
  $('skskip').addEventListener('click', function () { show('loading'); load(); });
  // Profile: Face ID devices (add this phone / remove one). Adding or removing needs a fresh check: Face ID on a phone already set
  // up, or a sign-in link from the last 15 minutes.
  var PLAT = { ios: 'iPhone or iPad', android: 'Android phone', desktop: 'Computer', other: 'Phone' };
  function md(t) { var d = new Date(t); return t ? (d.getMonth() + 1) + '/' + d.getDate() : '-'; }
  function keysCard(d) {
    var ks = d.keyList || [];
    return '<h2 class="th">' + FACEC + ' sign-in</h2>' + (ks.length ? '<ul class="lines">' + ks.map(function (k) { return '<li><span>' + esc(PLAT[k.p] || 'Phone') + '<small class="sub" style="display:block;margin:0">Added ' + md(k.at) + (k.used ? ', last used ' + md(k.used) : '') + '</small></span><button type="button" class="lnk" data-keyrm="' + esc(k.id) + '">Remove</button></li>'; }).join('') + '</ul>' :
      '<p class="sub">None yet. You sign in with an emailed link until you set it up.</p>') +
      (KEYOK ? '<button type="button" class="cta2 wide" data-keyadd="1">Add This Phone</button>' : '<p class="sub">This browser can\'t use ' + FACE + '.</p>') + '<p class="err" id="kmsg" role="status"></p>';
  }
  function kmsg(t) { var e = $('kmsg'); if (e) e.textContent = t; }
  // 12/22 R3-1/R3-2: what the server still needs. need 'oldkey' = Face ID with a phone set up over a day ago (removing a device);
  // 'pw' = a lead's old password first; 'key' = Face ID on a phone already set up; newkey = the phone used was set up under a day ago.
  function freshMsg(r, add) {
    if (r.need === 'pw') return 'Crew leads: confirm it\'s you with your old password on the Today screen first, then tap Add This Phone again.';
    if (r.newkey || r.need === 'oldkey') return 'For your safety, removing a device needs ' + FACE + ' on a phone set up more than a day ago. Lost every phone? Text Matthew.';
    if (r.need === 'key') return 'Confirm with ' + FACE + ' on a phone already set up. Lost every phone? Text Matthew.';
    return add ? 'For your safety: sign out, sign in with an emailed link on this phone, then try again within 15 minutes.' : 'Confirm with ' + FACE + ' first, then try again.';
  }
  function withFresh(fn) { // run fn; if the server wants a fresh check, do Face ID (when there is a passkey) and run it once more
    return fn().then(function (r) {
      if (!(r && r.error === 'fresh')) return r;
      if (!r.keys) return r;
      return STEP.verify(api).then(function (v) { return v && v.ok ? fn().then(function (r2) { if (r2 && r2.error === 'fresh' && v.newkey) r2.newkey = true; return r2; }) : { ok: false, error: 'verify' }; });
    });
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-keyadd],[data-keyrm]'); if (!b || !STEP) return;
    b.disabled = true; kmsg('');
    var add = b.hasAttribute('data-keyadd'), id = b.getAttribute('data-keyrm');
    withFresh(function () { return add ? STEP.addKey(api) : api({ type: 'crew_key_remove', id: id }); }).then(function (r) {
      b.disabled = false;
      if (r && r.auth === false) return signedOut();
      if (r && r.ok) { kmsg(add ? 'Added. Next time sign in with ' + FACE + '.' : 'Removed.'); return load(); }
      kmsg(r && r.error === 'fresh' ? freshMsg(r, add) : r && (r.error === 'cancel' || r.error === 'verify') ? 'Cancelled.' : 'That didn\'t work. Try again.');
    });
  });
  // Sign Out also ends the session on the server (best effort, 12/19), so a copied token stops working. 12/22: it ends every
  // sign-in of this person, and first takes this phone off job alerts (L1) while the session still works.
  $('signout').addEventListener('click', function () {
    var s = getS(), bye = function () { if (s) post({ type: 'crew_logout', s: s }); signedOut(); };
    if (!s || !PUSH) return bye();
    this.disabled = true; var btn = this, done = false, fin = function () { if (done) return; done = true; btn.disabled = false; bye(); };
    PUSH.off(api).then(fin, fin); setTimeout(fin, 5000);
  });
  $('me').addEventListener('click', function () { history.pushState({ v: V, k: c.key }, ''); show('prof'); window.scrollTo(0, 0); });
  $('profBack').addEventListener('click', function () { show('in'); draw(); });

  loadCalc();
  if (PUSH) PUSH.init();
  var jm = /(?:^#|&)job=([A-Za-z0-9-]{1,40})/.exec(location.hash || '');
  if (jm) { PEND = jm[1]; history.replaceState(null, '', location.pathname + location.search); }
  var m = /(?:^#|&)t=([A-Za-z0-9]{24,64})/.exec(location.hash || '');
  if (m) {
    // 12/22 R3-6: the one-use link is spent only when the person taps Sign In (a POST), never on page load, so a mail scanner that
    // opens links can't use it up. The token stays in this closure; the address bar and history lose it at once.
    var tok = m[1]; history.replaceState(null, '', location.pathname);
    show('tlink'); $('tgo').focus();
    $('tgo').addEventListener('click', function () {
      var b = this; if (b.disabled) return; b.disabled = true; b.textContent = 'Signing in…'; err('terr');
      post({ type: 'crew_session', t: tok, app: APP }).then(function (r) {
        if (r && r.ok && r.session) { tok = ''; putS(r.session, true); return offerKey(!r.keys); } // 12/22: then "Set up Face ID" / "Use Face ID next time?"
        if (r && r.net) { b.disabled = false; b.textContent = 'Sign In'; return err('terr', 'No signal. Your link still works: try again in a minute.'); }
        tok = ''; signedOut(); $('lsent').hidden = false; $('lsent').innerHTML = '<strong>That link expired or was already used.</strong> Enter your email and tap Email Me a Sign-In Link for a new one.';
      });
    });
    $('tno').addEventListener('click', function () { tok = ''; show('loading'); load(); });
  } else load();
})();

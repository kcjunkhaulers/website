/* KCJH crew page: on-site Job Calculator (crew lead only). Added 2026-12-13.
 * Prices come from the master price book (js/prices.js). Line names match the Jobber
 * quote lines the website backend writes (Code.gs quoteLines_). Step 4 sends the final
 * lines + how they paid to the backend (crew_finish); the crew lead never opens Jobber.
 * Saved on this phone only (localStorage) so a refresh or a dead signal loses nothing. */
(function () {
  'use strict';
  var P = window.KCJH_PRICES || {};
  var L = P.loads || { s: 150, q: 225, h: 350, t: 500, f: 650 };
  var A = P.addons || { mat: 50, fr: 50, tv: 25, st: 25, carry: 40 };
  var O = P.onsite || { heavyPerLoad: 150, hazardousPct: 30, hotTub: 450, piano: 350 };
  var F = P.fees || { trip20to30: 25, trip30to40: 50 };
  var LOADS = [['s', 'Single item', L.s], ['q', '1/4 trailer', L.q, 'pickup load'], ['h', '1/2 trailer', L.h], ['t', '3/4 trailer', L.t], ['f', 'Full trailer', L.f]];
  var ADDS = [['mat', 'Mattress or box spring', A.mat], ['fr', 'Freon item (fridge, freezer, AC)', A.fr], ['tv', 'Electronics/tire', A.tv],
    ['st', 'Stairs (per flight)', A.st], ['carry', 'Long carry (over 50 ft)', A.carry], ['tub', 'Hot tub', O.hotTub], ['piano', 'Piano', O.piano]];
  var TRIPS = [[0, 'No trip fee (in the free zone)'], [F.trip20to30, 'Trip fee 20-30 miles'], [F.trip30to40, 'Trip fee 30-40 miles']];
  var KEY = 'kcjh_calc';
  var LEADS = ['KCJH-001', 'KCJH-002', 'TEST-LEAD']; // server checks again (TEST-LEAD = test address only)
  var root = null, s = null, api = null, today = null, todayReqs = null, busy = false, done = null;

  var esc = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var money = function (n) { n = Math.round(n * 100) / 100; return (n < 0 ? '-$' : '$') + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }); };
  function fresh() { return { pick: '', cust: '', pay: '', chk: '', job: '', loads: [], adds: {}, trip: 0, haz: false, haznote: '', demo: 0, demonote: '', disc: 0, dnote: '' }; }
  function load() { try { s = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { s = null; } if (!s || !Array.isArray(s.loads)) s = fresh(); }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {} }
  function load_(k) { for (var i = 0; i < LOADS.length; i++) if (LOADS[i][0] === k) return LOADS[i]; return LOADS[1]; }

  // Line items, in the order they go on the Jobber invoice: [name, qty, unit price]
  function lines() {
    var out = [];
    s.loads.forEach(function (x) { var l = load_(x.k); out.push([l[1], 1, l[2]]); if (x.h) out.push(['Heavy material (' + l[1] + ')', 1, O.heavyPerLoad]); });
    ADDS.forEach(function (a) { var n = +s.adds[a[0]] || 0; if (n > 0) out.push([a[1], n, a[2]]); });
    if (+s.demo > 0) out.push(['Demolition' + (s.demonote ? ': ' + s.demonote : ''), 1, +s.demo]);
    var base = out.reduce(function (t, l) { return t + l[1] * l[2]; }, 0);
    if (s.haz && base > 0) out.push(['Hazardous condition +' + O.hazardousPct + '%' + (s.haznote ? ' (' + s.haznote + ')' : ''), 1, Math.round(base * O.hazardousPct / 100)]);
    var sub = out.reduce(function (t, l) { return t + l[1] * l[2]; }, 0);
    var pct = Math.min(100, Math.max(0, +s.disc || 0));
    if (pct > 0 && sub > 0) out.push(['Discount ' + pct + '%' + (s.dnote ? ' (' + s.dnote + ')' : ''), 1, -Math.round(sub * pct) / 100]);
    if (+s.trip > 0) { var t = TRIPS.filter(function (x) { return x[0] === +s.trip; })[0]; out.push([t ? t[1] : 'Trip fee', 1, +s.trip]); }
    return out;
  }
  function total(ls) { return Math.round(ls.reduce(function (t, l) { return t + l[1] * l[2]; }, 0) * 100) / 100; }
  function copyText(ls) {
    return (s.job ? s.job + '\n' : '') + ls.map(function (l) { return l[0] + (l[1] > 1 ? ' x' + l[1] : '') + ': ' + money(l[1] * l[2]); }).join('\n') + '\nTotal: ' + money(total(ls));
  }

  function render() {
    var ls = lines(), tot = total(ls), warn = +s.disc > 0 && !s.dnote.trim();
    root.innerHTML =
      '<div class="tile calc"><h3>Job Calculator</h3><p>Price it, tell them the total, load, then finish below.</p>' +
      '<label class="cfield">Job (customer first name or area)<input id="cjob" type="text" maxlength="60" value="' + esc(s.job) + '" placeholder="e.g. Cierra, 64133"></label></div>' +

      '<div class="tile calc"><h3>1. Loads</h3><p class="chint">Tap a size to add a load. Full trailers first, then one smaller size if the last load is partial. A pickup load is a 1/4 trailer.</p>' +
      '<div class="cloads">' + LOADS.map(function (l) { return '<button type="button" class="cbtn" data-load="' + l[0] + '">' + esc(l[1]) + (l[3] ? '<small>' + l[3] + '</small>' : '') + '<b>' + money(l[2]) + '</b></button>'; }).join('') + '</div>' +
      (s.loads.length ? '<ol class="clist">' + s.loads.map(function (x, i) { var l = load_(x.k); return '<li><span>' + esc(l[1]) + ' ' + money(l[2]) + (x.h ? ' + heavy ' + money(O.heavyPerLoad) : '') + '</span>' +
        '<span class="crow"><button type="button" class="csm' + (x.h ? ' on' : '') + '" data-heavy="' + i + '" aria-pressed="' + !!x.h + '">Heavy</button><button type="button" class="csm" data-rm="' + i + '" aria-label="Remove load ' + (i + 1) + '">Remove</button></span></li>'; }).join('') + '</ol>'
        : '<p class="chint">No loads yet.</p>') +
      '<p class="chint">Heavy = rocks, concrete, dirt, brick or shingles: +' + money(O.heavyPerLoad) + ' per load, max half a trailer per heavy load.</p></div>' +

      '<div class="tile calc"><h3>2. Add-ons</h3>' + ADDS.map(function (a) { var n = +s.adds[a[0]] || 0; return '<div class="cstep"><span>' + esc(a[1]) + ' <small>' + money(a[2]) + '</small></span><span class="crow">' +
        '<button type="button" class="csm" data-add="' + a[0] + '" data-d="-1" aria-label="One less ' + esc(a[1]) + '">−</button><b aria-live="polite">' + n + '</b><button type="button" class="csm" data-add="' + a[0] + '" data-d="1" aria-label="One more ' + esc(a[1]) + '">+</button></span></div>'; }).join('') +
      '<label class="cfield">Trip fee<select id="ctrip">' + TRIPS.map(function (t) { return '<option value="' + t[0] + '"' + (+s.trip === t[0] ? ' selected' : '') + '>' + esc(t[1]) + (t[0] ? ' (' + money(t[0]) + ')' : '') + '</option>'; }).join('') + '</select></label>' +
      '<p class="chint">If the trip fee was already in their quote, leave this at No trip fee.</p></div>' +

      '<div class="tile calc"><h3>3. Only if needed</h3>' +
      '<label class="ccheck"><input type="checkbox" id="chaz"' + (s.haz ? ' checked' : '') + '> Hazardous condition +' + O.hazardousPct + '% (hoarding, black mold, animal waste, soiled items)</label>' +
      (s.haz ? '<label class="cfield">What (shows on the invoice)<input id="chaznote" type="text" maxlength="60" value="' + esc(s.haznote) + '"></label>' : '') +
      '<p class="chint">Needles, bodily fluids or a crime scene: stop. We refer those out.</p>' +
      '<div class="cpair"><label class="cfield">Demolition $<input id="cdemo" type="number" inputmode="numeric" min="0" step="1" value="' + (+s.demo || '') + '"></label><label class="cfield">What<input id="cdemonote" type="text" maxlength="60" value="' + esc(s.demonote) + '"></label></div>' +
      '<div class="cpair"><label class="cfield">Discount %<input id="cdisc" type="number" inputmode="numeric" min="0" max="100" step="1" value="' + (+s.disc || '') + '"></label><label class="cfield">Reason' + (+s.disc ? ' (required)' : '') + '<input id="cdnote" type="text" maxlength="60" value="' + esc(s.dnote) + '"' + (warn ? ' aria-invalid="true"' : '') + '></label></div>' +
      (warn ? '<p class="cwarn" role="alert">Add a reason for the discount (e.g. Veteran).</p>' : '') + '</div>' +

      '<div class="tile calc ctotal" aria-live="polite"><h3>Total ' + money(tot) + '</h3>' +
      (ls.length ? '<ul class="clines">' + ls.map(function (l) { return '<li><span>' + esc(l[0]) + (l[1] > 1 ? ' × ' + l[1] : '') + '</span><b>' + money(l[1] * l[2]) + '</b></li>'; }).join('') + '</ul>' : '<p>Add a load or an item to see the price.</p>') +
      '<p class="chint">Tell the customer the total before you load. No card fee for them, ever.</p>' +
      '<div class="crow wrap"><button type="button" class="btn btn-ghost" id="creset">Start Over</button></div>' +
      '</div>' +

      step4(ls, tot);
  }
  function step4(ls, tot) {
    if (done) return '<div class="tile calc cdone" role="status"><h3>' + (done.invoice ? 'Invoice #' + esc(done.invoice) + ' made' : 'Recorded') + '</h3><p><b>' + money(done.total) + '</b> ' +
      (done.method === 'card' ? (done.emailed ? 'by card. The pay link is in their email. To take the card now, open the invoice in the Jobber app and tap Tap to Pay.' : 'by card. Open the invoice in the Jobber app and tap Tap to Pay.') : done.method === 'check' ? 'by check. Snap a photo of the check. It goes to Matthew.' : 'cash. It goes to Matthew.') +
      '</p>' + (done.invoice ? '' : '<p class="chint">Matthew will finish the invoice.</p>') + '<button type="button" class="btn" id="cnew">Start the Next Job</button></div>';
    var jobs = today || [], reqs = todayReqs || [];
    var pick = s.pick || '';
    var mo = function (n) { return n == null ? '' : '$' + Math.round(n); };
    var opts = '<option value="">' + (today === null ? 'Loading jobs...' : jobs.length || reqs.length ? 'Pick the job' : 'No jobs found') + '</option>' +
      (jobs.length ? '<optgroup label="Today">' + jobs.map(function (j) { return '<option value="' + esc(j.num) + '"' + (pick === j.num ? ' selected' : '') + '>' + esc(j.time + '  ' + j.first + (j.city ? ', ' + j.city : '') + '  (#' + j.num + ')') + '</option>'; }).join('') + '</optgroup>' : '') +
      (reqs.length ? '<optgroup label="Requests (Thumbtack + website)">' + reqs.map(function (r) {
        return '<option value="r:' + esc(r.rid) + '"' + (pick === 'r:' + r.rid ? ' selected' : '') + '>' + esc(r.first + (r.city ? ', ' + r.city : '') + ' · ' + r.src + ' ' + r.date +
          (r.inv ? ' · Invoice #' + r.inv.num + ' ' + mo(r.inv.total) + (/paid/i.test(r.inv.status) ? ' PAID' : ' sent') : r.quote != null ? ' · Quoted ' + mo(r.quote) : '')) + '</option>';
      }).join('') + '</optgroup>' : '') +
      '<option value="other"' + (pick === 'other' ? ' selected' : '') + '>Not listed</option>';
    var pr = pick.indexOf('r:') === 0 ? reqs.filter(function (r) { return 'r:' + r.rid === pick; })[0] : null;
    var ready = ls.length && (pick && pick !== 'other' || (pick === 'other' && s.cust)) && s.pay && (s.pay !== 'check' || s.chk);
    var pb = function (k, t, sub) { return '<button type="button" class="cbtn' + (s.pay === k ? ' on' : '') + '" data-pay="' + k + '" aria-pressed="' + (s.pay === k) + '">' + t + '<small>' + sub + '</small></button>'; };
    return '<div class="tile calc"><h3>4. Finish and get paid</h3>' +
      '<label class="cfield">Job<select id="cpick">' + opts + '</select></label>' +
      (pr && pr.inv ? '<p class="chint">Invoice #' + esc(pr.inv.num) + ' already went to them' + (pr.inv.total != null ? ' (' + money(pr.inv.total) + ')' : '') + (/paid/i.test(pr.inv.status) ? ' and it\'s PAID. Nothing to collect.' : '. Finish records how they paid; no second invoice.') + '</p>' : '') +
      (pick === 'other' ? '<label class="cfield">Customer first name<input id="ccust" type="text" maxlength="40" autocomplete="off" value="' + esc(s.cust) + '"></label>' : '') +
      '<p class="chint" style="margin-top:10px">How are they paying? Ask for cash or check first.</p>' +
      '<div class="cloads cpay">' + pb('cash', 'Cash', 'no fee') + pb('check', 'Check', 'to KC Junk Haulers LLC') + pb('card', 'Card', 'only if they ask') + '</div>' +
      (s.pay === 'check' ? '<label class="cfield">Check number<input id="cchk" type="text" inputmode="numeric" maxlength="20" autocomplete="off" value="' + esc(s.chk) + '"></label>' : '') +
      (s.pay === 'card' ? '<p class="chint">We email them the invoice with a pay link, and you can Tap to Pay in the Jobber app. No card fee for them.</p>' : '') +
      '<p class="chint">No Zelle, Venmo or Cash App.</p>' +
      '<button type="button" class="btn btn-forest cgo" id="cfinish"' + (ready && !busy ? '' : ' disabled') + '>' + (busy ? 'Sending...' : 'Finish Job: ' + money(tot)) + '</button>' +
      '<p class="cwarn" id="cferr" role="alert"></p></div>';
  }

  function onClick(e) {
    var b = e.target.closest && e.target.closest('button'); if (!b || !root.contains(b)) return;
    if (b.hasAttribute('data-load')) { var k = b.getAttribute('data-load'); if (k !== 'f') s.loads = s.loads.filter(function (x) { return x.k === 'f'; }); s.loads.push({ k: k, h: false }); s.loads.sort(function (x, y) { return (y.k === 'f') - (x.k === 'f'); }); }
    else if (b.hasAttribute('data-heavy')) { var h = s.loads[+b.getAttribute('data-heavy')]; if (h) h.h = !h.h; }
    else if (b.hasAttribute('data-rm')) s.loads.splice(+b.getAttribute('data-rm'), 1);
    else if (b.hasAttribute('data-add')) { var a = b.getAttribute('data-add'); s.adds[a] = Math.max(0, (+s.adds[a] || 0) + +b.getAttribute('data-d')); }
    else if (b.hasAttribute('data-pay')) { s.pay = b.getAttribute('data-pay'); }
    else if (b.id === 'cnew') { done = null; s = fresh(); }
    else if (b.id === 'cfinish') { finish(); return; }
    else if (b.id === 'creset') { if (!window.confirm('Clear this job and start over?')) return; s = fresh(); }
    else return;
    save(); var y = window.scrollY; render(); window.scrollTo(0, y);
  }
  function onInput(e) {
    var t = e.target, id = t.id; if (!root.contains(t)) return;
    if (id === 'cjob') s.job = t.value.trim();
    else if (id === 'cpick') s.pick = t.value;
    else if (id === 'ccust') s.cust = t.value.trim();
    else if (id === 'cchk') s.chk = t.value.trim();
    else if (id === 'chaznote') s.haznote = t.value.trim();
    else if (id === 'cdemonote') s.demonote = t.value.trim();
    else if (id === 'cdnote') s.dnote = t.value.trim();
    else if (id === 'cdemo') s.demo = Math.max(0, Math.round(+t.value || 0));
    else if (id === 'cdisc') s.disc = Math.min(100, Math.max(0, Math.round(+t.value || 0)));
    else if (id === 'ctrip') s.trip = +t.value || 0;
    else if (id === 'chaz') s.haz = t.checked;
    else return;
    save();
    if (e.type === 'change') { var y = window.scrollY, f = document.activeElement && document.activeElement.id; render(); window.scrollTo(0, y); if (f && document.getElementById(f)) document.getElementById(f).focus(); }
  }

  function paint() { var y = window.scrollY, f = document.activeElement && document.activeElement.id; render(); window.scrollTo(0, y); if (f && document.getElementById(f) && /^(ccust|cchk)$/.test(f)) document.getElementById(f).focus(); }
  function loadToday() {
    if (!api) return;
    api({ type: 'crew_today' }).then(function (r) { today = (r && r.ok && r.jobs) || []; todayReqs = (r && r.ok && r.reqs) || []; paint(); }, function () { today = []; todayReqs = []; paint(); });
  }
  function finish() {
    var ls = lines(), tot = total(ls), err = document.getElementById('cferr');
    var j = s.pick === 'other' ? null : (today || []).filter(function (x) { return x.num === s.pick; })[0];
    var rq = (todayReqs || []).filter(function (x) { return 'r:' + x.rid === s.pick; })[0];
    var who = j ? j.first : rq ? rq.first : s.cust;
    if (!window.confirm('Finish ' + (who || 'this job') + ' for ' + money(tot) + ' paid by ' + s.pay + '?')) return;
    busy = true; paint();
    api({ type: 'crew_finish', job: j ? j.num : '', req: rq ? rq.rid : '', customer: who, lines: ls, method: s.pay, check: s.chk }).then(function (r) {
      busy = false;
      if (r && r.ok) { done = { total: r.total, method: r.method, invoice: r.invoice || '', emailed: !!r.emailed }; s = fresh(); save(); paint(); window.scrollTo(0, root.getBoundingClientRect().top + window.scrollY - 10); return; }
      paint(); var e2 = document.getElementById('cferr'); if (e2) e2.textContent = r && r.auth === false ? 'You were signed out. Sign in again; your numbers are saved.' : 'That didn\'t go through. Your numbers are saved. Try again, or text Matthew the total.';
    }, function () { busy = false; paint(); var e2 = document.getElementById('cferr'); if (e2) e2.textContent = 'No signal? Your numbers are saved on this phone. Try again in a minute.'; });
  }

  // Called by the crew page after sign-in. Shows the tab only for crew leads.
  window.KCJH_CALC = {
    show: function (kcjhId, post) {
      if (post) api = post;
      var tab = document.querySelector('[data-tab="calc"]'); root = document.querySelector('[data-panel="calc"]');
      if (!tab || !root) return false;
      var lead = LEADS.indexOf(String(kcjhId || '').trim().toUpperCase()) >= 0;
      tab.hidden = !lead; if (!lead) { root.hidden = true; root.innerHTML = ''; return false; }
      if (!root.getAttribute('data-ready')) { root.setAttribute('data-ready', '1'); root.addEventListener('click', onClick); root.addEventListener('change', onInput); root.addEventListener('input', function (e) { if (e.target.type === 'text') onInput(e); }); }
      load(); render(); if (today === null) loadToday(); return true;
    },
    _lines: function () { return lines(); }, _state: function () { return s; }
  };
})();

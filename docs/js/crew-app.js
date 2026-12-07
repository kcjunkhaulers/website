/* KC Junk Haulers crew app (built 12/7/26 from crew-app-mock-2026-12-07.html).
 * Talks to the website backend (FORM_ENDPOINT, Apps Script) with crew_* calls.
 * Session token: localStorage when "Stay signed in" is on, sessionStorage when off.
 * Never handles SSN or bank numbers: W-9 + direct deposit go through the existing onboarding form. */
(function () {
  'use strict';
  var LOGO = 'img/logo-kc-junk-haulers-wide-cream.png';
  var KEY = 'kcjh_crew', EMAIL_KEY = 'kcjh_crew_email', PW_KEY = 'kcjh_crew_haspw';
  var MAIL = 'mailto:hello@kcjunkhaulers.com,a.mccoy@kcjunkhaulers.com';
  var D = null, tab = 'jobs', view = 'email', linkEmail = '', pendingClaim = {};

  var $ = function (q) { return document.querySelector(q); };
  var esc = function (t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var okEmail = function (e) { return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e); };
  var session = function () { return localStorage.getItem(KEY) || sessionStorage.getItem(KEY) || ''; };
  function saveSession(s, stay) { localStorage.removeItem(KEY); sessionStorage.removeItem(KEY); (stay ? localStorage : sessionStorage).setItem(KEY, s); }
  function post(d) {
    return fetch(FORM_ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(d) })
      .then(function (r) { return r.json(); }).catch(function () { return { ok: false, net: true }; });
  }
  function authed(d) { d.s = session(); return post(d).then(function (r) { if (r && r.auth === false) { signOut(); throw new Error('auth'); } return r; }); }
  function toast(t) { var el = $('#toast'); el.textContent = t; el.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(function () { el.classList.remove('on'); }, 2400); }
  var ICON_LOCK = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>';

  /* ---------- helpers ---------- */
  function setupDone() { var s = D.setup; return s.password && s.agreement && s.paperwork === 'done'; }
  function initials() { return String(D.first || '').charAt(0); } // first names only in the app
  function avatar(big) {
    return D.photo ? '<img src="' + esc(D.photo) + '" alt="">' :
      '<span style="display:flex;width:100%;height:100%;align-items:center;justify-content:center;font:800 ' + (big ? 34 : 15) + 'px Inter;color:#F6F1E7">' + esc(initials().toUpperCase()) + '</span>';
  }
  function dayParts(s) { // "Sat 12/12" -> SAT, 12
    var m = /^(\w{3})\w*\s+(\d+)\/(\d+)/.exec(String(s || ''));
    return m ? { dow: m[1].toUpperCase(), day: m[3] } : { dow: '', day: esc(s) };
  }
  function calLink(j) {
    if (!j.iso) return '';
    var hm = String(j.start || '').replace(/\D/g, ''); if (hm.length === 3) hm = '0' + hm;
    var t = hm.length === 4 ? 'T' + hm + '00' : '';
    var end = t ? 'T' + ('0' + Math.min(23, +hm.slice(0, 2) + 3)).slice(-2) + hm.slice(2) + '00' : '';
    var dates = t ? j.iso + t + '/' + j.iso + end : j.iso + '/' + j.iso;
    return 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + encodeURIComponent('KCJH job: ' + j.area) +
      '&dates=' + dates + '&ctz=America/Chicago&details=' + encodeURIComponent('Meet point: ' + (j.meet || 'we will text you') + (j.notes ? '\n' + j.notes : ''));
  }
  function weekHours() {
    var now = new Date(), mon = new Date(now); mon.setHours(0, 0, 0, 0); mon.setDate(mon.getDate() - ((mon.getDay() + 6) % 7));
    return (D.hours || []).filter(function (h) { var d = new Date(h.date + 'T12:00:00'); return d >= mon; }).reduce(function (a, h) { return a + (h.hrs || 0); }, 0);
  }
  var fmtH = function (n) { return Math.round(n * 100) / 100; };

  /* ---------- top bar ---------- */
  function top(title, sub, extra) {
    return '<div class="top"><div class="bar"><span></span><img src="' + LOGO + '" alt="KC Junk Haulers"><button class="avatar" data-tab="profile" aria-label="My profile">' + avatar() + '</button></div>' +
      '<div class="hello">' + title + '</div><div class="cid">' + sub + '</div>' + (extra || '') + '</div>';
  }
  var idLine = function () { return D.kcjhId ? 'Crew member · ' + esc(D.kcjhId) : 'Crew member'; };

  /* ---------- screens ---------- */
  function render() {
    var app = $('#app'), tabs = $('#tabbar');
    if (!D) { tabs.hidden = true; app.innerHTML = signin(); return; }
    if (!setupDone()) { tabs.hidden = true; app.innerHTML = onboard(); return; }
    tabs.hidden = false;
    document.querySelectorAll('.tabs button').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-tab') === tab); });
    var html = '';
    if (tab === 'jobs') html = top('Hi ' + esc(D.first), idLine(), '<div class="stats"><div class="stat"><b>' + D.open.length + '</b><span>Open jobs</span></div><div class="stat"><b>' + D.mine.length + '</b><span>My jobs</span></div><div class="stat"><b>' + fmtH(weekHours()) + '</b><span>Hrs this wk</span></div></div>') +
      '<div class="wrap"><p class="kick">Open jobs</p><h2>First to claim gets it</h2>' + (D.open.length ? D.open.map(function (j) { return jobCard(j, false); }).join('') : '<div class="card empty2">No open jobs right now. We email you the moment one opens.</div>') + '</div>';
    if (tab === 'mine') html = top('My jobs', D.mine.length ? 'You\'re confirmed' : 'Nothing claimed yet') + '<div class="wrap">' + (D.mine.length ? D.mine.map(function (j) { return jobCard(j, true); }).join('') : '<div class="card empty2">Claim a job on the Jobs tab and it shows up here with the meet point.</div>') +
      '<p class="kick">On the job</p><div class="card"><ol class="steps">' + ['Arrive in our gear, phone away in front of customers.', 'Customer comes first: be polite, careful with walls and floors, sweep up at the end.', 'Lift with a partner on anything over about 50 lb. Dolly for appliances.', 'Mold, biohazard or hoarding: N95 minimum, stop and call Matthew if unsure.', 'Never take items home without asking. Once we haul it, it\'s the company\'s.'].map(function (t, i) { return '<li class="step"><span class="dot">' + (i + 1) + '</span><div class="sd">' + esc(t) + '</div></li>'; }).join('') + '</ol></div></div>';
    if (tab === 'hours') html = hours();
    if (tab === 'profile') html = profile();
    app.innerHTML = '<section class="screen on">' + html + '</section>';
  }
  function jobCard(j, mine) {
    var p = dayParts(j.date);
    var meet = j.meet ? esc(j.meet) : 'We\'ll text you the meet point.';
    return '<div class="card' + (pendingClaim[j.id] ? ' taken' : '') + '"><div class="job"><div class="date"><small>' + p.dow + '</small><b>' + p.day + '</b></div><div><div class="jt">' + esc(j.area) + '</div><div class="jm">' + esc(j.start) + ' start' + (mine ? '' : ' · meet point shared after you claim') + '</div><span class="pay">' + esc(j.pay || '$20/hr') + '</span></div></div>' +
      (mine ? '<div class="meet"><b>Meet point</b>' + meet + (j.notes ? '<br>' + esc(j.notes) : '') + '</div><div class="row">' +
          (j.meet ? '<a class="btn dark" href="https://maps.google.com/?q=' + encodeURIComponent(j.meet) + '" target="_blank" rel="noopener">Directions</a>' : '') +
          (calLink(j) ? '<a class="btn ghost" href="' + esc(calLink(j)) + '" target="_blank" rel="noopener">Add to Calendar</a>' : '') + '</div>'
        : '<button class="btn" data-act="claim" data-id="' + esc(j.id) + '">Claim This Job</button>') + '</div>';
  }
  function hours() {
    var list = (D.hours || []).slice().reverse();
    var total = (D.hours || []).reduce(function (a, h) { return a + (h.hrs || 0); }, 0);
    var pay = (D.hours || []).reduce(function (a, h) { return a + (h.pay || h.hrs * 20); }, 0);
    return top('Hours &amp; pay', '$20 an hour · direct deposit within 3 business days', '<div class="stats"><div class="stat"><b>' + fmtH(weekHours()) + '</b><span>Hrs this wk</span></div><div class="stat"><b>' + fmtH(total) + '</b><span>Hours logged</span></div><div class="stat"><b>$' + Math.round(pay) + '</b><span>At $20/hr</span></div></div>') +
      '<div class="wrap"><a class="btn" href="' + esc(D.timesheet) + '" target="_blank" rel="noopener">Log My Hours</a>' +
      '<p class="note">Opens your personal timesheet: fill one or more days, tap Submit, see your pay and get an email receipt.</p>' +
      '<div class="card" style="margin-top:14px"><p class="kick" style="margin:0 0 6px">How pay works</p><div class="jm" style="margin:0">$20/hr. Crew: from job start on site. Crew lead: from trailer check. Ends when the crew lead releases you. Own-car driving unpaid. 30-min lunch unpaid. Paid by direct deposit within 3 business days after the job.</div></div>' +
      '<p class="kick" style="margin-top:20px">Recent</p>' + (list.length ? list.map(function (h) {
        var d = new Date(h.date + 'T12:00:00'), ok = !isNaN(d);
        var st = h.status || 'Logged';
        return '<div class="card"><div class="job"><div class="date"><small>' + (ok ? d.toLocaleDateString('en-US', { weekday: 'short' }).toUpperCase() : '') + '</small><b>' + (ok ? d.getDate() : '') + '</b></div><div><div class="jt">' + fmtH(h.hrs) + ' hrs · $' + Math.round(h.pay || h.hrs * 20) + '</div><div class="jm">' + esc(ok ? d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : h.date) + (h.span ? ' · ' + esc(h.span) : '') + '</div><span class="pay">' + esc(st) + '</span></div></div></div>';
      }).join('') : '<div class="card empty2">No hours logged yet.</div>') + '</div>';
  }
  function signin() {
    var email = linkEmail || localStorage.getItem(EMAIL_KEY) || '';
    var body;
    if (view === 'sent') body = '<div class="glass"><h3 style="font-family:Fraunces,serif;font-size:24px;margin:0 0 6px">Check your email</h3><p>If <b>' + esc(email) + '</b> is on the crew, a sign-in link is on its way. It works for 15 minutes.</p><div class="links"><button class="linkbtn" data-act="v-email">Use a different email</button><button class="linkbtn" data-act="v-pw">Sign in with password</button></div></div>';
    else if (view === 'pw') body = '<form class="glass" id="signform" autocomplete="on"><label for="em">Email</label><input type="email" id="em" name="username" autocomplete="username" value="' + esc(email) + '" required><label for="pw">Password</label><input type="password" id="pw" name="password" autocomplete="current-password" placeholder="Your password" required><div class="toggle"><span>Stay signed in</span><span class="sw" data-act="stay" role="switch" aria-checked="true" tabindex="0"></span></div><div class="err" id="err"></div><button class="btn" type="submit">Sign In</button><div class="links"><button type="button" class="linkbtn" data-act="v-email">Forgot password?</button><button type="button" class="linkbtn" data-act="v-email">Email me a link instead</button></div></form>';
    else body = '<form class="glass" id="emailform"><label for="em">Your email</label><input type="email" id="em" name="username" autocomplete="username" placeholder="you@email.com" value="' + esc(email) + '" required><div class="err" id="err"></div><button class="btn" type="submit">Email Me a Sign-In Link</button><div class="links"><button type="button" class="linkbtn" data-act="v-pw">I have a password</button><a href="crew.html">Not on the crew? Apply</a></div></form>';
    return '<section class="screen on"><div class="signin"><img class="bg" src="img/prices-hero-garage-cleanout-kansas-city-800.jpg" alt=""><img class="logo" src="' + LOGO + '" alt="KC Junk Haulers"><h1>Crew sign in</h1><p class="sub">Jobs, hours and pay in one place.</p>' + body + '</div></section>';
  }
  function onboard() {
    var s = D.setup, paper = s.paperwork === 'done';
    var n = [s.password, s.agreement, paper, paper].filter(Boolean).length, off = 169.6 * (1 - n / 4);
    var next = !s.password ? 'password' : !s.agreement ? 'agreement' : 'paperwork';
    var step = function (ok, now, num, title, desc) { return '<li class="step' + (ok ? ' done' : now ? ' now' : '') + '"><span class="dot">' + (ok ? '✓' : num) + '</span><div><div class="st">' + title + '<span class="tag ' + (ok ? 'ok' : now ? 'now' : 'wait') + '">' + (ok ? 'Done' : now ? 'Next' : 'Locked') + '</span></div><div class="sd">' + desc + '</div></div></li>'; };
    var label = { password: 'Create Password', agreement: 'Read &amp; Sign Agreement', paperwork: 'Open W-9 + Direct Deposit Form' }[next];
    return '<section class="screen on">' + top('Welcome, ' + esc(D.first), idLine(), '<div class="ring"><svg width="64" height="64" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="27" fill="none" stroke="rgba(246,241,231,.15)" stroke-width="7"/><circle cx="32" cy="32" r="27" fill="none" stroke="#E8A06E" stroke-width="7" stroke-linecap="round" stroke-dasharray="169.6" stroke-dashoffset="' + off + '" transform="rotate(-90 32 32)" style="transition:stroke-dashoffset .6s"/><text x="32" y="37" text-anchor="middle" font-family="Fraunces" font-size="16" font-weight="700" fill="#F6F1E7">' + n + '/4</text></svg><p>Finish setup to unlock jobs. About 5 minutes.</p></div>') +
      '<div class="wrap"><p class="kick">Get set up</p><div class="card"><ol class="steps">' +
      step(s.password, next === 'password', 1, 'Create your password', 'So you can sign in anytime.') +
      step(s.agreement, next === 'agreement', 2, 'Agreement + safety', 'Job description, contractor agreement and safety waiver.') +
      step(paper, next === 'paperwork', 3, 'W-9', 'For your 1099 at tax time. Two minutes.') +
      step(paper, next === 'paperwork', 4, 'Direct deposit', 'Where we send your pay.') +
      '</ol>' + (next === 'paperwork'
        ? '<a class="btn" href="' + esc(D.onboarding) + '" target="_blank" rel="noopener" data-act="formopened">' + label + '</a><button class="btn ghost" data-act="recheck">I Submitted the Form</button>'
        : '<button class="btn" data-act="setup" data-step="' + next + '">' + label + '</button>') +
      '<div class="secure">' + ICON_LOCK + '<span>Your SSN and bank details go straight to our locked, private folder. They are never stored on the website.</span></div></div>' +
      '<div class="card" style="font-size:14px;color:#C9D3C3">Your first job is a ride-along with Matthew or Andrew.</div><div class="lockmsg">' + ICON_LOCK + 'Open jobs unlock when setup is complete.</div>' +
      (D.open[0] ? '<div class="card job locked"><div class="date"><small>' + dayParts(D.open[0].date).dow + '</small><b>' + dayParts(D.open[0].date).day + '</b></div><div><div class="jt">' + esc(D.open[0].area) + '</div><div class="jm">' + esc(D.open[0].start) + ' start</div><span class="pay">' + esc(D.open[0].pay) + '</span></div></div>' : '') +
      '<button class="btn ghost" data-act="signout">Sign out</button></div></section>';
  }
  function profile() {
    var p = D.profile || {};
    var paper = '<li class="step done"><span class="dot">✓</span><div style="flex:1"><div class="st">Agreement + safety<span class="tag ok">Signed</span></div>' +
      (D.sig ? '<div class="sd">Signed by ' + esc(D.sig.name) + ' · ' + esc(D.sig.at) + '</div><button class="btn ghost small" data-act="dl">Download My Signed Agreement</button>' : '<div class="sd">Signed in your onboarding packet.</div>') + '</div></li>' +
      '<li class="step done"><span class="dot">✓</span><div><div class="st">W-9<span class="tag ok">On file</span></div></div></li><li class="step done"><span class="dot">✓</span><div><div class="st">Direct deposit<span class="tag ok">On file</span></div></div></li>';
    return '<div class="top"><div class="bar"><button class="avatar" data-tab="jobs" aria-label="Back" style="justify-self:start;background:rgba(246,241,231,.1);display:flex;align-items:center;justify-content:center;color:#F6F1E7;font:700 20px Inter">&#8249;</button><img src="' + LOGO + '" alt="KC Junk Haulers"><span></span></div>' +
      '<div class="pf"><label class="big" style="cursor:pointer;display:block">' + avatar(true) + '<span class="cam"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.2"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg></span><input type="file" accept="image/*" id="photo" hidden></label><small>' + (D.photo ? 'Tap to change your photo' : 'Tap to add your face photo') + '</small></div>' +
      '<div class="hello" style="margin-top:10px">' + esc(D.first) + '</div><div class="cid">' + idLine() + '</div></div>' +
      '<div class="wrap"><p class="kick">My info</p><form class="card" id="pform">' +
      '<label class="field"><span>Birthday</span><input type="date" id="bd" value="' + esc(p.birthday) + '"></label>' +
      '<label class="field"><span>Mobile phone</span><input type="tel" id="ph" autocomplete="tel" value="' + esc(p.phone) + '" placeholder="(816) 555-0123"></label>' +
      '<label class="field"><span>Contact email</span><input type="email" id="pe" autocomplete="email" value="' + esc(p.email || D.email) + '"></label>' +
      '<label class="field"><span>Emergency contact</span><input type="text" id="ec" value="' + esc(p.emergency) + '" placeholder="Name and phone"></label>' +
      '<p class="note" style="margin:0 0 4px">You sign in with ' + esc(D.email) + '.</p><button class="btn dark" type="submit">Save Changes</button></form>' +
      '<p class="kick">Need something?</p><div class="card"><div class="jm" style="margin:0">Questions about a job, your pay or your paperwork? Message Matthew and Andrew directly.</div><a class="btn" href="' + MAIL + '?subject=' + encodeURIComponent('Crew question from ' + D.name) + '">Email Matthew &amp; Andrew</a></div>' +
      '<p class="kick">My paperwork</p><div class="card"><ol class="steps">' + paper + '</ol></div>' +
      '<p class="kick">Get the app</p><div class="card"><div class="jm" style="margin:0">iPhone: tap Share, then Add to Home Screen. Android: tap the menu, then Add to Home screen. Sign in once with your password.</div></div>' +
      '<button class="btn ghost" data-act="chpw">Change Password</button><button class="btn ghost" data-act="signout">Sign Out</button></div>';
  }

  /* ---------- sheets ---------- */
  function sheet(html) { $('#sheet').innerHTML = '<div class="grab"></div><button class="x" data-act="close" aria-label="Close">×</button>' + html; $('#sheet').classList.add('open'); $('#scrim').classList.add('on'); $('#sheet').scrollTop = 0; }
  function close() { $('#sheet').classList.remove('open'); $('#scrim').classList.remove('on'); }
  function pwSheet(change) {
    sheet('<h3>' + (change ? 'Change password' : 'Create your password') + '</h3><p>Tap the password box and your phone will suggest a strong password and save it with your email for kcjunkhaulers.com.</p>' +
      '<form id="f_password" autocomplete="on"><label class="field"><span>Email</span><input type="email" name="username" autocomplete="username" value="' + esc(D.email) + '" readonly></label>' +
      '<label class="field"><span>New password</span><input type="password" name="new-password" id="np" autocomplete="new-password" passwordrules="minlength: 10; required: lower; required: upper; required: digit;" minlength="8" required></label>' +
      '<label class="check"><input type="checkbox" id="stay2" checked><span>Stay signed in on this phone</span></label><div class="err" id="ferr"></div><button class="btn">Save Password</button></form>');
  }
  function agreementSheet() {
    var a = D.agreement; if (!a) return;
    var p = D.profile || {};
    sheet('<h3>Independent Contractor Agreement</h3><p>Please read all sections, then initial and sign.</p>' +
      '<div class="readhint"><span id="readtxt">Read the document</span><span class="readbar"><i id="readbar"></i></span></div>' +
      '<div class="doc" id="agrdoc">' + a.html + '</div><div class="readmsg" id="readmsg">Read to the end of the agreement first</div>' +
      '<form id="f_agreement" class="gated"><p style="margin:6px 0 4px;color:#E8A06E;font-weight:700;font-size:12px;letter-spacing:.1em;text-transform:uppercase">Initial each to show you read and understand</p>' +
      a.initials.map(function (t) { return '<label class="check"><input type="checkbox" class="ini" required><span>' + esc(t) + '</span></label>'; }).join('') +
      '<label class="field"><span>Your initials</span><input type="text" id="ag_ini" maxlength="5" autocomplete="off" required></label>' +
      '<label class="field"><span>Contractor full legal name</span><input type="text" id="ag_legal" autocomplete="name" value="' + esc(D.name) + '" required></label>' +
      '<label class="field"><span>Start date</span><input type="date" id="ag_start" required></label>' +
      '<label class="field"><span>Pay rate</span><input type="text" value="$20/hour" readonly></label>' +
      '<label class="field"><span>Phone</span><input type="tel" id="ag_phone" autocomplete="tel" value="' + esc(p.phone) + '" required></label>' +
      '<p style="font-size:13px;color:#C9D3C3">By signing, you confirm you are 18 or older, you have read all 3 pages, and you agree to this Independent Contractor Agreement.</p>' +
      '<label class="field"><span>Contractor signature (type full name)</span><input type="text" id="ag_sig" autocomplete="off" required></label><div class="err" id="ferr"></div><button class="btn">Sign Agreement</button></form>');
  }

  /* ---------- data ---------- */
  function load(quiet) {
    if (!session()) { D = null; render(); return Promise.resolve(); }
    return authed({ type: 'crew_data' }).then(function (d) {
      if (!d || !d.ok) { if (d && d.net) { if (!quiet) toast('No connection. Try again.'); return; } signOut(); return; }
      D = d; localStorage.setItem(EMAIL_KEY, d.email); if (d.setup.password) localStorage.setItem(PW_KEY, '1');
      pendingClaim = {}; render();
    }).catch(function () {});
  }
  function signOut() { localStorage.removeItem(KEY); sessionStorage.removeItem(KEY); D = null; tab = 'jobs'; view = localStorage.getItem(PW_KEY) ? 'pw' : 'email'; close(); render(); }

  /* ---------- events ---------- */
  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-act],[data-tab]'); if (!t) return;
    if (t.hasAttribute('data-tab')) {
      if (D && !setupDone()) { toast('Finish setup first, then your profile opens'); return; }
      tab = t.getAttribute('data-tab'); render(); scrollTo(0, 0); return;
    }
    var a = t.getAttribute('data-act');
    if (a === 'formopened') { toast('Come back here when you submit it'); return; } // link opens normally
    e.preventDefault();
    if (a === 'close') close();
    if (a === 'v-email') { view = 'email'; render(); }
    if (a === 'v-pw') { view = 'pw'; render(); }
    if (a === 'stay') { var on = t.getAttribute('aria-checked') !== 'true'; t.setAttribute('aria-checked', on); t.classList.toggle('off', !on); }
    if (a === 'setup') { var st = t.getAttribute('data-step'); if (st === 'password') pwSheet(false); if (st === 'agreement') agreementSheet(); }
    if (a === 'recheck') { t.disabled = true; t.textContent = 'Checking…'; load().then(function () { if (D && D.setup.paperwork !== 'done') toast('Not in yet. It can take a minute after you submit.'); else if (D) toast('You\'re all set. Jobs unlocked!'); }); }
    if (a === 'claim') {
      var id = t.getAttribute('data-id'); t.disabled = true; t.textContent = 'Claiming…';
      authed({ type: 'crew_claim', id: id }).then(function (r) {
        if (r && r.ok) { toast('You\'re on! Check My Jobs'); load(true); }
        else { pendingClaim[id] = 1; t.textContent = 'Taken'; toast('Someone got it first'); }
      }).catch(function () {});
    }
    if (a === 'dl') {
      t.disabled = true; t.textContent = 'Preparing…';
      authed({ type: 'crew_agreement' }).then(function (r) {
        t.disabled = false; t.textContent = 'Download My Signed Agreement';
        if (!r || !r.ok) return toast('Could not load it. Try again.');
        var bin = atob(r.pdf), u = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
        var link = document.createElement('a'); link.href = URL.createObjectURL(new Blob([u], { type: 'application/pdf' })); link.download = r.name; document.body.appendChild(link); link.click(); link.remove();
      }).catch(function () {});
    }
    if (a === 'chpw') pwSheet(true);
    if (a === 'signout') signOut();
  });
  document.addEventListener('submit', function (e) {
    e.preventDefault(); var f = e.target, btn = f.querySelector('button.btn');
    var busy = function (on, txt) { if (btn) { btn.disabled = on; if (txt) btn.textContent = txt; } };
    if (f.id === 'emailform') {
      var em = $('#em').value.trim(); if (!okEmail(em)) { $('#err').textContent = 'Enter your email.'; return; }
      busy(true, 'Sending…'); linkEmail = em; localStorage.setItem(EMAIL_KEY, em);
      post({ type: 'crew_login', email: em }).then(function () { view = 'sent'; render(); });
    }
    if (f.id === 'signform') {
      var em2 = $('#em').value.trim(), pw = $('#pw').value, stay = $('.sw').getAttribute('aria-checked') === 'true';
      if (!okEmail(em2) || !pw) { $('#err').textContent = 'Enter your email and password.'; return; }
      busy(true, 'Signing in…');
      post({ type: 'crew_pwlogin', email: em2, pw: pw }).then(function (r) {
        if (r && r.ok) { saveSession(r.session, stay); localStorage.setItem(EMAIL_KEY, em2); load(); return; }
        busy(false, 'Sign In');
        $('#err').textContent = r && r.locked ? 'Too many tries. Wait 15 minutes or email yourself a link.' : r && r.net ? 'No connection. Try again.' : 'That email and password don\'t match.';
      });
    }
    if (f.id === 'f_password') {
      var np = $('#np').value; if (np.length < 8) { $('#ferr').textContent = 'Use at least 8 characters.'; return; }
      var stay2 = $('#stay2').checked; busy(true, 'Saving…');
      authed({ type: 'crew_setpw', pw: np }).then(function (r) {
        if (!r || !r.ok) { busy(false, 'Save Password'); $('#ferr').textContent = (r && r.error) || 'Could not save. Try again.'; return; }
        saveSession(session(), stay2); localStorage.setItem(PW_KEY, '1'); close(); toast('Password saved'); load(true);
      }).catch(function () {});
    }
    if (f.id === 'f_agreement') {
      if (f.classList.contains('gated')) return;
      var checks = f.querySelectorAll('.ini:checked').length;
      var d = { type: 'crew_sign', read: true, checks: checks, initials: $('#ag_ini').value.trim(), legal: $('#ag_legal').value.trim(), start: $('#ag_start').value, phone: $('#ag_phone').value.trim(), sig: $('#ag_sig').value.trim(), ua: navigator.userAgent };
      if (checks !== 4 || !d.initials || !d.legal || !d.start || !d.phone || !d.sig) { $('#ferr').textContent = 'Check all 4 boxes and fill in every line.'; return; }
      if (d.sig.toLowerCase() !== d.legal.toLowerCase()) { $('#ferr').textContent = 'Type your signature the same as your full legal name.'; return; }
      busy(true, 'Signing…');
      authed(d).then(function (r) {
        if (!r || !r.ok) { busy(false, 'Sign Agreement'); $('#ferr').textContent = (r && r.error) || 'Could not sign. Try again.'; return; }
        close(); toast('Signed. A copy is in your email.'); load(true);
      }).catch(function () {});
    }
    if (f.id === 'pform') {
      busy(true, 'Saving…');
      authed({ type: 'crew_profile', birthday: $('#bd').value, phone: $('#ph').value.trim(), email: $('#pe').value.trim(), emergency: $('#ec').value.trim() }).then(function (r) {
        busy(false, 'Save Changes');
        if (r && r.ok) { D.profile = { birthday: $('#bd').value, phone: $('#ph').value.trim(), email: $('#pe').value.trim(), emergency: $('#ec').value.trim() }; toast('Saved'); }
        else toast((r && r.error) || 'Could not save. Try again.');
      }).catch(function () {});
    }
  });
  // photo: square-crop to 192 px JPEG in the browser, then save
  document.addEventListener('change', function (e) {
    if (e.target.id !== 'photo' || !e.target.files[0]) return;
    var img = new Image(), url = URL.createObjectURL(e.target.files[0]);
    img.onload = function () {
      var c = document.createElement('canvas'), S = 192, m = Math.min(img.width, img.height); c.width = c.height = S;
      c.getContext('2d').drawImage(img, (img.width - m) / 2, (img.height - m) / 2, m, m, 0, 0, S, S);
      var data = c.toDataURL('image/jpeg', 0.8); URL.revokeObjectURL(url);
      authed({ type: 'crew_photo', photo: data }).then(function (r) { if (r && r.ok) { D.photo = data; render(); toast('Photo updated'); } else toast('Could not save the photo.'); }).catch(function () {});
    };
    img.src = url;
  });
  $('#scrim').addEventListener('click', close);
  // agreement: must scroll to the end before the sign-off unlocks
  document.addEventListener('scroll', function (e) {
    var d = e.target; if (!d || d.id !== 'agrdoc') return;
    var bar = $('#readbar'); if (bar) bar.style.width = Math.round(Math.min(1, (d.scrollTop + d.clientHeight) / d.scrollHeight) * 100) + '%';
    if (d.scrollTop + d.clientHeight >= d.scrollHeight - 8) { var f = $('#f_agreement'); if (f && f.classList.contains('gated')) { f.classList.remove('gated'); $('#readtxt').textContent = '✓ You read the full agreement'; $('#readmsg').classList.remove('on'); } }
  }, true);
  document.addEventListener('pointerdown', function (e) {
    var f = e.target.closest && e.target.closest('form.gated'); if (!f) return;
    e.preventDefault(); var m = $('#readmsg'); m.classList.remove('on'); void m.offsetWidth; m.classList.add('on');
    var d = $('#agrdoc'); d.classList.remove('nudge'); void d.offsetWidth; d.classList.add('nudge');
  }, true);
  // refresh when the app comes back to the front
  document.addEventListener('visibilitychange', function () { if (!document.hidden && D) load(true); });

  /* ---------- start ---------- */
  view = localStorage.getItem(PW_KEY) ? 'pw' : 'email';
  var m = /(?:^#|&)t=([A-Za-z0-9]{24,64})/.exec(location.hash || '');
  if (m) {
    history.replaceState(null, '', location.pathname);
    post({ type: 'crew_session', t: m[1] }).then(function (r) {
      if (r && r.ok && r.session) { saveSession(r.session, true); load(); }
      else { D = null; view = 'email'; render(); $('#err').textContent = 'That link expired. Enter your email for a new one.'; }
    });
  } else load();
})();

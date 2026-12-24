/* Quote page: price calculator ported 1:1 from the approved mock (Prices.dc.html). */
(function () {
  "use strict";
  var P = window.KCJH_PRICES; // master price list: js/prices.js
  var MO = P.mattressOnly || { one: 99, set: 129 }; // mattress-only job prices (12/10)

  var LOADS = [
    { id: 's', beds: '1 item', sub: 'Single item', ex: 'One couch, one appliance or a few bags', price: P.loads.s, fill: 0 },
    { id: 'q', beds: '1 pickup bed', sub: '¼ trailer · about 3 cubic yards', ex: 'A few pieces of furniture', price: P.loads.q, fill: 1 },
    { id: 'h', beds: '2 pickup beds', sub: '½ trailer · about 6 cubic yards', ex: 'About one room', price: P.loads.h, fill: 2 },
    { id: 't', beds: '3 pickup beds', sub: '¾ trailer · about 9.5 cubic yards', ex: 'A one-car garage', price: P.loads.t, fill: 3 },
    { id: 'f', beds: '4 pickup beds', sub: 'Full trailer · 12.5 cubic yards', ex: 'A two-car garage or studio apartment', price: P.loads.f, fill: 4 }
  ];
  var ADDONS = [
    { id: 'mat', name: 'Mattress or sleeper sofa', note: '$' + MO.one + ' on its own, skip Step 1 · +$' + P.addons.mat + ' with a load', price: P.addons.mat },
    { id: 'bs', name: 'Box spring', note: '$' + MO.set + ' with one mattress on its own · +$' + P.addons.mat + ' with a load', price: P.addons.mat },
    { id: 'fr', name: 'Fridge, freezer or AC', note: '+$' + P.addons.fr + ' each (Freon removal)', price: P.addons.fr },
    { id: 'tv', name: 'Electronics or tires', note: 'TVs, monitors, computers, tires · +$' + P.addons.tv + ' each', price: P.addons.tv },
    { id: 'st', name: 'Flights of stairs', note: '+$' + P.addons.st + ' per flight, up or down', price: P.addons.st }
  ];
  var SPECIALS = [
    { id: 'big', name: 'Misc. large item', note: 'Ex. piano, shed, hot tub, playset · we quote it', price: 0, ask: true },
    { id: 'dirt', name: 'Heavy material', note: 'Ex. dirt, concrete, brick, roofing · we quote it', price: 0, ask: true }
  ];
  var EXTRAS = ADDONS.concat(SPECIALS);
  var TIER = [0, P.loads.q, P.loads.h, P.loads.t];

  // Image files (img/<name>.webp at full size, img/<name>-800.webp for phones).
  var IMG = {
    s: { name: 'load-single-item', w: 1200, h: 675 },
    q: { name: 'load-quarter-trailer', w: 1200, h: 675 },
    h: { name: 'load-half-trailer', w: 1200, h: 675 },
    t: { name: 'load-three-quarter-trailer', w: 1200, h: 675 },
    f: { name: 'load-full-trailer', w: 1200, h: 675 },
    empty: { name: 'load-empty-trailer-default', w: 1200, h: 675 },
    big: { name: 'home-hero-junk-removal-kansas-city', w: 1536, h: 1024 },
    flex: { name: 'load-bigger-than-one-trailer', w: 1200, h: 799 }
  };

  var state = { load: null, qty: {}, sent: false, beds: 0, matOne: '' }; // matOne: '' (not answered) | 'yes' | 'no'

  var money = function (n) { return '$' + n.toLocaleString('en-US'); };
  var $ = function (id) { return document.getElementById(id); };
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  /* ---------- Greeting / contact ---------- */
  var K = window.KCJH;
  var form = $('quote-form');
  var F = function (n) { return form.elements.namedItem(n); };
  var fName = F('name'), fEmail = F('email'), fZip = F('zip'), fNotes = F('notes');
  var fStreet = F('street'), fCity = F('city'), fPhone = F('phone'), fDays = F('days'), fHp = F('website');
  var fReachPhone = F('reach_phone');

  /* ---------- Best way to reach you: phone box when Text/Call, SMS consent only when Text ---------- */
  function reachVal() { var r = form.querySelector('input[name="reach"]:checked'); return r ? r.value : 'email'; }
  function showReach() {
    var v = reachVal();
    $('q-phone').hidden = v === 'email' || mode === 'onsite'; // on-site mode already asks for a phone
    $('sms-consent').hidden = v !== 'text';
    if ($('q-phone').hidden) K.markField(fReachPhone, '');
  }
  $('q-reach').addEventListener('change', showReach);

  /* ---------- Optional photos (shrunk on the device, sent with the quote) ---------- */
  var MAX_PHOTOS = 5, photos = [];
  var SRC = (function () {
    var s = K.landingSrc();
    try { if (s) sessionStorage.setItem('kcjh_src', s); else s = sessionStorage.getItem('kcjh_src') || ''; } catch (e) {}
    return s;
  })();
  (function () {
    var input = $('photo-input'), box = $('photo-thumbs'), cnt = $('photo-count');
    if (!input) return;
    var btn = document.querySelector('.photo-btn');
    // A real button (keyboard and screen reader reachable) that opens the hidden file picker.
    btn.addEventListener('click', function () { input.click(); });
    function shrink(file) {
      return new Promise(function (res) {
        var img = new Image();
        img.onload = function () {
          var s = Math.min(1, 1600 / Math.max(img.width, img.height)), cv = document.createElement('canvas');
          cv.width = Math.round(img.width * s); cv.height = Math.round(img.height * s);
          cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
          URL.revokeObjectURL(img.src);
          res(cv.toDataURL('image/jpeg', 0.8));
        };
        img.onerror = function () { res(null); };
        img.src = URL.createObjectURL(file);
      });
    }
    function draw() {
      box.innerHTML = '';
      photos.forEach(function (p, i) {
        var d = document.createElement('div'), im = document.createElement('img'), x = document.createElement('button');
        im.src = p; im.alt = 'Photo ' + (i + 1);
        x.type = 'button'; x.textContent = '\u00d7'; x.setAttribute('aria-label', 'Remove photo ' + (i + 1));
        x.onclick = function () { photos.splice(i, 1); draw(); };
        d.appendChild(im); d.appendChild(x); box.appendChild(d);
      });
      cnt.hidden = !photos.length;
      cnt.textContent = photos.length + ' of ' + MAX_PHOTOS + ' photos added';
      btn.textContent = photos.length ? '+ Add more photos' : '+ Add photos';
      btn.style.display = photos.length >= MAX_PHOTOS ? 'none' : '';
    }
    input.addEventListener('change', function () {
      var files = [].slice.call(input.files).filter(function (f) { return /^image\//.test(f.type); }).slice(0, MAX_PHOTOS - photos.length);
      Promise.all(files.map(shrink)).then(function (r) {
        r.forEach(function (p) { if (p) photos.push(p); });
        draw(); input.value = '';
      });
    });
  })();

  // Who is this? {code, first, zip} from this tab's session, else looked up by the #r= code.
  var ident = null;
  var identPending = false;
  var hashCode = (function () {
    var m = /(?:^#|&)r=([A-Za-z0-9_-]{4,32})(?:&|$)/.exec(location.hash || '');
    return m ? m[1] : '';
  })();

  function showIdent(who) {
    ident = who;
    var first = who.first;
    $('greet').textContent = 'Hi ' + first + ", let's price your junk removal";
    $('as-name').textContent = who.name || first;
    if (who.email) { $('as-email').textContent = who.email; $('as-email').hidden = false; }
    $('as-zip').textContent = who.zip ? 'ZIP ' + who.zip : '';
    $('as-zip').hidden = !who.zip;
    $('sending-as').hidden = false;
    $('contact-fields').hidden = true;
    $('not-you').textContent = 'Not ' + first + '? Just reply to your quote email.';
    $('not-you').hidden = false;
    if (who.zip && !fZip.value) fZip.value = who.zip;
  }
  function showGeneric() {
    ident = null;
    $('sending-as').hidden = true;
    $('not-you').hidden = true;
    $('contact-fields').hidden = false;
  }

  (function initIdent() {
    var saved = K.loadLead();
    // The #r= lookup returns first name + ZIP only (12/19 privacy fix), so a saved lead may have a code and no email.
    if (saved && (saved.email || saved.code) && (!hashCode || saved.code === hashCode)) {
      showIdent({ code: saved.code || '', first: saved.first, name: saved.name || '', email: saved.email || '', zip: saved.zip || '' });
      return;
    }
    if (!hashCode) { showGeneric(); return; }
    identPending = true;
    K.lookup(hashCode).then(function (r) {
      identPending = false;
      var first = r && r.ok && typeof r.first === 'string' ? K.firstName(r.first).slice(0, 40) : '';
      if (first) {
        var zip = typeof r.zip === 'string' && /^\d{5}$/.test(r.zip) ? r.zip : '';
        var who = { code: hashCode, first: first, zip: zip, name: '', email: '' }; // the backend fills name + email from the code
        K.saveLead(who);
        showIdent(who);
        render(); // ZIP came from the lookup: re-price so the trip fee shows
      } else {
        showGeneric();
      }
    });
  })();

  /* ---------- Build Step 1 load options ---------- */
  var loadsBox = $('loads');
  var loadBtns = LOADS.map(function (l, i) {
    var b = el('button', 'kc-opt');
    b.type = 'button';
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-checked', 'false');
    var r = el('span', 'kc-radio'); r.setAttribute('aria-hidden', 'true'); r.appendChild(el('span'));
    var t = el('span', 'kc-opt-text');
    t.appendChild(el('span', 'kc-beds', l.beds));
    t.appendChild(el('span', 'kc-sub', l.sub));
    b.appendChild(r);
    b.appendChild(t);
    b.appendChild(el('span', 'kc-price', money(l.price)));
    b.addEventListener('click', function () { state.load = l.id; state.beds = 0; render(); });
    b.addEventListener('keydown', function (e) {
      var d = (e.key === 'ArrowDown' || e.key === 'ArrowRight') ? 1 : (e.key === 'ArrowUp' || e.key === 'ArrowLeft') ? -1 : 0;
      if (!d) return;
      e.preventDefault();
      var n = (i + d + LOADS.length) % LOADS.length;
      state.load = LOADS[n].id; state.beds = 0; render();
      loadBtns[n].focus();
    });
    loadsBox.appendChild(b);
    return b;
  });

  /* ---------- Build Step 2 extras ---------- */
  var extrasBox = $('extras');
  var extraEls = EXTRAS.map(function (a) {
    var card = el('div', 'extra');
    var txt = el('div', 'extra-text');
    txt.appendChild(el('strong', null, a.name));
    txt.appendChild(el('span', null, a.note));
    var st = el('div', 'stepper');
    var dec = el('button', 'step-btn', '−'); dec.type = 'button'; dec.setAttribute('aria-label', 'Remove one: ' + a.name);
    var qty = el('span', 'qty', '0');
    var inc = el('button', 'step-btn plus', '+'); inc.type = 'button'; inc.setAttribute('aria-label', 'Add one: ' + a.name);
    dec.addEventListener('click', function () { setQty(a.id, -1); });
    inc.addEventListener('click', function () { setQty(a.id, 1); });
    st.appendChild(dec); st.appendChild(qty); st.appendChild(inc);
    card.appendChild(txt); card.appendChild(st);
    extrasBox.appendChild(card);
    return { card: card, qty: qty };
  });

  function setQty(id, d) {
    var next = Object.assign({}, state.qty);
    next[id] = Math.max(0, Math.min(20, (next[id] || 0) + d));
    state.qty = next;
    render();
  }

  $('big-inc').addEventListener('click', function () { var b = state.beds; state.beds = b ? Math.min(14, b + 2) : 6; render(); });
  $('big-dec').addEventListener('click', function () { var b = state.beds; state.beds = b > 6 ? b - 2 : 0; render(); });

  function setImg(img, key, alt) {
    var m = IMG[key];
    var full = 'img/' + m.name + '.webp';
    if (img.getAttribute('src') !== full) {
      img.src = full;
      img.srcset = 'img/' + m.name + '-800.webp 800w, ' + full + ' ' + m.w + 'w';
      img.width = m.w; img.height = m.h;
    }
    img.alt = alt;
  }

  /* ---------- "Is the mattress your one item?" (Single item + mattress group) ---------- */
  var matBox = $('mat-one'), matShown = false;
  if (matBox) matBox.addEventListener('change', function (e) {
    if (e.target && e.target.name === 'mat_one') { state.matOne = e.target.value === 'yes' ? 'yes' : 'no'; render(); }
  });
  function renderMatOne(c) {
    if (!matBox) return;
    var show = !!c.askOne;
    matBox.hidden = !show;
    if (show) {
      var m = c.m, bs = c.bs, n = m + bs, set = m > 0 && bs > 0;
      var q = n === 1 ? (m ? 'Is the mattress or sleeper sofa your one item?' : 'Is the box spring your one item?')
        : set && n === 2 ? 'Are the mattress and box spring your one item?'
        : !bs ? 'Is one of the mattresses your one item?' : !m ? 'Is one of the box springs your one item?' : 'Is a mattress set your one item?';
      var yes = (set ? MO.set : MO.one) + (n - (set ? 2 : 1)) * P.addons.mat, no = P.loads.s + n * P.addons.mat;
      $('mat-one-q').textContent = q;
      $('mat-one-note').textContent = 'Yes is ' + money(yes) + '. No is ' + money(P.loads.s) + ' for your other item plus ' + money(n * P.addons.mat) + '.';
      [].forEach.call(matBox.querySelectorAll('input[name="mat_one"]'), function (r) { r.checked = r.value === state.matOne; });
      if (!matShown) $('mat-one-live').textContent = 'New question below: ' + q;
    } else if (matShown) {
      $('mat-one-live').textContent = '';
    }
    matShown = show;
  }

  /* ---------- Pricing (same math as the mock) ---------- */
  var current = {};
  function compute() {
    var q = state.qty;
    var chosen = LOADS.filter(function (l) { return l.id === state.load; })[0];
    var big = state.beds;
    var bigPrice = Math.floor(big / 4) * P.loads.f + TIER[big % 4];
    var trailers = big / 4;
    var tTxt = (Number.isInteger(trailers) ? trailers : trailers.toFixed(1)) + ' trailers';
    var beyond = big >= 14;
    var capped = big >= 12 && !beyond;
    var rTxt = beyond ? "Whoa, that's a lot of stuff" : capped ? 'A 3-bedroom house or larger' : trailers >= 2.5 ? 'A 2-bed, 1-bath house' : trailers >= 2 ? 'A 2-bedroom apartment' : 'A 1-bedroom apartment';
    var bigMoney = beyond ? '' : money(bigPrice) + (capped ? '+' : '');
    var total = beyond ? 0 : big ? bigPrice : (chosen ? chosen.price : 0);
    var lines = big
      ? [{ label: beyond ? 'Bigger than a 3-bedroom house' : rTxt, amt: beyond ? '' : bigMoney }]
      : chosen ? [{ label: chosen.beds + (chosen.fill ? ' (' + chosen.sub.split(' · ')[0] + ')' : ''), amt: money(chosen.price) }] : [{ label: 'Pick how much you have in Step 1', amt: '—' }];
    var asked = false;
    EXTRAS.forEach(function (a) {
      var n = q[a.id] || 0;
      if (n) { total += n * a.price; if (a.ask) asked = true; lines.push({ label: a.name + ' × ' + n, amt: a.ask ? 'We quote' : (a.price ? money(n * a.price) : 'Included') }); }
    });
    // Mattress-only job (12/10): no load and no other items, only mattresses/box springs (stairs still add).
    // One piece $99, a mattress + box spring set $129, each extra piece +$50 (prices.js mattressOnly + addons.mat).
    // Also when Step 1 says "Single item" and the only items are mattresses/box springs: the mattress IS the single
    // item, so it gets the mattress price, not $150 + $50 (fix 12/10).
    // 12/10 follow-up: with "Single item" we ASK "Is the mattress your one item?" (Step 2). Yes = mattress price.
    // No or not answered = $150 single item + $50 per mattress/box spring, so a couch + mattress is never undercharged.
    var m = q.mat || 0, bs = q.bs || 0;
    var matItems = (m + bs) > 0 && EXTRAS.every(function (a) { return a.id === 'mat' || a.id === 'bs' || a.id === 'st' || !(q[a.id] > 0); });
    var askOne = !big && !!chosen && chosen.id === 's' && matItems;
    var onlyMat = !big && matItems && (!chosen || (askOne && state.matOne === 'yes'));
    if (onlyMat) {
      var set = m > 0 && bs > 0, rest = m + bs - (set ? 2 : 1);
      total += (set ? MO.set : MO.one) + rest * P.addons.mat - (m + bs) * P.addons.mat - (chosen ? chosen.price : 0);
      lines = lines.filter(function (l) { return !/^(Mattress or sleeper sofa|Box spring) ×/.test(l.label); });
      if (chosen) lines.shift(); // drop the "1 item $150" line: the mattress line replaces it
      var at = chosen ? 0 : 1;
      lines.splice(at, 0, { label: set ? 'Mattress + box spring pickup' : 'Mattress pickup', amt: money(set ? MO.set : MO.one) });
      if (rest) lines.splice(at + 1, 0, { label: 'Extra mattress or box spring × ' + rest, amt: money(rest * P.addons.mat) });
    }
    // Something picked in Step 2 only: drop the "pick Step 1" placeholder line.
    if (!big && !chosen && (total > 0 || asked)) lines.shift();
    // Minimum charge: extras alone (e.g. one fridge) still cost at least a single-item pickup (prices.js loads.s).
    if (!onlyMat && !beyond && !big && !chosen && total > 0 && total < P.loads.s) { lines.push({ label: 'Minimum pickup (single item price)', amt: money(P.loads.s - total) }); total = P.loads.s; }
    var trip = window.KCJH_TRIP ? window.KCJH_TRIP(fZip.value) : null;
    if (trip && trip.tier && !beyond) {
      if (trip.ask) { asked = true; lines.push({ label: trip.label, amt: 'We confirm' }); }
      else { total += trip.fee; lines.push({ label: trip.label, amt: money(trip.fee) }); }
    }
    return {
      chosen: chosen, big: big, beyond: beyond, capped: capped, rTxt: rTxt, tTxt: tTxt, bigMoney: bigMoney, trailers: trailers,
      lines: lines, total: total, asked: asked, askOne: askOne, m: m, bs: bs,
      totalText: beyond ? 'Free on-site estimate' : (asked && total === 0) ? 'Priced on site' : (asked || capped) ? money(total) + '+' : money(total)
    };
  }

  // Screen readers: one short sentence after the taps settle (items + new total), instead of every line re-read (12/24).
  var sayTimer = null, lastSaid = null;
  function announceTotal(c) {
    var live = $('est-live');
    if (!live) return;
    var parts = c.lines.map(function (l) { return l.label + ', ' + l.amt; });
    var say = parts.join('. ') + (parts.length ? '. ' : '') + 'Estimated total ' + c.totalText + '.';
    if (lastSaid === null) { lastSaid = say; return; } // nothing on page load
    if (say === lastSaid) return;
    lastSaid = say;
    clearTimeout(sayTimer);
    sayTimer = setTimeout(function () { live.textContent = say; }, 600);
  }

  function render() {
    var c = current = compute();
    var big = c.big, chosen = c.chosen, beyond = c.beyond, capped = c.capped, trailers = c.trailers;

    // Step 1 options
    LOADS.forEach(function (l, i) {
      var on = !big && l.id === state.load;
      loadBtns[i].setAttribute('aria-checked', on ? 'true' : 'false');
      loadBtns[i].tabIndex = (on || (!state.load || big) && i === 0) ? 0 : -1;
    });

    // Step 1 photo + caption
    var fig = $('fig');
    fig.classList.toggle('kc-fighide', !!big);
    var key = beyond ? 'flex' : big ? 'big' : chosen ? chosen.id : 'empty';
    var alt = (!big && !chosen) ? 'Our empty KC Junk Haulers trailer' : 'Example load: our trailer with ' + (big ? c.tTxt : chosen.beds.toLowerCase());
    setImg($('sel-img'), key, alt);
    setImg($('box-img'), beyond ? 'flex' : 'big', beyond ? 'Matthew and Andrew flexing in front of their loaded trailer' : 'Matthew and Andrew with their loaded trailer');
    $('sel-label').textContent = beyond ? 'We were born ready for this one.' : big ? c.rTxt : (chosen ? chosen.ex : 'Tap a size to see it loaded');

    // Bigger job box
    $('big').classList.toggle('on', !!big);
    // Same photo (10) for both bigger-job states, so it keeps the mock's alt for that photo.
    $('beyond-badge').hidden = !beyond;
    var bigLabel = beyond ? 'Okay, we need to see this in person' : big ? c.rTxt.replace(/^A /, '') + ' · ' + c.bigMoney : 'More than a full trailer';
    if ($('big-label').textContent !== bigLabel) $('big-label').textContent = bigLabel;
    $('big-note').textContent = !big ? 'Moving out, downsizing or clearing a whole house? This is your spot.'
      : beyond ? "At this point a calculator can't do it justice. We'll pop over for free, and no, you don't have to clean up first."
      : capped ? "Is there a basement? There's always a basement. We'll come count the boxes, no charge."
      : trailers >= 2.5 ? "A whole house of stuff and you're still tapping. Respect. Free look-see, on us."
      : trailers >= 2 ? "Two bedrooms of stuff. Your neighbors are already cheering. We'll swing by and eyeball it for free."
      : "A whole apartment? Bold. We love it. Here's your estimate, or tap the free on-site estimate below and we'll look first.";

    // Step 2 extras
    EXTRAS.forEach(function (a, i) {
      var n = state.qty[a.id] || 0;
      if (extraEls[i].qty.textContent !== String(n)) extraEls[i].qty.textContent = String(n);
      extraEls[i].card.classList.toggle('on', n > 0);
    });

    // "Is the mattress your one item?" (only with Single item + only mattresses/box springs)
    renderMatOne(c);

    // Estimate
    var box = $('lines');
    box.textContent = '';
    c.lines.forEach(function (ln) {
      var row = el('div', 'kc-line');
      row.appendChild(el('span', null, ln.label));
      row.appendChild(el('strong', null, ln.amt));
      box.appendChild(row);
    });
    var tot = $('total');
    tot.textContent = c.totalText;
    tot.classList.toggle('beyond', beyond);
    announceTotal(c);
    $('est-note').textContent = beyond ? "We've gotta see it to price it. Free on-site estimate, and the snacks are optional (but appreciated)." : 'Final price is confirmed on site before we start.';

    // Bigger than a 3-bedroom house: switch the send form to the on-site estimate.
    if (beyond && !state.wasBeyond && !state.sent) setMode('onsite');
    state.wasBeyond = beyond;
    if ($('to-quote')) $('to-quote').hidden = mode !== 'onsite' || beyond;
  }

  /* ---------- Send: instant quote or free on-site estimate ---------- */
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  var err = $('quote-error');
  var submit = $('quote-submit');
  var sending = false;
  var LOADED = Date.now();
  var mode = 'quote';
  var LABEL = { quote: 'Request My Quote', onsite: 'Request My Free Estimate' };

  function setMode(m) {
    if (state.sent || sending || m === mode) return;
    if (m === 'quote' && current.beyond) return; // bigger than a 3-bedroom house = on-site only
    mode = m;
    var on = m === 'onsite';
    $('onsite-head').hidden = !on;
    $('onsite-fields').hidden = !on;
    $('to-quote').hidden = !on || !!current.beyond;
    $('to-onsite').hidden = on;
    fPhone.required = on;
    if (!on) K.markField(fPhone, '');
    submit.textContent = LABEL[m];
    err.hidden = true;
    showReach();
  }

  $('to-onsite').addEventListener('click', function () {
    setMode('onsite');
    form.scrollIntoView({ behavior: 'smooth', block: 'start' });
    setTimeout(function () { (fStreet.value ? fPhone : fStreet).focus({ preventScroll: true }); }, 450);
  });
  $('to-quote').addEventListener('click', function () {
    setMode('quote');
    submit.focus();
  });

  // Clear a field's message as soon as it is edited.
  [fName, fEmail, fZip, fStreet, fCity, fPhone, fReachPhone].forEach(function (f) {
    f.addEventListener('input', function () { if (f.getAttribute('aria-invalid') === 'true') K.markField(f, ''); });
    if (f === fZip) f.addEventListener('input', function () { render(); });
  });

  function phoneDigits(v) {
    var d = String(v || '').replace(/\D/g, '');
    if (d.length === 11 && d.charAt(0) === '1') d = d.slice(1);
    return d;
  }

  function fail(msg, focusEl) {
    err.textContent = msg;
    err.hidden = false;
    if (focusEl) focusEl.focus();
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (state.sent || sending) return;
    // Spam check (12/19): the backend drops forms sent under 3 s after the page opened. A very fast real person just waits the rest.
    var since = Date.now() - LOADED;
    if (since < 3000) { setTimeout(function () { form.dispatchEvent(new Event('submit', { cancelable: true })); }, 3050 - since); return; }
    if (identPending) return fail('One sec, still loading your details. Try again in a moment.', null);
    var c = current;
    var onsite = mode === 'onsite';
    var hasExtras = EXTRAS.some(function (a) { return (state.qty[a.id] || 0) > 0; });
    if (!onsite && !c.big && !c.chosen && !hasExtras) {
      fail('Pick how much you have in Step 1 first.', null);
      $('step1').scrollIntoView({ behavior: 'smooth', block: 'start' });
      setTimeout(function () { loadBtns[0].focus({ preventScroll: true }); }, 500);
      return;
    }

    // Validate every required field, then focus the first problem.
    var bad = [];
    var name = '', email = '';
    if (!ident) {
      name = fName.value.trim(); email = fEmail.value.trim();
      if (!K.markField(fName, name ? '' : 'Please enter your name.')) bad.push(fName);
      if (!K.markField(fEmail, !email ? 'Please enter your email.' : EMAIL_RE.test(email) ? '' : "That email doesn't look quite right.")) bad.push(fEmail);
    }
    var street = fStreet.value.trim(), city = fCity.value.trim();
    var zip = fZip.value.replace(/\D/g, '').slice(0, 5);
    fZip.value = zip;
    c = current = compute(); // lines + total always match the ZIP we send
    if (!K.markField(fStreet, street ? '' : 'Please enter the street address.')) bad.push(fStreet);
    if (!K.markField(fCity, city ? '' : 'Please enter the city.')) bad.push(fCity);
    if (!K.markField(fZip, /^\d{5}$/.test(zip) ? '' : 'Please enter a 5-digit ZIP code.')) bad.push(fZip);
    var phone = '';
    if (onsite) {
      phone = fPhone.value.trim();
      var pd = phoneDigits(phone);
      if (!K.markField(fPhone, !phone ? 'Please enter a phone number so we can set a time.' : pd.length === 10 ? '' : 'Please enter a 10-digit phone number.')) bad.push(fPhone);
    }
    var reach = reachVal();
    if (!onsite && reach !== 'email') {
      phone = fReachPhone.value.trim();
      var rd = phoneDigits(phone);
      if (!K.markField(fReachPhone, !phone ? 'Please enter your mobile number, or pick Just email.' : rd.length === 10 ? '' : 'Please enter a 10-digit phone number.')) bad.push(fReachPhone);
    }
    if (bad.length) {
      err.hidden = true;
      bad[0].focus();
      return;
    }
    err.hidden = true;

    var addons = {};
    EXTRAS.forEach(function (a) { addons[a.id] = state.qty[a.id] || 0; });
    var code = ident ? ident.code : '';
    var payload = { type: onsite ? 'onsite' : 'quote', code: code };
    // 12/19: send name + email whenever this phone knows them, so the quote still lands if the lead post was lost.
    payload.name = name || (ident && ident.name) || ''; payload.email = email || (ident && ident.email) || '';
    if (!payload.name) delete payload.name; if (!payload.email) delete payload.email;
    if (phone) payload.phone = phone;
    payload.reach = reach;
    payload.address = { street: street, city: city, zip: zip };
    if (onsite) payload.days = fDays.value.trim();
    payload.load = c.big ? null : state.load;
    payload.bigTier = c.big;
    payload.addons = addons;
    if (c.askOne) payload.matOne = state.matOne || 'unanswered'; // backend prices "unanswered" as No
    payload.notes = fNotes.value.trim();
    payload.lines = c.lines.map(function (ln) { return { label: ln.label, amt: ln.amt }; });
    payload.total = c.totalText;
    payload.website = fHp ? fHp.value : '';
    payload.ts = Date.now() - LOADED; // ms the form was open
    payload.src = SRC;
    payload.visitor = window.KCJH_TRAFFIC ? window.KCJH_TRAFFIC.visitor() : '';
    if (photos.length) payload.photos = photos.slice(0, MAX_PHOTOS);

    sending = true;
    submit.disabled = true;
    var first0 = ident ? ident.first : K.firstName(name);
    var thanksUrl = 'thanks.html?t=' + (onsite ? 'onsite' : 'quote') + '&n=' + encodeURIComponent(first0 || '') + (onsite ? '' : '&total=' + encodeURIComponent(c.totalText || '') + '&r=' + reach);
    // 12/19 speed fix: save it, pulse the button, go straight to the thank-you page (it does the sending).
    if (K.queue && K.queue(payload)) {
      state.sent = true;
      submit.textContent = 'Sent ✓';
      submit.classList.add('pulse-ok');
      setTimeout(function () { location.href = thanksUrl + '&q=1'; }, 350);
      return;
    }
    submit.textContent = 'Sending…';

    K.send(payload).then(function (res) {
      sending = false;
      if (!res || !res.ok) {
        submit.disabled = false;
        submit.textContent = LABEL[mode];
        fail(K.SUPPORT, null);
        return;
      }
      state.sent = true;
      var first = ident ? ident.first : K.firstName(name);
      location.href = 'thanks.html?t=' + (onsite ? 'onsite' : 'quote') + '&n=' + encodeURIComponent(first || '') + (onsite ? '' : '&total=' + encodeURIComponent(c.totalText || '') + '&r=' + reach);
      return;
      var hi = first ? ', ' + first : '';
      var msg = $('sent-msg');
      msg.textContent = onsite
        ? "You're on the list" + hi + "! We'll call or text to set a time for your free estimate."
        : 'Thanks' + hi + "! Your estimate is in. We'll contact you to set a pickup time.";
      msg.hidden = false;
      submit.textContent = 'Sent';
      $('to-quote').hidden = true;
      $('to-onsite').hidden = true;
      msg.focus();
    });
  });

  render();

  // Warm the cache for the other load photos once the page is idle.
  window.addEventListener('load', function () {
    var small = window.matchMedia('(max-width: 600px)').matches;
    setTimeout(function () {
      ['s', 'q', 'h', 't', 'f', 'big', 'flex'].forEach(function (k) {
        var im = new Image();
        im.src = 'img/' + IMG[k].name + (small ? '-800' : '') + '.webp';
      });
    }, 1200);
  });
})();

/* Quote page: price calculator ported 1:1 from the approved mock (Prices.dc.html). */
(function () {
  "use strict";

  var LOADS = [
    { id: 's', beds: '1 item', sub: 'Single item', ex: 'One couch, one appliance or a few bags', price: 150, fill: 0 },
    { id: 'q', beds: '1 pickup bed', sub: '¼ trailer · about 3 cubic yards', ex: 'A few pieces of furniture', price: 225, fill: 1 },
    { id: 'h', beds: '2 pickup beds', sub: '½ trailer · about 6 cubic yards', ex: 'About one room', price: 350, fill: 2 },
    { id: 't', beds: '3 pickup beds', sub: '¾ trailer · about 9.5 cubic yards', ex: 'A one-car garage', price: 500, fill: 3 },
    { id: 'f', beds: '4 pickup beds', sub: 'Full trailer · 12.5 cubic yards', ex: 'A two-car garage or studio apartment', price: 650, fill: 4 }
  ];
  var ADDONS = [
    { id: 'mat', name: 'Mattress, box spring or sleeper sofa', note: '+$50 each', price: 50 },
    { id: 'fr', name: 'Fridge, freezer or AC', note: '+$100 each (Freon removal)', price: 100 },
    { id: 'tv', name: 'Electronics or tires', note: 'TVs, monitors, computers, tires · +$25 each', price: 25 },
    { id: 'st', name: 'Flights of stairs', note: '+$25 per flight, up or down', price: 25 }
  ];
  var SPECIALS = [
    { id: 'big', name: 'Misc. large item', note: 'Ex. piano, shed, hot tub, playset · we quote it', price: 0, ask: true },
    { id: 'dirt', name: 'Heavy material', note: 'Ex. dirt, concrete, brick, roofing · we quote it', price: 0, ask: true }
  ];
  var EXTRAS = ADDONS.concat(SPECIALS);
  var TIER = [0, 225, 350, 500];

  // Image files (img/<name>.jpg at full size, img/<name>-800.jpg for phones).
  var IMG = {
    s: { name: 'load-single-item', w: 1200, h: 675 },
    q: { name: 'load-quarter-trailer', w: 1200, h: 675 },
    h: { name: 'load-half-trailer', w: 1200, h: 675 },
    t: { name: 'load-three-quarter-trailer', w: 1200, h: 675 },
    f: { name: 'load-full-trailer', w: 1200, h: 675 },
    empty: { name: 'load-empty-trailer-default', w: 1200, h: 675 },
    big: { name: 'load-bigger-than-one-trailer', w: 1200, h: 799 }
  };

  var state = { load: null, qty: {}, sent: false, beds: 0, mil: false };

  var money = function (n) { return '$' + n.toLocaleString('en-US'); };
  var $ = function (id) { return document.getElementById(id); };
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  /* ---------- Greeting / contact ---------- */
  var lead = window.KCJH.loadLead();
  var form = $('quote-form');
  var fName = form.elements.namedItem('name');
  var fEmail = form.elements.namedItem('email');
  var fZip = form.elements.namedItem('zip');
  var fNotes = form.elements.namedItem('notes');
  if (lead) {
    var first = window.KCJH.firstName(lead.name);
    $('greet').textContent = 'Hi ' + first + ", let's price your junk removal";
    $('as-name').textContent = first;
    $('as-email').textContent = lead.email;
    $('as-zip').textContent = lead.zip || '';
    $('sending-as').hidden = false;
    $('not-you').textContent = 'Not ' + first + '? Just reply to your quote email.';
    $('not-you').hidden = false;
  } else {
    $('contact-fields').hidden = false;
  }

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
    var qty = el('span', 'qty', '0'); qty.setAttribute('aria-live', 'polite');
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
  $('mil').addEventListener('click', function () { state.mil = !state.mil; render(); });

  function setImg(img, key, alt) {
    var m = IMG[key];
    var full = 'img/' + m.name + '.jpg';
    if (img.getAttribute('src') !== full) {
      img.src = full;
      img.srcset = 'img/' + m.name + '-800.jpg 800w, ' + full + ' ' + m.w + 'w';
      img.width = m.w; img.height = m.h;
    }
    img.alt = alt;
  }

  /* ---------- Pricing (same math as the mock) ---------- */
  var current = {};
  function compute() {
    var q = state.qty;
    var chosen = LOADS.filter(function (l) { return l.id === state.load; })[0];
    var big = state.beds;
    var bigPrice = Math.floor(big / 4) * 650 + TIER[big % 4];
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
    if (state.mil && !beyond && total > 0) { var disc = Math.round(total * 0.1); lines.push({ label: 'Military & first responder (10% off)', amt: '−' + money(disc) }); total -= disc; }
    return {
      chosen: chosen, big: big, beyond: beyond, capped: capped, rTxt: rTxt, tTxt: tTxt, bigMoney: bigMoney, trailers: trailers,
      lines: lines, total: total, asked: asked,
      totalText: beyond ? "Bring snacks, we're coming over" : (asked || capped) ? money(total) + '+' : money(total)
    };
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
    var key = big ? 'big' : chosen ? chosen.id : 'empty';
    var alt = (!big && !chosen) ? 'Our empty KC Junk Haulers trailer' : 'Example load: our trailer with ' + (big ? c.tTxt : chosen.beds.toLowerCase());
    setImg($('sel-img'), key, alt);
    $('sel-label').textContent = beyond ? 'We were born ready for this one.' : big ? c.rTxt : (chosen ? chosen.ex : 'Tap a size to see it loaded');

    // Bigger job box
    $('big').classList.toggle('on', !!big);
    // Same photo (10) for both bigger-job states, so it keeps the mock's alt for that photo.
    $('beyond-badge').hidden = !beyond;
    $('big-label').textContent = beyond ? 'Okay, we need to see this in person' : big ? c.rTxt.replace(/^A /, '') + ' · ' + c.bigMoney : 'More than a full trailer';
    $('big-note').textContent = !big ? 'Moving out, downsizing or clearing a whole house? This is your spot.'
      : beyond ? "At this point a calculator can't do it justice. We'll pop over for free, and no, you don't have to clean up first."
      : capped ? "Is there a basement? There's always a basement. We'll come count the boxes, no charge."
      : trailers >= 2.5 ? "A whole house of stuff and you're still tapping. Respect. Free look-see, on us."
      : trailers >= 2 ? "Two bedrooms of stuff. Your neighbors are already cheering. We'll swing by and eyeball it for free."
      : 'A whole apartment? Bold. We love it. Jobs this size get a free on-site quote.';

    // Step 2 extras
    EXTRAS.forEach(function (a, i) {
      var n = state.qty[a.id] || 0;
      extraEls[i].qty.textContent = String(n);
      extraEls[i].card.classList.toggle('on', n > 0);
    });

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
    $('est-note').textContent = beyond ? "We've gotta see it to price it. Free on-site estimate, and the snacks are optional (but appreciated)." : 'Final price is confirmed on site before we start.';

    // Military toggle
    $('mil').setAttribute('aria-pressed', state.mil ? 'true' : 'false');
  }

  /* ---------- Send ---------- */
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  var err = $('quote-error');
  var submit = $('quote-submit');

  function fail(msg, focusEl) {
    err.textContent = msg;
    err.hidden = false;
    if (focusEl) focusEl.focus();
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (state.sent) return;
    var c = current;
    var hasExtras = EXTRAS.some(function (a) { return (state.qty[a.id] || 0) > 0; });
    if (!c.big && !c.chosen && !hasExtras) {
      fail('Pick how much you have in Step 1 first.', null);
      $('step1').scrollIntoView({ behavior: 'smooth', block: 'start' });
      setTimeout(function () { loadBtns[0].focus({ preventScroll: true }); }, 500);
      return;
    }

    var who = lead;
    if (!who) {
      var name = fName.value.trim(), email = fEmail.value.trim(), zip = fZip.value.replace(/\D/g, '').slice(0, 5);
      fZip.value = zip;
      fName.setAttribute('aria-invalid', name ? 'false' : 'true');
      fEmail.setAttribute('aria-invalid', EMAIL_RE.test(email) ? 'false' : 'true');
      fZip.setAttribute('aria-invalid', /^\d{5}$/.test(zip) ? 'false' : 'true');
      if (!name) return fail('Please enter your name.', fName);
      if (!EMAIL_RE.test(email)) return fail('Please enter a valid email.', fEmail);
      if (!/^\d{5}$/.test(zip)) return fail('Please enter a 5-digit ZIP code.', fZip);
      who = { name: name, email: email, zip: zip };
      window.KCJH.saveLead(who);
    }
    err.hidden = true;
    submit.disabled = true;

    var addons = {};
    EXTRAS.forEach(function (a) { addons[a.id] = state.qty[a.id] || 0; });

    window.KCJH.send({
      type: 'quote',
      name: who.name,
      email: who.email,
      zip: who.zip,
      load: c.big ? null : state.load,
      bigTier: c.big,
      addons: addons,
      military: state.mil,
      notes: fNotes.value.trim(),
      estimateLines: c.lines,
      total: c.totalText,
      totalAmount: c.beyond ? null : c.total,
      ts: new Date().toISOString()
    }).then(function () {
      state.sent = true;
      var first = window.KCJH.firstName(who.name);
      var msg = $('sent-msg');
      msg.textContent = 'Thanks' + (first ? ', ' + first : '') + "! A link to your quote is on its way to your inbox. Open it to approve, and we'll call to schedule.";
      msg.hidden = false;
      submit.textContent = 'Sent';
      msg.focus();
    });
  });

  render();

  // Warm the cache for the other load photos once the page is idle.
  window.addEventListener('load', function () {
    var small = window.matchMedia('(max-width: 600px)').matches;
    setTimeout(function () {
      ['s', 'q', 'h', 't', 'f', 'big'].forEach(function (k) {
        var im = new Image();
        im.src = 'img/' + IMG[k].name + (small ? '-800' : '') + '.jpg';
      });
    }, 1200);
  });
})();

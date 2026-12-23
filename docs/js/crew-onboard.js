/* KC Junk Haulers crew onboarding v2 (2026-12-19): in the crew page, replaces the open Google Form.
 * The documents come from the backend (crew_onb_docs), so the screen shows the exact text the signed PDF prints.
 * The browser checks every field for fast feedback; the backend checks all of it again and never trusts this page.
 * SSN, EIN and bank numbers live only in memory while the screen is open: never saved on the phone, never logged.
 * API: window.KCJH_ONB.open({ el, api, onDone, onClose }) · KCJH_ONB.validate(mode, docs, f, sig, today) · KCJH_ONB.screens(opts) (mock). */
(function () {
  'use strict';
  /* ===== BEGIN VALIDATOR MIRROR (generated from apps-script/Code.gs ONB_SHARED by tools/sync-onboarding.py; do not edit by hand) ===== */
  var CUR_DOCS = [];
  function onbDocs_() { return CUR_DOCS; }
  const ONB_STATES = 'AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY'.split(' ');
  const ONB_ACCT_TYPES = ['Personal checking', 'Personal savings', 'Business checking', 'Business savings'];
  function onbMode_(v) { return String(v || '').trim().toLowerCase() === 'w2' ? 'w2' : '1099'; }
  function onbDigits_(v) { return String(v == null ? '' : v).replace(/[\s-]/g, ''); }
  function onbNorm_(v) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim().toLowerCase(); }
  function abaOk_(r) { r = String(r || ''); if (!/^\d{9}$/.test(r)) return false; const d = r.split('').map(Number); return (3 * (d[0] + d[3] + d[6]) + 7 * (d[1] + d[4] + d[7]) + (d[2] + d[5] + d[8])) % 10 === 0 && !/^0{9}$/.test(r); }
  function onbYmd_(s) { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || '')); if (!m) return null; const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])); return d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3] ? d : null; }
  function onbMoney_(v) { if (v === '' || v == null) return true; return /^\d{1,6}(\.\d{1,2})?$/.test(String(v).trim()); }
  const ONB_CLS = { individual: 'Individual/sole proprietor', ccorp: 'C corporation', scorp: 'S corporation', partnership: 'Partnership', trust: 'Trust/estate', llc: 'LLC', other: 'Other' };
  function onbClsLabel_(w) { w = w || {}; return (ONB_CLS[w.cls] || '') + (w.cls === 'llc' && w.llc ? ' (' + w.llc + ')' : '') + (w.cls === 'other' && w.other ? ': ' + String(w.other).trim() : ''); }
  /* 12/22 owner ask ("our goal is to ensure our forms are filled accurately"): answers that pass every check but look off.
   * The "Check your info" page shows them in amber with an Edit link. The signer can still submit after checking the box
   * (f.checked); the server refuses a submit with flags and no check. Returns [{ k, m }]; messages never repeat the value. */
  function onbFlags_(mode, f, todayYmd) {
    mode = onbMode_(mode); f = f || {};
    const F = [], flag = function (k, m) { F.push({ k: k, m: m }); };
    const a = f.about || {}, w = f.w9 || {}, d = f.dd || {}, legal = onbNorm_(a.legal), today = onbYmd_(todayYmd), dob = onbYmd_(a.dob);
    if (today && dob) { const age = (today - dob) / (365.2425 * 864e5); if (age < 18 || age > 80) flag('about.dob', 'This date of birth makes you ' + (age < 18 ? 'under 18' : 'over 80') + '. Check the year.'); }
    if (/\bp\s*\.?\s*o\s*\.?\s*box\b|\bpost\s+office\s+box\b|^\s*box\s+\d/i.test(String(a.street || ''))) flag('about.street', 'This looks like a P.O. box. Tax forms need the address where you live.');
    const st = String(a.state || '').toUpperCase();
    if (st && st !== 'KS' && st !== 'MO') flag('about.state', 'Your home state is not Kansas or Missouri. Make sure it\'s where you live now.');
    if (mode === '1099') {
      if (String(w.name || '').trim() && legal && onbNorm_(w.name) !== legal) flag('w9.name', 'W-9 line 1 is different from your legal name. It must be the name on your tax return.');
      if (w.cls === 'individual' && String(w.biz || '').trim()) flag('w9.biz', 'You gave a business name but picked Individual/sole proprietor. Leave it blank unless you use a business name (DBA).');
      if (w.cls === 'individual' && w.tinType === 'ein') flag('w9.tinType', 'You picked EIN as an individual. Most crew give their SSN. Use an EIN only if it\'s your own sole proprietor EIN.');
    }
    if (String(d.holder || '').trim() && legal && onbNorm_(d.holder) !== legal) flag('dd.holder', 'The name on the bank account is different from your legal name. The account should be in your name (or a business you own).');
    return F;
  }
  function onbValidate_(mode, f, sig, todayYmd) {
    mode = onbMode_(mode); f = f || {}; sig = sig || {};
    const E = [], err = function (k, m) { E.push({ k: k, m: m }); };
    const a = f.about || {}, today = onbYmd_(todayYmd);
    const txt = function (k, v, max) { v = String(v == null ? '' : v).trim(); if (!v) err(k, 'Required.'); else if (v.length > (max || 80)) err(k, 'Too long.'); return v; };
    const legal = txt('about.legal', a.legal, 80);
    if (legal && !/^[A-Za-z][A-Za-z .'\-]*\s+[A-Za-z][A-Za-z .'\-]*$/.test(legal)) err('about.legal', 'First and last name, letters only.');
    const dob = onbYmd_(a.dob);
    if (!dob) err('about.dob', 'Enter your date of birth.');
    else if (today) { const age = (today - dob) / (365.2425 * 864e5); if (age < 18) err('about.dob', 'You must be 18 or older.'); else if (age > 100) err('about.dob', 'Check the year.'); }
    txt('about.street', a.street, 120);
    if (a.apt && String(a.apt).length > 30) err('about.apt', 'Too long.');
    txt('about.city', a.city, 60);
    if (ONB_STATES.indexOf(String(a.state || '').toUpperCase()) < 0) err('about.state', 'Pick your state.');
    if (!/^\d{5}$/.test(onbDigits_(a.zip))) err('about.zip', 'ZIP must be 5 digits.');
    if (!/^\d{10}$/.test(onbDigits_(a.phone).replace(/[()+.]/g, '').replace(/^1(?=\d{10}$)/, ''))) err('about.phone', 'Phone must be 10 digits.');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(a.email || '').trim())) err('about.email', 'Enter a valid email.');
    txt('about.ecName', a.ecName, 80); txt('about.ecRel', a.ecRel, 40);
    if (!/^\d{10}$/.test(onbDigits_(a.ecPhone).replace(/[()+.]/g, '').replace(/^1(?=\d{10}$)/, ''))) err('about.ecPhone', 'Phone must be 10 digits.');
    if (!onbYmd_(a.start)) err('about.start', 'Pick a start date.');
    if (f.esign !== true) err('esign', 'Check the box to sign electronically.');
    const ssnOk = function (s) { return /^\d{9}$/.test(s) && !/^(000|666)/.test(s) && s.slice(3, 5) !== '00' && s.slice(5) !== '0000'; };
    if (mode === '1099') {
      const w = f.w9 || {};
      const l1 = txt('w9.name', w.name, 80);
      if (w.biz && String(w.biz).length > 80) err('w9.biz', 'Too long.');
      if (['individual', 'ccorp', 'scorp', 'partnership', 'trust', 'llc', 'other'].indexOf(w.cls) < 0) err('w9.cls', 'Pick one tax classification.');
      if (w.cls === 'llc' && ['C', 'S', 'P'].indexOf(w.llc) < 0) err('w9.llc', 'Pick C, S or P.');
      if (w.cls === 'other' && !String(w.other || '').trim()) err('w9.other', 'Describe the classification.');
      // 12/22 owner ask: anything but Individual/sole proprietor needs a "Yes, I work through a business", then the business name + EIN
      if (w.cls && w.cls !== 'individual' && ONB_CLS[w.cls]) {
        if (w.bizSure !== 'yes') err('w9.bizSure', 'Answer Yes only if you work through a business. Otherwise pick Individual/sole proprietor.');
        else {
          if (!String(w.biz || '').trim()) err('w9.biz', 'Enter the business name.');
          if (w.tinType !== 'ein') err('w9.tinType', 'A business gives its EIN here. Pick EIN.');
        }
      }
      if (w.exPayee && !/^([1-9]|1[0-3])$/.test(String(w.exPayee))) err('w9.exPayee', 'Exempt payee code is 1 to 13, or blank.');
      if (w.fatca && !/^[A-M]$/i.test(String(w.fatca))) err('w9.fatca', 'FATCA code is a letter A to M, or blank.');
      if (['ssn', 'ein'].indexOf(w.tinType) < 0) err('w9.tinType', 'Pick SSN or EIN.');
      const tin = onbDigits_(w.tin);
      if (!/^\d{9}$/.test(tin)) err('w9.tin', (w.tinType === 'ein' ? 'EIN' : 'SSN') + ' must be exactly 9 digits.');
      else if (w.tinType === 'ssn' && !ssnOk(tin)) err('w9.tin', 'That is not a valid SSN. Check the digits.');
      else if (w.tinType === 'ein' && /^(00|07|08|09|17|18|19|28|29|49|69|70|78|79|89|96|97)/.test(tin)) err('w9.tin', 'That is not a valid EIN prefix. Check the digits.');
      if (w.certify !== true) err('w9.certify', 'Check the box to certify.');
      if (l1 && onbNorm_((sig.w9 || {}).name) !== onbNorm_(l1)) err('sig.w9.name', 'Your W-9 signature must match line 1 exactly.');
    } else {
      const w = f.w4 || {};
      if (['s', 'mj', 'hh'].indexOf(w.fs) < 0) err('w4.fs', 'Pick a filing status.');
      const tin = onbDigits_(w.ssn);
      if (!/^\d{9}$/.test(tin)) err('w4.ssn', 'SSN must be exactly 9 digits.');
      else if (!ssnOk(tin)) err('w4.ssn', 'That is not a valid SSN. Check the digits.');
      ['kids', 'deps'].forEach(function (k) { if (w[k] !== '' && w[k] != null && !/^\d{1,2}$/.test(String(w[k]))) err('w4.' + k, 'Whole number.'); });
      ['credits', 'other', 'ded', 'extra'].forEach(function (k) { if (!onbMoney_(w[k])) err('w4.' + k, 'Dollars only, like 250 or 250.00.'); });
      if (w.certify !== true) err('w4.certify', 'Check the box to certify.');
      const s = f.st || {}, hs = String(a.state || '').toUpperCase();
      if (hs === 'KS') {
        if (['s', 'j'].indexOf(s.ks) < 0) err('st.ks', 'Pick Single or Joint.');
        if (s.allow === '' || s.allow == null || !/^\d{1,2}$/.test(String(s.allow))) err('st.allow', 'Enter allowances (0 if unsure).');
        if (!onbMoney_(s.add)) err('st.add', 'Dollars only.');
      } else if (hs === 'MO') {
        if (['s', 'ms', 'mn', 'hh'].indexOf(s.mo) < 0) err('st.mo', 'Pick a filing status.');
        if (!onbMoney_(s.add)) err('st.add', 'Dollars only.');
        if (!onbMoney_(s.reduced)) err('st.reduced', 'Dollars only.');
      }
      if (s.certify !== true) err('st.certify', 'Check the box to certify.');
      const i = f.i9 || {};
      if (['1', '2', '3', '4'].indexOf(String(i.status)) < 0) err('i9.status', 'Pick the box that applies to you.');
      if (String(i.status) === '3' && !/^[A-Z]?\d{7,9}$/i.test(onbDigits_(i.anum))) err('i9.anum', 'USCIS A-Number: 7 to 9 digits.');
      if (String(i.status) === '4') {
        if (i.exp !== 'NA' && !onbYmd_(i.exp)) err('i9.exp', 'Enter the expiration date, or N/A.');
        const has = /^[A-Z]?\d{7,9}$/i.test(onbDigits_(i.anum)) || /^[A-Z0-9]{11}$/i.test(onbDigits_(i.i94)) || (/^[A-Z0-9]{5,20}$/i.test(onbDigits_(i.passport)) && String(i.country || '').trim());
        if (!has) err('i9.anum', 'Give one: A-Number, I-94 number, or foreign passport number and country.');
      }
      if (i.preparer === 'yes' && !String(i.prepName || '').trim()) err('i9.prepName', 'Name the preparer or translator.');
      if (i.certify !== true) err('i9.certify', 'Check the box to attest.');
    }
    const d = f.dd || {};
    txt('dd.bank', d.bank, 60); txt('dd.holder', d.holder, 80);
    if (ONB_ACCT_TYPES.indexOf(d.type) < 0) err('dd.type', 'Pick the account type.');
    const rt = onbDigits_(d.routing), ac = onbDigits_(d.account), ac2 = onbDigits_(d.account2);
    if (!/^\d{9}$/.test(rt)) err('dd.routing', 'Routing number must be 9 digits.');
    else if (!abaOk_(rt)) err('dd.routing', 'That routing number doesn\'t check out. Look at the bottom-left of a check.');
    if (!/^\d{4,17}$/.test(ac)) err('dd.account', 'Account number must be 4 to 17 digits.');
    else if (ac === rt) err('dd.account', 'That is the routing number. Enter the account number.');
    if (ac2 !== ac) err('dd.account2', 'Account numbers don\'t match.');
    if (d.authorize !== true) err('dd.authorize', 'Check the box to authorize deposits.');
    onbDocs_(mode, a.state).forEach(function (doc) {
      const s = sig[doc.id] || {};
      if ((f.agree || {})[doc.id] !== true) err('agree.' + doc.id, 'Check the box to show you read it.');
      if (!String(s.name || '').trim()) err('sig.' + doc.id + '.name', 'Type your full name to sign.');
      else if (doc.id !== 'w9' && legal && onbNorm_(s.name) !== onbNorm_(legal)) err('sig.' + doc.id + '.name', 'Type your full legal name exactly as above.');
      const sd = onbYmd_(s.date);
      if (!sd) err('sig.' + doc.id + '.date', 'Date required.');
      else if (today && Math.abs(sd - today) > 864e5) err('sig.' + doc.id + '.date', 'Use today\'s date.');
    });
    if ((f.lic || {}).nameOk !== true) err('lic.nameOk', 'Check that the name on your license matches your legal name.'); // 12/22 owner: license photo, legal name must match
    if (f.regOk !== true) err('regOk', 'Check the box to go on.'); // 12/22 owner: registry check notice (ONB_REG)
    if (onbFlags_(mode, f, todayYmd).length && f.checked !== true) err('checked', 'Look over the items in amber, then check the box.'); // 12/22 Check your info
    return E;
  }
  /* ===== END VALIDATOR MIRROR ===== */

  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var SENSITIVE = ['w9.tin', 'w4.ssn', 'dd.routing', 'dd.account', 'dd.account2', 'i9.anum', 'i9.i94', 'i9.passport'];
  var GROUP = { w9: 'w9.', w4: 'w4.', state: 'st.', i9: 'i9.', dd: 'dd.' };
  var STATES = ['AL', 'AK', 'AZ', 'AR', 'CA', 'CO', 'CT', 'DE', 'DC', 'FL', 'GA', 'HI', 'ID', 'IL', 'IN', 'IA', 'KS', 'KY', 'LA', 'ME', 'MD', 'MA', 'MI', 'MN', 'MS', 'MO', 'MT', 'NE', 'NV', 'NH', 'NJ', 'NM', 'NY', 'NC', 'ND', 'OH', 'OK', 'OR', 'PA', 'RI', 'SC', 'SD', 'TN', 'TX', 'UT', 'VT', 'VA', 'WA', 'WV', 'WI', 'WY'];

  function validate(mode, docs, f, sig, today) { CUR_DOCS = docs || []; return onbValidate_(mode, f, sig, today); }
  function get(o, k) { return k.split('.').reduce(function (x, p) { return x == null ? undefined : x[p]; }, o); }
  function put(o, k, v) { var ps = k.split('.'), last = ps.pop(); ps.forEach(function (p) { o = o[p] = o[p] || {}; }); o[last] = v; }

  /* ---------- field builders (number keypads on phones for every digit field) ---------- */
  function ek(k) { return String(k).replace(/^f\./, ''); } // form keys are f.dd.routing; the validator reports dd.routing
  function E(k) { return '<p class="err onb-e" data-e="' + esc(ek(k)) + '" role="alert" hidden></p>'; }
  function inp(S, k, label, o) {
    o = o || {}; var v = get(S, k); if (v == null && o.def) put(S, k, o.def); v = v == null ? (o.def || '') : v; // shown default = stored value
    var num = o.num ? ' inputmode="numeric" pattern="[0-9]*"' : '', sens = SENSITIVE.indexOf(ek(k)) >= 0;
    return '<label class="fld">' + label + (o.hint ? ' <small class="sub" style="font-weight:400;margin:0">' + o.hint + '</small>' : '') +
      '<span class="onb-in"><input data-k="' + esc(k) + '" type="' + (o.type || (o.tel ? 'tel' : 'text')) + '"' + num + (sens ? ' class="onb-mask" autocomplete="off" autocorrect="off" spellcheck="false"' : (o.ac ? ' autocomplete="' + o.ac + '"' : '')) +
      (o.max ? ' maxlength="' + o.max + '"' : '') + (o.ro ? ' readonly' : '') + ' value="' + esc(v) + '">' + (sens ? '<button type="button" class="lnk onb-show" data-show="' + esc(k) + '">Show</button>' : '') + '</span></label>' + E(k);
  }
  function tick(S, k, label) { return '<label class="tick"><input type="checkbox" data-k="' + esc(k) + '"' + (get(S, k) === true ? ' checked' : '') + '><span>' + label + '</span></label>' + E(k); }
  function radios(S, k, label, opts) {
    var v = get(S, k); return '<fieldset class="onb-rad"><legend class="fld">' + label + '</legend>' + opts.map(function (o) {
      return '<label class="tick"><input type="radio" name="' + esc(k) + '" data-k="' + esc(k) + '" value="' + esc(o[0]) + '"' + (String(v) === String(o[0]) ? ' checked' : '') + '><span>' + o[1] + '</span></label>'; }).join('') + '</fieldset>' + E(k);
  }
  function sel(S, k, label, opts) {
    var v = get(S, k) || ''; return '<label class="fld">' + label + '<select data-k="' + esc(k) + '"><option value="">Choose</option>' +
      opts.map(function (o) { return '<option' + (o === v ? ' selected' : '') + '>' + esc(o) + '</option>'; }).join('') + '</select></label>' + E(k);
  }
  function docText(d) {
    return '<div class="card onb-doc" tabindex="0" aria-label="' + esc(d.title) + '"><div class="lbl">' + esc(d.label) + '</div>' +
      d.sections.map(function (s) { return '<h3>' + esc(s[0]) + '</h3>' + s[1].map(function (p) { return '<p>' + esc(p) + '</p>'; }).join(''); }).join('') + '</div>';
  }

  /* ---------- the steps ---------- */
  function stepsOf(D) { return ['about'].concat(D.docs.map(function (d) { return d.id; }), ['id', 'review']); }
  /* ---------- 12/22 owner: face photo + driver's license before Submit (server checks both). The face photo is taken live with
   * the camera and saved right away (crew_photo). The license comes from the camera OR the photo library (HEIC is fine), is shrunk
   * here to a JPEG under LIC_MAX, kept only in memory and sent with Submit; the server puts it only in the LOCKED folder. ---------- */
  var LIC_MAX = 380000, LIC_EDGES = [1600, 1280, 1024, 800], LIC_MIN_EDGE = 600, FILE_MAX = 40 * 1024 * 1024;
  function shrink(file) {
    return new Promise(function (ok, no) {
      // 12/22 R4-7: JPEG, PNG or HEIC/HEIF only (an SVG can taint the canvas and leave the page stuck on "Getting your photo ready")
      if (!file || !(/^image\/(jpeg|jpg|png|heic|heif)$/i.test(file.type || '') || (!file.type && /\.(jpe?g|png|hei[cf])$/i.test(file.name || '')))) return no('type');
      if (file.size > FILE_MAX) return no('big');
      var rd = new FileReader();
      rd.onerror = function () { no('read'); };
      rd.onload = function () {
        var im = new Image();
        im.onerror = function () { no('read'); };
        im.onload = function () { try {
          var w = im.naturalWidth, h = im.naturalHeight; if (!w || !h) return no('read');
          if (Math.max(w, h) < LIC_MIN_EDGE) return no('small');
          for (var e = 0; e < LIC_EDGES.length; e++) {
            var s = Math.min(1, LIC_EDGES[e] / Math.max(w, h)), c = document.createElement('canvas'); c.width = Math.round(w * s); c.height = Math.round(h * s);
            if (Math.max(c.width, c.height) < LIC_MIN_EDGE) break;
            var x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height); // the browser turns it upright (EXIF)
            for (var q = 0.85; q >= 0.5; q -= 0.1) { var out = c.toDataURL('image/jpeg', q); if (/^data:image\/jpeg;base64,/.test(out) && out.length <= LIC_MAX) return ok(out); }
          }
          no('big');
        } catch (er) { no('read'); } };
        im.src = rd.result;
      };
      rd.readAsDataURL(file);
    });
  }
  function shrinkMsg(e) { return e === 'type' ? 'Use a regular photo (JPEG, PNG or HEIC). Take one with the camera if you\'re not sure.' : e === 'small' ? 'That photo is too small to read. Take a closer, sharper photo of the front.' : e === 'big' ? 'That photo is too big. Take a new one with the camera.' : 'Couldn\'t read that photo. Take a new one with the camera.'; }
  function idStep(D, S, lic) {
    var legal = get(S, 'f.about.legal') || '';
    return '<h1>Your photo and license</h1><p class="sub">Crews go inside customers\' homes, so we need to know who is coming.</p>' +
      '<div class="card"><div class="lbl">1. Face photo</div>' + (D.photo ? '<p>Added. You can retake it.</p>' : '<p class="sub">Taken live with your camera. Face the camera in good light, no hat or sunglasses.</p>') +
      '<button type="button" class="cta2 wide" data-onb="cam" data-cambtn>' + (D.photo ? 'Retake Photo' : 'Take Photo') + '</button>' +
      '<div data-cam hidden><video class="phprev" playsinline muted aria-label="Camera preview"></video><button type="button" class="cta wide" data-onb="snap">Snap</button></div>' +
      '<div data-prev hidden><img class="phprev" alt="Your new face photo"><button type="button" class="cta wide" data-onb="phsave">Use This Photo</button><button type="button" class="cta2 wide" data-onb="cam">Try Again</button></div>' +
      '<p class="sub" data-phmsg role="status" aria-live="polite"></p>' + E('photo') + '</div>' +
      '<div class="card"><div class="lbl">2. Driver\'s license (front)</div><p class="sub">Take a photo of the front, or pick one from your photos. Lay it flat in good light so your name is easy to read. It goes only into your private, locked file, never a spreadsheet or email.</p>' +
      (lic ? '<img class="licprev" src="' + esc(lic) + '" alt="Your driver\'s license photo">' : D.license ? '<p>On file. Add a new one only if your license changed.</p>' : '') +
      '<label class="cta2 wide onb-file">' + (lic || D.license ? 'Use a Different Photo' : 'Add License Photo') + '<input type="file" accept="image/*" data-lic></label>' +
      '<p class="sub" data-licmsg role="status" aria-live="polite"></p>' + E('lic.img') +
      tick(S, 'f.lic.nameOk', 'The name on my license matches my legal name' + (legal ? ': ' + esc(legal) : '') + '.') + '</div>';
  }
  function aboutStep(D, S) {
    return '<h1>About you</h1><p class="sub">This goes on every document you sign. Use your full legal name, as on your ID and tax forms.</p><div class="card">' +
      inp(S, 'f.about.legal', 'Full legal name', { ac: 'name', max: 80 }) + inp(S, 'f.about.dob', 'Date of birth', { type: 'date' }) +
      inp(S, 'f.about.street', 'Home street address', { ac: 'address-line1', max: 120 }) + inp(S, 'f.about.apt', 'Apt or unit (optional)', { ac: 'address-line2', max: 30 }) +
      inp(S, 'f.about.city', 'City', { ac: 'address-level2', max: 60 }) + sel(S, 'f.about.state', 'State', STATES) +
      inp(S, 'f.about.zip', 'ZIP', { num: true, max: 5, ac: 'postal-code' }) + inp(S, 'f.about.phone', 'Mobile phone', { tel: true, ac: 'tel', max: 14 }) +
      inp(S, 'f.about.email', 'Personal email', { type: 'email', ac: 'email', max: 120 }) + inp(S, 'f.about.start', 'Start date', { type: 'date' }) + '</div>' +
      '<div class="card"><div class="lbl">Emergency contact</div>' + inp(S, 'f.about.ecName', 'Name', { max: 80 }) + inp(S, 'f.about.ecRel', 'Relationship', { max: 40 }) + inp(S, 'f.about.ecPhone', 'Phone', { tel: true, max: 14 }) + '</div>' +
      '<div class="card"><p>' + esc(D.esign) + '</p>' + tick(S, 'f.esign', 'I agree to sign electronically.') + '</div>';
  }
  function fieldsFor(id, D, S) {
    var st = String(get(S, 'f.about.state') || '').toUpperCase();
    if (id === 'w9') {
      var c = get(S, 'f.w9.cls'), biz = !!c && c !== 'individual', sure = biz && get(S, 'f.w9.bizSure') === 'yes';
      return '<div class="card"><div class="lbl">Fill in your W-9</div>' + inp(S, 'f.w9.name', '1. Name (as on your tax return)', { max: 80, def: get(S, 'f.about.legal') }) +
        inp(S, 'f.w9.biz', sure ? '2. Business name (required for a business)' : '2. Business name, if different (optional)', { max: 80 }) +
        radios(S, 'f.w9.cls', '3a. Federal tax classification', [['individual', 'Individual/sole proprietor'], ['ccorp', 'C corporation'], ['scorp', 'S corporation'], ['partnership', 'Partnership'], ['trust', 'Trust/estate'], ['llc', 'LLC'], ['other', 'Other']]) +
        // 12/22 owner ask: anything but Individual is confirmed first; Yes = business name + EIN required (server checks the same)
        (biz ? '<div class="note wn">' + radios(S, 'f.w9.bizSure', 'Most crew pick Individual/sole proprietor. Are you sure you work through a business?', [['yes', 'Yes, I work through a business (it has its own EIN)'], ['no', 'No, switch me to Individual/sole proprietor']]) + '</div>' : '') +
        (c === 'llc' ? sel(S, 'f.w9.llc', 'LLC tax classification (C, S or P)', ['C', 'S', 'P']) : '') + (c === 'other' ? inp(S, 'f.w9.other', 'Other: describe', { max: 60 }) : '') +
        (/partnership|trust|llc/.test(c || '') ? tick(S, 'f.w9.foreign', '3b. I have foreign partners, owners or beneficiaries.') : '') +
        inp(S, 'f.w9.exPayee', '4. Exempt payee code (most people leave blank)', { num: true, max: 2 }) + inp(S, 'f.w9.fatca', '4. FATCA exemption code (most people leave blank)', { max: 1 }) +
        radios(S, 'f.w9.tinType', 'Taxpayer ID number', [['ssn', 'Social security number'], ['ein', 'Employer identification number (EIN)']]) +
        inp(S, 'f.w9.tin', (get(S, 'f.w9.tinType') === 'ein' ? 'EIN' : 'SSN') + ' (9 digits)', { num: true, max: 11 }) +
        tick(S, 'f.w9.backup', 'The IRS told me I am subject to backup withholding (crosses out item 2).') + '<div class="note wn"><strong>' + tick(S, 'f.w9.certify', 'I certify the statements above under penalties of perjury.') + '</strong></div></div>';
    }
    if (id === 'w4') return '<div class="card"><div class="lbl">Fill in your W-4</div>' + inp(S, 'f.w4.ssn', 'Social security number (9 digits)', { num: true, max: 11 }) +
      radios(S, 'f.w4.fs', '1(c) Filing status', [['s', 'Single or Married filing separately'], ['mj', 'Married filing jointly or Qualifying surviving spouse'], ['hh', 'Head of household']]) +
      tick(S, 'f.w4.two', '2(c) There are only two jobs total (you and/or your spouse).') +
      inp(S, 'f.w4.kids', '3. Qualifying children under 17 (number)', { num: true, max: 2 }) + inp(S, 'f.w4.deps', '3. Other dependents (number)', { num: true, max: 2 }) + inp(S, 'f.w4.credits', '3. Other credits ($)', { num: true, max: 9 }) +
      inp(S, 'f.w4.other', '4(a) Other income, not from jobs ($/yr, optional)', { num: true, max: 9 }) + inp(S, 'f.w4.ded', '4(b) Deductions ($, optional)', { num: true, max: 9 }) + inp(S, 'f.w4.extra', '4(c) Extra withholding per pay period ($, optional)', { num: true, max: 9 }) +
      tick(S, 'f.w4.exempt', 'Exempt from withholding for 2026 (I meet both conditions on the IRS W-4).') + '<div class="note wn"><strong>' + tick(S, 'f.w4.certify', 'I certify this is true, correct and complete under penalties of perjury.') + '</strong></div></div>';
    if (id === 'state') {
      if (st === 'KS') return '<div class="card"><div class="lbl">Kansas K-4</div>' + radios(S, 'f.st.ks', '3. Allowance rate', [['s', 'Single'], ['j', 'Joint']]) + inp(S, 'f.st.allow', '4. Total allowances (0 if unsure)', { num: true, max: 2 }) +
        inp(S, 'f.st.add', '5. Additional amount per paycheck ($, optional)', { num: true, max: 9 }) + tick(S, 'f.st.exempt', '6. Exempt (only if I meet the K-4 conditions)') + '<div class="note wn"><strong>' + tick(S, 'f.st.certify', 'I certify this is true, correct and complete under penalties of perjury.') + '</strong></div></div>';
      if (st === 'MO') return '<div class="card"><div class="lbl">Missouri MO W-4</div>' + radios(S, 'f.st.mo', '1. Filing status', [['s', 'Single or Married spouse works or Married filing separate'], ['ms', 'Married (spouse works)'], ['mn', 'Married (spouse does not work)'], ['hh', 'Head of household']]) +
        inp(S, 'f.st.add', '2. Additional withholding per pay period ($, optional)', { num: true, max: 9 }) + inp(S, 'f.st.reduced', '3. Reduced withholding ($, optional)', { num: true, max: 9 }) +
        tick(S, 'f.st.exempt', '4. Exempt (only for a reason listed on the MO W-4)') + '<div class="note wn"><strong>' + tick(S, 'f.st.certify', 'I certify this is true, correct and complete under penalties of perjury.') + '</strong></div></div>';
      return '<div class="card">' + tick(S, 'f.st.certify', 'I understand KCJH will send me my state\'s form.') + '</div>';
    }
    if (id === 'i9') {
      var s9 = String(get(S, 'f.i9.status') || '');
      return '<div class="card"><div class="lbl">Fill in I-9 Section 1</div><p class="sub">Name, address, date of birth, email and phone come from the About you step.</p>' +
        inp(S, 'f.i9.otherNames', 'Other last names used (if any)', { max: 60 }) +
        radios(S, 'f.i9.status', 'I attest, under penalty of perjury, that I am (check one)', [['1', '1. A citizen of the United States'], ['2', '2. A noncitizen national of the United States'], ['3', '3. A lawful permanent resident'], ['4', '4. A noncitizen (other than 2 and 3) authorized to work']]) +
        (s9 === '3' || s9 === '4' ? inp(S, 'f.i9.anum', 'USCIS A-Number', { max: 12 }) : '') +
        (s9 === '4' ? inp(S, 'f.i9.exp', 'Work authorization expires (YYYY-MM-DD, or NA)', { max: 10 }) + inp(S, 'f.i9.i94', 'Or: Form I-94 admission number', { max: 11 }) + inp(S, 'f.i9.passport', 'Or: foreign passport number', { max: 20 }) + inp(S, 'f.i9.country', 'Country of issuance', { max: 40 }) : '') +
        radios(S, 'f.i9.preparer', 'Did someone help you fill this out (preparer or translator)?', [['no', 'No'], ['yes', 'Yes']]) + (get(S, 'f.i9.preparer') === 'yes' ? inp(S, 'f.i9.prepName', 'Preparer or translator name', { max: 80 }) : '') +
        '<div class="note wn"><strong>' + tick(S, 'f.i9.certify', 'I attest under penalty of perjury that this is true and correct.') + '</strong></div>' +
        '<div class="note"><strong>Bring your ID in person.</strong> Within 3 business days of your first day, show Matthew your ORIGINAL documents: one from List A, or one from List B plus one from List C (the lists are above). No photocopies.</div></div>';
    }
    if (id === 'dd') return '<div class="card"><div class="lbl">Your bank account</div>' + inp(S, 'f.dd.bank', 'Bank name', { max: 60 }) + inp(S, 'f.dd.holder', 'Name on the account', { max: 80, def: get(S, 'f.about.legal') }) +
      sel(S, 'f.dd.type', 'Account type', ['Personal checking', 'Personal savings', 'Business checking', 'Business savings']) +
      inp(S, 'f.dd.routing', 'ROUTING number (9 digits, bottom-left of a check)', { num: true, max: 9 }) + inp(S, 'f.dd.account', 'ACCOUNT number (4 to 17 digits)', { num: true, max: 17 }) +
      inp(S, 'f.dd.account2', 'Type the ACCOUNT number again', { num: true, max: 17 }) + tick(S, 'f.dd.authorize', 'I authorize these deposits.') + '</div>';
    return '';
  }
  function signBlock(D, S, d) {
    return '<div class="card"><div class="lbl">Sign: ' + esc(d.title) + '</div>' + tick(S, 'f.agree.' + d.id, d.tax ? 'I have read this form and the information I gave is true.' : 'I have read this whole document and agree to it.') +
      inp(S, 'sig.' + d.id + '.name', d.id === 'w9' ? 'Signature: type your name exactly as on W-9 line 1' : 'Signature: type your full legal name', { max: 80, ac: 'off' }) +
      inp(S, 'sig.' + d.id + '.date', 'Date', { type: 'date', ro: true, def: D.today }) + '</div>';
  }
  function docStep(D, S, d) { return '<h1>' + esc(d.title) + '</h1><p class="sub">Read it all, fill in anything it asks, then sign. Each document gets its own signature.</p>' + docText(d) + fieldsFor(d.id, D, S) + signBlock(D, S, d); }
  /* ---------- "Check your info" (12/22 owner ask): every answer before Submit. Anything that passes the checks but looks off
   * (onbFlags_, same list the server uses) is amber with an Edit link; with any amber item they tick "I checked" to submit. ---------- */
  var STEP_OF = { about: 'about', w9: 'w9', w4: 'w4', st: 'state', i9: 'i9', dd: 'dd', lic: 'id', photo: 'id' };
  function last4(v, what) { var x = onbDigits_(v); return x ? what + ' ending ' + x.slice(-4) : ''; }
  function yesNo(v) { return v === true ? 'Yes' : 'No'; }
  function summary(D, S) {
    var f = S.f || {}, a = f.about || {}, w = f.w9 || {}, w4 = f.w4 || {}, st = f.st || {}, i9 = f.i9 || {}, dd = f.dd || {}, R = [];
    var row = function (k, label, v) { R.push({ k: k, label: label, v: v == null || v === '' ? '-' : String(v) }); };
    row('about.legal', 'Legal name', a.legal); row('about.dob', 'Date of birth', a.dob);
    row('about.street', 'Home address', [a.street, a.apt].filter(Boolean).join(', ')); row('about.city', 'City', a.city); row('about.state', 'State', a.state); row('about.zip', 'ZIP', a.zip);
    row('about.phone', 'Mobile phone', a.phone); row('about.email', 'Personal email', a.email); row('about.start', 'Start date', a.start);
    row('about.ecName', 'Emergency contact', [a.ecName, a.ecRel ? '(' + a.ecRel + ')' : '', a.ecPhone].filter(Boolean).join(' '));
    if (D.mode !== 'w2') {
      row('w9.name', 'W-9 line 1 name', w.name); row('w9.biz', 'W-9 business name', w.biz);
      row('w9.cls', 'W-9 tax classification', onbClsLabel_(w)); if (w.cls && w.cls !== 'individual') row('w9.bizSure', 'Works through a business', w.bizSure === 'yes' ? 'Yes' : 'No');
      row('w9.tinType', 'Taxpayer ID', last4(w.tin, w.tinType === 'ein' ? 'EIN' : 'SSN'));
      if (w.exPayee) row('w9.exPayee', 'Exempt payee code', w.exPayee); if (w.fatca) row('w9.fatca', 'FATCA code', w.fatca);
      row('w9.backup', 'Subject to backup withholding', yesNo(w.backup));
    } else {
      row('w4.ssn', 'W-4 SSN', last4(w4.ssn, 'SSN')); row('w4.fs', 'W-4 filing status', { s: 'Single or Married filing separately', mj: 'Married filing jointly', hh: 'Head of household' }[w4.fs]);
      row('w4.two', 'Only two jobs', yesNo(w4.two)); row('w4.kids', 'Children under 17', w4.kids); row('w4.deps', 'Other dependents', w4.deps); row('w4.credits', 'Other credits ($)', w4.credits);
      row('w4.other', 'Other income ($)', w4.other); row('w4.ded', 'Deductions ($)', w4.ded); row('w4.extra', 'Extra withholding ($)', w4.extra); row('w4.exempt', 'Exempt from withholding', yesNo(w4.exempt));
      if (st.ks) { row('st.ks', 'K-4 rate', st.ks === 'j' ? 'Joint' : 'Single'); row('st.allow', 'K-4 allowances', st.allow); }
      if (st.mo) row('st.mo', 'MO W-4 filing status', st.mo);
      if (st.add) row('st.add', 'State extra withholding ($)', st.add);
      row('i9.status', 'I-9 status', { 1: 'U.S. citizen', 2: 'Noncitizen national', 3: 'Lawful permanent resident', 4: 'Noncitizen authorized to work' }[i9.status]);
    }
    row('dd.bank', 'Bank', dd.bank); row('dd.holder', 'Name on the account', dd.holder); row('dd.type', 'Account type', dd.type);
    row('dd.routing', 'Routing number', dd.routing); row('dd.account', 'Account', last4(dd.account, 'Account'));
    row('photo', 'Face photo', D.photo ? 'Added' : 'Not yet'); row('lic.img', 'Driver\'s license', S.lic ? 'Photo ready' : D.license ? 'On file' : 'Not yet');
    return R;
  }
  function flagsOf(D, S) { return onbFlags_(D.mode, S.f, D.today); }
  function reviewStep(D, S) {
    var fl = flagsOf(D, S), fk = {}; fl.forEach(function (x) { fk[x.k] = x.m; });
    var rows = summary(D, S).map(function (r) {
      var m = fk[r.k], g = r.k.split('.')[0];
      return '<li class="onb-row' + (m ? ' amber' : '') + '"><span><span class="onb-lab">' + esc(r.label) + '</span><b>' + esc(r.v) + '</b>' + (m ? '<span class="onb-flag">' + esc(m) + '</span>' : '') + '</span>' +
        (STEP_OF[g] ? '<button type="button" class="lnk onb-edit" data-edit="' + esc(r.k) + '" aria-label="Edit ' + esc(r.label) + '">Edit</button>' : '') + '</li>';
    }).join('');
    return '<h1>Check your info</h1><p class="sub">Look over every answer before you sign. Tap Edit to fix anything.' + (fl.length ? ' Items in amber look off. They may be fine, so check them.' : '') + '</p>' +
      (fl.length ? '<div class="note wn" role="status"><strong>' + fl.length + (fl.length === 1 ? ' item looks' : ' items look') + ' off.</strong> Fix it with Edit, or confirm it\'s right below.</div>' : '') +
      '<div class="card"><ul class="lines onb-sum">' + rows + '</ul></div>' +
      (fl.length ? '<div class="card">' + tick(S, 'f.checked', 'I checked the items in amber and they are right.') + '</div>' : '') +
      '<div class="card"><div class="lbl">Registry check</div><p>' + esc(D.regInfo || '') + '</p>' + tick(S, 'f.regOk', esc(D.reg || '')) + '</div>' + // 12/22 owner: one required box
      '<div class="card"><div class="lbl">You are signing</div><ul class="lines">' + D.docs.map(function (d) { return '<li><span>' + esc(d.label) + '</span><b>' + esc(get(S, 'sig.' + d.id + '.name') || '-') + '</b></li>'; }).join('') + '</ul></div>' +
      (D.proof === 'key' ? '<div class="note wn">You already have paperwork on file, and this can change your bank or tax info. When you tap Submit, confirm it\'s you with ' + esc(D.face || 'Face ID') + '.</div>' : '') + // 12/22 no passwords (N1)
      '<div class="note">Tap Submit and we build one signed PDF and save it in a locked, private folder only the owner can open. Your SSN and bank numbers are not saved on this phone or in any spreadsheet.</div><p class="sub">' + esc(D.payLine) + '</p>';
  }
  function stepHtml(D, S, id) { return id === 'about' ? aboutStep(D, S) : id === 'review' ? reviewStep(D, S) : id === 'id' ? idStep(D, S, S.lic) : docStep(D, S, D.docs.filter(function (d) { return d.id === id; })[0]); }
  function errsFor(id, list) { return list.filter(function (e) { return id === 'about' ? /^about\.|^esign$/.test(e.k) : id === 'review' ? true : id === 'id' ? /^lic\.|^photo$/.test(e.k) : (GROUP[id] && e.k.indexOf(GROUP[id]) === 0) || e.k === 'agree.' + id || e.k.indexOf('sig.' + id + '.') === 0; }); }

  /* ---------- the live flow ---------- */
  function open(o) {
    var el = o.el, D = null, S = { f: { about: {}, agree: {} }, sig: {} }, i = 0, busy = false, rev = false; // rev: came here from Edit on Check your info
    var CAM = null, SNAP = '';
    function stopCam() { if (CAM) { CAM.getTracks().forEach(function (t) { t.stop(); }); CAM = null; } }
    function wipe() { stopCam(); SNAP = ''; S = { f: { about: {}, agree: {} }, sig: {} }; rev = false; } // S.lic (license photo) goes with it
    function q(sel) { return el.querySelector(sel); }
    function idMsg(sel, t) { var m = q(sel); if (m) m.textContent = t; }
    function startCam() {
      SNAP = ''; q('[data-prev]').hidden = true;
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return idMsg('[data-phmsg]', 'This browser can\'t open the camera. Open the crew page on your phone in Safari or Chrome.');
      idMsg('[data-phmsg]', 'Opening your camera...');
      navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 720 }, height: { ideal: 720 } }, audio: false }).then(function (st) {
        stopCam(); CAM = st; var v = q('[data-cam] video'); if (!v) return stopCam(); v.srcObject = st; v.play(); q('[data-cam]').hidden = false; q('[data-cambtn]').hidden = true; idMsg('[data-phmsg]', 'Center your face, then tap Snap.');
      }).catch(function () { idMsg('[data-phmsg]', 'Camera blocked. Allow camera access for kcjunkhaulers.com in your browser settings, then tap Take Photo again.'); });
    }
    function snap() {
      var v = q('[data-cam] video'), w = v && v.videoWidth, h = v && v.videoHeight; if (!w) return;
      var sz = 256, c = document.createElement('canvas'), m = Math.min(w, h); c.width = c.height = sz;
      var x = c.getContext('2d'); x.translate(sz, 0); x.scale(-1, 1); x.drawImage(v, (w - m) / 2, (h - m) / 2, m, m, 0, 0, sz, sz); // mirror, like a selfie
      var qq = 0.85, out = c.toDataURL('image/jpeg', qq); while (out.length > 44000 && qq > 0.4) { qq -= 0.1; out = c.toDataURL('image/jpeg', qq); }
      stopCam(); q('[data-cam]').hidden = true; SNAP = out; q('[data-prev] img').src = out; q('[data-prev]').hidden = false; idMsg('[data-phmsg]', 'Look good? Tap Use This Photo.');
    }
    function savePhoto(b) {
      if (!SNAP) return; b.disabled = true; idMsg('[data-phmsg]', 'Saving...');
      o.api({ type: 'crew_photo', img: SNAP, live: true }).then(function (r) {
        b.disabled = false;
        if (r && r.auth === false) { wipe(); return o.onClose && o.onClose(true); }
        if (!(r && r.ok)) return idMsg('[data-phmsg]', 'Not saved. Check your signal and try again.');
        SNAP = ''; D.photo = true; if (o.onPhotoSaved) o.onPhotoSaved(r.photo); draw(); idMsg('[data-phmsg]', 'Saved. Thanks!');
      });
    }
    function localErrs() { // the photo + license are not form fields; the server checks them again (error photo / lic)
      var L = []; if (!D || !D.needId) return L;
      if (!D.photo) L.push({ k: 'photo', m: 'Take your face photo.' });
      if (!S.lic && !D.license) L.push({ k: 'lic.img', m: 'Add a photo of the front of your driver\'s license.' });
      return L;
    }
    function load(state) {
      el.innerHTML = '<p class="sub" role="status">Loading your paperwork…</p>';
      return o.api({ type: 'crew_onb_docs', state: state || '' }).then(function (r) {
        if (!r || !r.ok) { el.innerHTML = '<div class="card"><p>' + (r && r.auth === false ? 'Please sign in again.' : 'Couldn\'t load your paperwork. Check your signal and try again.') + '</p><button type="button" class="cta2 wide" data-onb="close">Back</button></div>'; return false; }
        var keepSig = D && D.mode === r.mode; D = r; D.face = o.face || 'Face ID'; if (!keepSig) S.sig = {};
        D.docs.forEach(function (d) { put(S, 'sig.' + d.id + '.date', D.today); });
        if (!get(S, 'f.about.legal') && r.prefill) { put(S, 'f.about.legal', r.prefill.legal || ''); put(S, 'f.about.phone', r.prefill.phone || ''); put(S, 'f.about.email', r.prefill.email || ''); }
        if (!get(S, 'f.about.start')) put(S, 'f.about.start', D.today);
        return true;
      });
    }
    function draw(focusTop) {
      var ids = stepsOf(D), id = ids[i];
      el.innerHTML = '<p class="lbl" tabindex="-1">' + (D.mode === 'w2' ? 'Employee (W-2) paperwork' : 'Contractor (1099) paperwork') + ' · step ' + (i + 1) + ' of ' + ids.length + '</p><div class="onb-bar"><i style="width:' + Math.round((i + 1) / ids.length * 100) + '%"></i></div>' +
        stepHtml(D, S, id) + '<p class="err" id="onbErr" role="alert" hidden></p><div class="onb-nav"><button type="button" class="cta2" data-onb="' + (i ? 'back' : 'close') + '">' + (i ? 'Back' : 'Later') + '</button>' +
        '<button type="button" class="cta" data-onb="' + (id === 'review' ? 'submit' : 'next') + '">' + (id === 'review' ? 'Submit and Sign' : 'Next') + '</button></div>' +
        (rev && id !== 'review' ? '<button type="button" class="cta2 wide" data-onb="toreview">Back to Check your info</button>' : '');
      window.scrollTo(0, 0);
      if (focusTop) { var top = el.querySelector('p.lbl'); if (top) top.focus({ preventScroll: true }); } // a11y 12/19: keyboard/screen reader users land on the new step
    }
    function show(list) {
      [].forEach.call(el.querySelectorAll('.onb-e'), function (p) { p.hidden = true; p.textContent = ''; });
      [].forEach.call(el.querySelectorAll('[aria-invalid]'), function (x) { x.removeAttribute('aria-invalid'); x.removeAttribute('aria-describedby'); });
      var first = null, firstIn = null;
      list.forEach(function (e, n) { var p = el.querySelector('[data-e="' + e.k + '"]'); if (p) { p.textContent = e.m; p.hidden = false; first = first || p; p.id = 'onbe-' + n;
        [].forEach.call(el.querySelectorAll('[data-k]'), function (x) { var xk = x.getAttribute('data-k'); if (xk === e.k || xk === 'f.' + e.k) { x.setAttribute('aria-invalid', 'true'); x.setAttribute('aria-describedby', p.id); firstIn = firstIn || x; } }); } });
      var g = el.querySelector('#onbErr'); if (g) { g.hidden = !list.length; g.textContent = list.length ? 'Fix the ' + (list.length === 1 ? 'item' : list.length + ' items') + ' marked in red.' : ''; }
      if (first) first.scrollIntoView({ block: 'center' });
      if (firstIn) firstIn.focus({ preventScroll: true });
    }
    function check(id) { return errsFor(id, validate(D.mode, D.docs, S.f, S.sig, D.today).concat(localErrs())); }
    function firstBad(list) { var ids = stepsOf(D); for (var n = 0; n < ids.length; n++) if (ids[n] !== 'review' && errsFor(ids[n], list).length) return n; return -1; }
    function focusKey(k) { var x = [].filter.call(el.querySelectorAll('[data-k]'), function (y) { return y.getAttribute('data-k') === 'f.' + k; })[0]; if (x) { x.scrollIntoView({ block: 'center' }); x.focus({ preventScroll: true }); } }
    function clearFixed() { // 12/22: hide a red message the moment its field is fixed (new errors still wait for Next)
      var shown = [].filter.call(el.querySelectorAll('.onb-e'), function (p) { return !p.hidden; }); if (!shown.length) return;
      var left = check(stepsOf(D)[i]).map(function (e) { return e.k; });
      shown.forEach(function (p) { var k = p.getAttribute('data-e'); if (left.indexOf(k) >= 0) return; p.hidden = true; p.textContent = '';
        [].forEach.call(el.querySelectorAll('[aria-describedby="' + p.id + '"]'), function (x) { x.removeAttribute('aria-invalid'); x.removeAttribute('aria-describedby'); }); });
      var still = [].filter.call(el.querySelectorAll('.onb-e'), function (p) { return !p.hidden; }).length, g = el.querySelector('#onbErr');
      if (g && !g.hidden) { g.hidden = !still; g.textContent = still ? 'Fix the ' + (still === 1 ? 'item' : still + ' items') + ' marked in red.' : ''; }
    }
    el.oninput = el.onchange = function (e) {
      var t = e.target, k = t.getAttribute && t.getAttribute('data-k');
      if (t.hasAttribute && t.hasAttribute('data-lic')) { // license photo picked (camera or library)
        if (e.type !== 'change' || !t.files || !t.files[0]) return; idMsg('[data-licmsg]', 'Getting your photo ready...');
        return shrink(t.files[0]).then(function (img) { S.lic = img; var y = window.scrollY; draw(); window.scrollTo(0, y); idMsg('[data-licmsg]', 'Got it. Make sure your name is easy to read.'); },
          function (er) { t.value = ''; idMsg('[data-licmsg]', shrinkMsg(er)); });
      } if (!k || (t.type === 'radio' && !t.checked)) return;
      put(S, k, t.type === 'checkbox' ? t.checked : t.value);
      if (k === 'f.w9.bizSure' && t.value === 'no') { put(S, 'f.w9.cls', 'individual'); put(S, 'f.w9.bizSure', ''); } // "No" = back to Individual
      if (D) clearFixed();
      if (e.type === 'change' && (t.type === 'radio' || /cls|tinType|i9\.status|i9\.preparer/.test(k))) { var y = window.scrollY, fk = k, fv = t.value, rad = t.type === 'radio'; draw(); window.scrollTo(0, y);
        [].some.call(el.querySelectorAll('[data-k]'), function (x) { if (x.getAttribute('data-k') === fk && (!rad || x.value === fv)) { x.focus({ preventScroll: true }); return true; } }); } // keep keyboard focus after the re-draw
    };
    el.onclick = function (e) {
      var b = e.target.closest && e.target.closest('button'); if (!b) return;
      if (b.getAttribute('data-show')) { var x = el.querySelector('[data-k="' + b.getAttribute('data-show') + '"]'); x.classList.toggle('onb-mask'); b.textContent = x.classList.contains('onb-mask') ? 'Show' : 'Hide'; return; }
      if (b.getAttribute('data-edit') && !busy) { var ek2 = b.getAttribute('data-edit'), n2 = stepsOf(D).indexOf(STEP_OF[ek2.split('.')[0]]); if (n2 < 0) return; rev = true; i = n2; draw(); return focusKey(ek2); }
      var a = b.getAttribute('data-onb'); if (!a || busy) return;
      if (a === 'close') { wipe(); return o.onClose && o.onClose(); }
      if (a === 'finish') return o.onDone && o.onDone();
      if (a === 'cam') return startCam();
      if (a === 'snap') return snap();
      if (a === 'phsave') return savePhoto(b);
      if (a === 'link') { b.disabled = true; return (o.sendLink ? o.sendLink() : Promise.resolve(null)).then(function (r) { var p = el.querySelector('#onbSent'); p.hidden = false; p.textContent = r && r.ok ? 'Sent. Check your email on this phone.' : 'Couldn\'t send it. Check your signal and try again.'; b.disabled = false; }); }
      if (a === 'back') { stopCam(); i--; return draw(true); }
      var id = stepsOf(D)[i], errs = check(id);
      if (errs.length && id === 'review') { var fb = firstBad(errs); if (fb >= 0) { rev = true; i = fb; draw(); return show(errsFor(stepsOf(D)[fb], errs)); } } // a missing answer on another step: go there
      if (errs.length) return show(errs);
      if (a === 'next' || a === 'toreview') {
        stopCam();
        var go = function () { if (a === 'toreview') { var e2 = validate(D.mode, D.docs, S.f, S.sig, D.today), fb2 = firstBad(e2); i = fb2 >= 0 && fb2 > i ? fb2 : stepsOf(D).length - 1; } else i++; draw(true); };
        if (id === 'about' && D.mode === 'w2') { busy = true; return load(get(S, 'f.about.state')).then(function (ok) { busy = false; if (ok) go(); }); } // the state form follows the home state
        return go();
      }
      busy = true; b.disabled = true; b.textContent = 'Signing…';
      var versions = {}; D.docs.forEach(function (d) { versions[d.id] = d.version; });
      var req = { type: 'crew_onboard', mode: D.mode, versions: versions, f: S.f, sig: S.sig };
      if (S.lic) req.lic = S.lic; // 12/22: license photo (JPEG) goes only with Submit; the server stores it only in the LOCKED folder
      // 12/22 no passwords (N1): a redo with a passkey on file is confirmed with Face ID right before it is sent
      var vnew = false; // 12/22 R3-1: Face ID with a passkey set up under a day ago doesn't count for a redo
      (D.proof === 'key' && o.verify ? o.verify().then(function (v) { vnew = !!(v && v.newkey); return v && v.ok ? o.api(req) : { ok: false, error: 'verify' }; }) : o.api(req)).then(function (r) {
        busy = false;
        if (r && r.ok) { wipe(); var rp = r.registry === 'pending'; // 12/22 owner: onboarding is complete only after our registry check, so a
          // first submit just says thanks. The "You're all set" email with the app steps comes when the owner clears them (setRegistry).
          el.innerHTML = rp ? '<div class="done"><h1>Thanks, you\'re all submitted.</h1><p>We\'ll contact you shortly.</p><p class="sub">A copy of what you signed is in your email.</p><button type="button" class="cta wide" data-onb="finish">Done</button></div>' :
            '<div class="done"><h1>Thanks, your paperwork is updated.</h1><p>Signed: ' + (r.docs || []).map(esc).join(', ') + '.</p><p class="sub">A receipt is in your email. ' + esc(D.payLine) + '</p><button type="button" class="cta wide" data-onb="finish">See Open Jobs</button></div>'; return; }
        if (r && r.auth === false) { wipe(); return o.onClose && o.onClose(true); }
        b.disabled = false; b.textContent = 'Submit and Sign';
        if (r && r.error === 'invalid') { var all = r.errs || []; for (var n = 0; n < stepsOf(D).length; n++) if (errsFor(stepsOf(D)[n], all).length && stepsOf(D)[n] !== 'review') { rev = true; i = n; draw(); return show(errsFor(stepsOf(D)[n], all)); } return show(all); }
        if (r && (r.error === 'photo' || r.error === 'lic')) { if (r.error === 'photo') D.photo = false; else S.lic = ''; rev = true; i = stepsOf(D).indexOf('id'); draw(); // 12/22: server says the photo or license is missing
          return show([r.error === 'photo' ? { k: 'photo', m: 'Take your face photo.' } : { k: 'lic.img', m: 'That license photo didn\'t go through. Add it again (a clear photo of the front).' }]); }
        if (r && r.error === 'verify') { var gv = el.querySelector('#onbErr'); gv.hidden = false; gv.textContent = 'Not confirmed, so nothing was sent. Tap Submit and Sign to try ' + (D.face || 'Face ID') + ' again.'; return; }
        if (r && r.error === 'fresh') { // 12/22 N1: the proof timed out or is missing
          if (r.proof === 'newkey') { D.proof = 'newkey'; D.wait = r.wait; return waitGate(); }
          if (r.proof === 'key' && vnew) { var gn = el.querySelector('#onbErr'); gn.hidden = false; gn.textContent = 'That phone\'s ' + (D.face || 'Face ID') + ' was set up in the last day. For your safety, confirm on a phone set up earlier, or try again tomorrow.'; return; }
          if (r.proof === 'key') { D.proof = 'key'; var gk = el.querySelector('#onbErr'); gk.hidden = false; gk.textContent = 'Confirm it\'s you with ' + (D.face || 'Face ID') + ': tap Submit and Sign again.'; return; }
          D.proof = 'link'; D.fresh = false; return gate(true); }
        if (r && r.error === 'stale') { return load(get(S, 'f.about.state')).then(function () { i = 1; draw(); var g = el.querySelector('#onbErr'); g.hidden = false; g.textContent = 'The paperwork was updated. Please read and sign again.'; }); }
        var g2 = el.querySelector('#onbErr'); g2.hidden = false; g2.textContent = r && r.net ? 'No signal. Nothing was sent. Try again in a minute.' : r && r.error === 'busy' ? 'Too many tries. Wait an hour, or text Matthew.' : r && r.error === 'setup' ? 'The crew page is being set up. Try again later, or text Matthew.' : 'That didn\'t go through, and nothing was saved. Try again, or text Matthew.';
      });
    };
    // 12/22 no passwords (N1): no passkey on file + a redo = start it within 15 minutes of an emailed sign-in link (45 minutes to finish)
    function gate(timedOut) {
      el.innerHTML = '<h1>Check it\'s you</h1><div class="card"><p>' + (timedOut ? 'Your sign-in link is too old to change paperwork now. Nothing was saved.' : 'Changing your paperwork can change your bank or tax info, so we check it\'s you first.') + '</p>' +
        '<p>Tap Email Me a Link. Open it on this phone within 15 minutes, then tap Update My Forms. You\'ll have 45 minutes to finish.</p>' +
        '<p class="note pd" id="onbSent" role="status" hidden></p><button type="button" class="cta wide" data-onb="link">Email Me a Link</button><button type="button" class="cta2 wide" data-onb="close">Back</button></div>';
    }
    // 12/22 R3-1: every passkey on file is under a day old = bank and tax changes wait until it is a day old (no link fallback)
    function waitGate() {
      var w = Number(D.wait) || 0, t = w ? new Date(w) : null;
      var at = t ? (t.getMonth() + 1) + '/' + t.getDate() + ' at ' + ((t.getHours() % 12) || 12) + ':' + ('0' + t.getMinutes()).slice(-2) + (t.getHours() < 12 ? ' AM' : ' PM') : 'tomorrow';
      el.innerHTML = '<h1>Check it\'s you</h1><div class="card"><p>' + esc(D.face || 'Face ID') + ' was set up on your account in the last day. For your safety, paperwork changes (bank or tax) open a day after setup: ' + esc(at) + '.</p>' +
        '<p>Didn\'t set up ' + esc(D.face || 'Face ID') + ' yourself? Text Matthew right away.</p><button type="button" class="cta2 wide" data-onb="close">Back</button></div>';
    }
    load().then(function (ok) { if (!ok) return; if (D.proof === 'newkey') return waitGate(); if (D.proof === 'link' && !D.fresh) return gate(false); draw(); });
    return { close: wipe };
  }
  /* Mock only: every screen at once with the given data. */
  function screens(D, S) { return stepsOf(D).map(function (id) { return { id: id, html: stepHtml(D, S, id) }; }); }
  window.KCJH_ONB = { open: open, validate: validate, screens: screens, abaOk: abaOk_, shrink: shrink, shrinkMsg: shrinkMsg };
})();

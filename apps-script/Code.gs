/**
 * KC Junk Haulers website backend (Google Apps Script web app in hello@kcjunkhaulers.com).
 *
 * Flow:
 *  lead   → Jobber client + request, personal quote code, branded email to customer with their quote link
 *  quote  → Jobber property + quote (line items), branded email to customer with Jobber's approve link
 *  onsite → Jobber property + request with on-site assessment, confirmation email to customer
 * Every submission is ALWAYS emailed to hello@ and logged to the Google Sheet first, so nothing is lost.
 *
 * Script Properties (Matthew pasted these): JOBBER_CLIENT_ID, JOBBER_CLIENT_SECRET
 * Automatic: JOBBER_ACCESS_TOKEN, JOBBER_REFRESH_TOKEN, JOBBER_EXPIRES_AT, SHEET_ID
 */

const NOTIFY_TO = 'hello@kcjunkhaulers.com';
const SITE = 'https://kcjunkhaulers.com';
const JOBBER_AUTH = 'https://api.getjobber.com/api/oauth/authorize';
const JOBBER_TOKEN = 'https://api.getjobber.com/api/oauth/token';
const JOBBER_GQL = 'https://api.getjobber.com/api/graphql';
const JOBBER_VERSION = '2025-04-16';
const SHEET_NAME = 'KCJH Website leads';
const LOGO = SITE + '/img/logo-kc-junk-haulers.png';

/* ================= mail safety + test identities (12/9) =================
 * Every email goes through send_(). Test identities are Matthew's own Gmail plus-addresses
 * (mhatfield.dnp+anything@gmail.com). When a request involves a test identity (or Script Property
 * TEST_MODE = 1), the admin copy goes to mhatfield.dnp+admin@gmail.com instead of hello@, every
 * recipient that is not a test address is dropped (so crew blasts can never reach the real roster),
 * subjects start with [TEST] and Jobber names start with "TEST E2E 2026-12-09". */
const TEST_RE = /^mhatfield\.dnp\+[a-z0-9._-]+@gmail\.com$/i;
const TEST_ADMIN = 'mhatfield.dnp+admin@gmail.com';
const TEST_TAG = 'TEST E2E 2026-12-09';
let TEST_CTX = false;
function isTestAddr_(e) { return TEST_RE.test(String(e || '').trim()); }
function testOn_() { return TEST_CTX || prop_('TEST_MODE') === '1'; }
function admin_() { return testOn_() ? TEST_ADMIN : NOTIFY_TO; }
function send_(o) {
  if (testOn_()) {
    const keep = function (v) { return String(v || '').split(',').map(function (x) { return x.trim(); }).filter(String)
      .map(function (x) { return x.toLowerCase() === NOTIFY_TO ? TEST_ADMIN : x; }).filter(isTestAddr_).join(','); };
    o.to = keep(o.to); if (o.cc) o.cc = keep(o.cc); if (o.bcc) o.bcc = keep(o.bcc);
    if (!o.to && !o.bcc && !o.cc) return false;
    if (!o.to) o.to = TEST_ADMIN;
    if (String(o.subject).indexOf('[TEST]') !== 0) o.subject = '[TEST] ' + o.subject;
  }
  MailApp.sendEmail(o);
  return true;
}

/* ================= web app ================= */

function doGet(e) {
  const p = (e && e.parameter) || {};
  if (p.code) return finishConnect_(p.code);
  if (p.connect === '1') {
    const url = JOBBER_AUTH + '?response_type=code&client_id=' + encodeURIComponent(prop_('JOBBER_CLIENT_ID')) +
      '&redirect_uri=' + encodeURIComponent(ScriptApp.getService().getUrl()) + '&state=' + Utilities.getUuid();
    return HtmlService.createHtmlOutput('<p style="font:16px Arial">Opening Jobber… <a target="_top" href="' + url + '">Click here if nothing happens</a>.</p><script>window.top.location.href=' + JSON.stringify(url) + '</script>');
  }
  if (p.accept) { // accept page: show the quote summary for this code
    const lead = findLead_(String(p.accept).slice(0, 16));
    if (!lead || !lead.quoteJson) return json_({ ok: false });
    const qd = JSON.parse(lead.quoteJson);
    return json_({ ok: true, first: firstName_(lead.name), lines: qd.lines || [], total: qd.total || '', status: lead.status });
  }
  if (p.r) { // private quote link: prefill name, email, ZIP from the random code
    const lead = findLead_(String(p.r).slice(0, 16));
    return json_(lead ? { ok: true, first: firstName_(lead.name), name: lead.name, email: lead.email, zip: lead.zip } : { ok: false });
  }
  return ContentService.createTextOutput('KC Junk Haulers form endpoint is running. Jobber connected: ' + (prop_('JOBBER_REFRESH_TOKEN') ? 'yes' : 'no'));
}

function doPost(e) {
  let d = {};
  try { d = JSON.parse((e.postData && e.postData.contents) || '{}'); } catch (err) { d = { raw: String(e.postData && e.postData.contents) }; }
  const photos = photos_(d.photos); delete d.photos; // big data: never logged or stored, only attached to the team email
  d = clean_(d);
  if (d.website) return json_({ ok: true }); // honeypot: bots only
  if (d.type === 'visit') { logVisit_(d); return json_({ ok: true }); } // traffic counter (visit.js), no lock needed
  TEST_CTX = isTestAddr_(d.email);
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    if (d.type === 'lead') return json_(handleLead_(d));
    if (d.type === 'quote') return json_(handleQuote_(d, photos));
    if (d.type === 'onsite') return json_(handleOnsite_(d, photos));
    if (d.type === 'accept') return json_(handleAccept_(d));
    if (String(d.type || '').indexOf('crew_') === 0) return json_(crew_(d));
    logRow_(d, {}); notifyTeam_(d, 'Website submission', null);
    return json_({ ok: true });
  } finally { lock.releaseLock(); }
}

/* ================= handlers ================= */

function handleLead_(d) {
  if (!d.email || !String(d.name || '').trim()) return { ok: false, error: 'missing' }; // the page checks too; this stops bad posts reaching Jobber
  // Double tap / resubmit within 15 minutes: same person, same answer, no second Jobber request or email.
  const recent = d.email ? rows_(sheet_().leads).filter(function (r) { return String(r[3]).toLowerCase() === String(d.email).toLowerCase() && Date.now() - new Date(r[1]).getTime() < 15 * 60 * 1000; }).pop() : null;
  if (recent) return { ok: true, code: String(recent[0]), repeat: true };
  const code = newCode_();
  const rec = { code: code, name: d.name, email: d.email, zip: d.zip, src: d.src || '' };
  let jobber = null;
  if (jobberReady_()) {
    try {
      const clientId = createClient_(d, d.phone);
      const requestId = createRequest_(clientId, 'Website lead' + (d.src ? ' (' + srcLabel_(d.src) + ')' : '') + (d.reach === 'call' ? ' · CALL ME' : d.reach === 'text' ? ' · text me' : ''));
      rec.clientId = clientId; rec.requestId = requestId; jobber = 'Client + request created';
    } catch (err) { jobber = 'FAILED: ' + err; }
  }
  logRow_(d, rec, jobber);
  emailCustomerLink_(d, code);
  if (!jobber || /FAILED/.test(jobber)) notifyTeam_(d, 'New website lead', jobber); // Jobber already emails 'new request' when it works
  else if (d.phone && (d.reach === 'call' || d.reach === 'text')) notifyTeam_(d, d.reach === 'call' ? 'CALL REQUESTED' : 'TEXT REQUESTED', jobber); // they asked for a call/text: make sure we see it
  return { ok: true, code: code };
}

function handleQuote_(d, photos) {
  photos = photos || [];
  const lead = d.code ? findLead_(d.code) : null;
  const who = mergeWho_(d, lead);
  if (!who.email) return { ok: false, error: 'missing' };
  if (isTestAddr_(who.email)) TEST_CTX = true;
  if (lead && lead.status === 'quote' && lead.quotedAt && Date.now() - new Date(lead.quotedAt).getTime() < 15 * 60 * 1000 &&
      lead.quoteJson && JSON.parse(lead.quoteJson).total === (d.total || '')) return { ok: true, repeat: true }; // double tap on Send
  d.src = d.src || (lead && lead.src) || '';
  d.photoCount = photos.length;
  let jobber = null, approveUrl = '', quoteUrl = '';
  if (jobberReady_()) {
    try {
      const clientId = (lead && lead.clientId) || createClient_(who, d.phone);
      if (lead && lead.clientId && d.phone) addPhone_(clientId, d.phone); // picked Text/Call on the quote page
      const propertyId = createProperty_(clientId, d.address || {}, who.zip);
      const q = createQuote_(clientId, propertyId, lead && lead.requestId, d, who);
      const reqId = (lead && lead.requestId) || '';
      requestRetitle_(reqId, 'Website quote ' + (d.total || '') + ': ' + ((d.lines || [])[0] ? d.lines[0].label : 'junk removal') + (d.src ? ' (' + srcLabel_(d.src) + ')' : ''), propertyId);
      requestLines_(reqId, d);
      requestNote_(reqId, brief_('Quote #' + (q.quoteNumber || '?') + ' emailed · ' + (d.total || ''), d));
      jobber = 'Quote #' + (q.quoteNumber || '?') + ' created and emailed to the customer';
      quoteUrl = jobberUrl_(q.id, 'quotes');
      updateLead_(d.code, { status: 'quote', quoteId: q.id, propertyId: propertyId, quoteJson: JSON.stringify({ lines: d.lines || [], total: d.total || '', address: d.address || null }), quotedAt: new Date() });
      if (d.code) approveUrl = SITE + '/accept.html#r=' + d.code;
    } catch (err) { jobber = 'FAILED: ' + err; }
  }
  logRow_(d, who, jobber);
  emailCustomerQuote_(who, d, approveUrl);
  const tf = tripFee_((d.address && d.address.zip) || who.zip);
  notifyTeam_(Object.assign({}, d, who), (tf && tf.tier === 3 ? 'OVER 40 MILES (decide if worth it): ' : '') + 'New website quote', jobber, { quote: quoteUrl }, photos);
  return { ok: true };
}

function handleOnsite_(d, photos) {
  photos = photos || [];
  const lead = d.code ? findLead_(d.code) : null;
  const who = mergeWho_(d, lead);
  if (isTestAddr_(who.email)) TEST_CTX = true;
  d.src = d.src || (lead && lead.src) || '';
  d.photoCount = photos.length;
  let jobber = null;
  if (jobberReady_()) {
    try {
      const clientId = (lead && lead.clientId) || createClient_(who, d.phone);
      if (lead && lead.clientId && d.phone) addPhone_(clientId, d.phone);
      const propertyId = createProperty_(clientId, d.address || {}, who.zip);
      const instr = 'On-site estimate requested on website.\nBest days/times: ' + (d.days || '—') + '\nPhone: ' + (d.phone || '—') +
        '\nTheir estimate: ' + (d.total || '—') + '\n' + (d.lines || []).map(function (l) { return '• ' + l.label + ' ' + (l.amt || ''); }).join('\n') +
        (d.notes ? '\nNotes: ' + d.notes : '');
      let reqId = lead && lead.requestId;
      if (reqId) { requestRetitle_(reqId, 'On-site estimate (website)', propertyId); requestNote_(reqId, instr); }
      else reqId = createRequest_(clientId, 'On-site estimate (website)', propertyId, instr);
      requestNote_(reqId, brief_('On-site estimate requested', d));
      jobber = 'Assessment request created';
      updateLead_(d.code, { status: 'onsite', requestId2: reqId });
    } catch (err) { jobber = 'FAILED: ' + err; }
  }
  logRow_(d, who, jobber);
  emailCustomerOnsite_(who, d);
  notifyTeam_(Object.assign({}, d, who), 'On-site estimate request', jobber, null, photos);
  return { ok: true };
}

function handleAccept_(d) {
  const lead = findLead_(d.code);
  if (!lead || !lead.quoteId) return { ok: false, error: 'not found' };
  if (isTestAddr_(lead.email)) TEST_CTX = true;
  if (lead.status === 'accepted') return { ok: true, already: true };
  let jobber = null, jobNum = '', jobUrl = '';
  try {
    const instr = 'Accepted online ' + new Date().toLocaleString('en-US', { timeZone: 'America/Chicago' }) +
      (d.window ? '\nPreferred time: ' + d.window : '') + (d.notes ? '\nNotes: ' + d.notes : '');
    const r = gql_('mutation($i: JobCreateAttributes!){ jobCreate(input:$i){ job{ id jobNumber } userErrors{ message path } } }',
      { i: { quoteId: lead.quoteId, propertyId: lead.propertyId, title: 'Junk removal', instructions: instr,
        invoicing: { invoicingType: 'FIXED_PRICE', invoicingSchedule: 'ON_COMPLETION' } } });
    errs_('jobCreate', r.jobCreate.userErrors);
    jobNum = r.jobCreate.job.jobNumber; jobber = 'Job #' + jobNum + ' created · call to set the date'; jobUrl = jobberUrl_(r.jobCreate.job.id, 'work_orders');
    updateLead_(d.code, { status: 'accepted', jobId: r.jobCreate.job.id });
  } catch (err) { jobber = 'FAILED: ' + err; updateLead_(d.code, { status: 'accepted' }); }
  const qd = lead.quoteJson ? JSON.parse(lead.quoteJson) : {};
  notifyTeam_({ name: lead.name, email: lead.email, zip: lead.zip, address: qd.address || null, total: qd.total, lines: qd.lines, window: d.window || '', notes: d.notes || '', code: d.code },
    'PICKUP REQUESTED: call to schedule', jobber, { job: jobUrl, quote: jobberUrl_(lead.quoteId, 'quotes') });
  if (lead.email) {
    const body = '<p>Your pickup request is in. Next, we\'ll text or call you to pick your pickup day and time' + (d.window ? ' (you said <strong>' + esc_(d.window) + '</strong> works best)' : '') + '.</p>' +
      linesTable_(qd) + '<p>Questions? Just reply to this email.</p><p>Thank you,<br>Matthew & Andrew<br>KC Junk Haulers</p>';
    send_({ to: lead.email, subject: 'Pickup requested: let\'s set your time', htmlBody: shell_('Thanks, ' + esc_(firstName_(lead.name)) + '!', body), name: 'KC Junk Haulers', replyTo: NOTIFY_TO });
  }
  return { ok: true };
}

/** Hourly: one friendly reminder 24h after a quote that hasn't been accepted. Install once with installReminderTrigger(). */
/* Quiet hours (12/10 launch blocker): automatic emails to customers and crew go out 0800-1959 Central only.
 * Replies to something the person just did (quote link, quote email, on-site confirmation) still go right away. */
function quietNow_() { const h = Number(Utilities.formatDate(new Date(), 'America/Chicago', 'HH')); return h < 8 || h >= 20; }
function sendQuoteReminders() {
  if (quietNow_()) return;
  const sh = sheet_().leads, vals = sh.getDataRange().getValues(), now = Date.now();
  for (let i = 1; i < vals.length; i++) {
    const [code, , name, email, , , , , status, quoteId, quoteJson, quotedAt, reminded] = vals[i];
    if (status !== 'quote' || reminded || !email || !quotedAt) continue;
    if (now - new Date(quotedAt).getTime() < 24 * 3600 * 1000) continue;
    const qd = quoteJson ? JSON.parse(quoteJson) : {};
    const body = '<p>Just checking in on your junk removal quote. It\'s still good, and we have openings this week.</p>' + linesTable_(qd) +
      button_(SITE + '/accept.html#r=' + code, 'Request This Pickup') + '<p>Questions or changes? Just reply to this email.</p><p>Thank you,<br>Matthew & Andrew<br>KC Junk Haulers</p>';
    send_({ to: email, subject: 'Your KC Junk Haulers quote is ready when you are', htmlBody: shell_('Hi ' + esc_(firstName_(name)) + ', still need a hand?', body), name: 'KC Junk Haulers', replyTo: NOTIFY_TO });
    sh.getRange(i + 1, 13).setValue(new Date());
  }
}
function installReminderTrigger() {
  ScriptApp.getProjectTriggers().filter(function (t) { return t.getHandlerFunction() === 'sendQuoteReminders'; }).forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('sendQuoteReminders').timeBased().everyHours(1).create();
}

/* ================= Jobber ================= */

function jobberReady_() { return !!prop_('JOBBER_REFRESH_TOKEN'); }

function nameWord_(x) {
  if (!x) return x;
  if (x !== x.toLowerCase() && x !== x.toUpperCase()) return x.charAt(0).toUpperCase() + x.slice(1); // mixed case: they typed it on purpose
  return x.toLowerCase().replace(/(^|['\-])([a-z\u00e0-\u00ff])/g, function (m, a, b) { return a + b.toUpperCase(); });
}
function titleCase_(n) { return String(n || '').trim().split(/\s+/).map(nameWord_).join(' '); }
function findClient_(email, name) {
  if (!email) return '';
  const want = String(email).toLowerCase().trim();
  const terms = [email, String(name || '').trim().split(/\s+/).pop(), want.split('@')[0]].filter(Boolean);
  for (let i = 0; i < terms.length; i++) {
    try {
      const r = gql_('query($q: String){ clients(searchTerm:$q, first:25){ nodes{ id emails{ address } } } }', { q: terms[i] });
      const hit = (r.clients.nodes || []).filter(function (c) { return (c.emails || []).some(function (e) { return String(e.address).toLowerCase().trim() === want; }); });
      if (hit.length) return hit[hit.length - 1].id; // oldest match = the original client
    } catch (err) {}
  }
  return '';
}
function createClient_(w, phone) {
  const existing = findClient_(w.email, w.name);
  if (existing) { if (phone) addPhone_(existing, phone); return existing; }
  const parts = testOn_() ? [TEST_TAG, titleCase_(String(w.name).replace(/^TEST\s*(E2E\s*2026-12-09)?\s*/i, '')) || 'Client'] : titleCase_(w.name).split(/\s+/);
  const input = { firstName: parts[0] || 'Website', lastName: parts.slice(1).join(' ') || 'Customer',
    emails: w.email ? [{ description: 'MAIN', primary: true, address: w.email }] : [],
    billingAddress: { postalCode: w.zip || '' } };
  if (phone) input.phones = [{ description: 'MOBILE', primary: true, number: phone }];
  const r = gql_('mutation($input: ClientCreateInput!){ clientCreate(input:$input){ client{ id } userErrors{ message path } } }', { input: input });
  errs_('clientCreate', r.clientCreate.userErrors);
  return r.clientCreate.client.id;
}

function addPhone_(clientId, phone) {
  try {
    gql_('mutation($id: EncodedId!, $input: ClientEditInput!){ clientEdit(clientId:$id, input:$input){ userErrors{ message } } }',
      { id: clientId, input: { phonesToAdd: [{ description: 'MOBILE', primary: true, number: phone }] } });
  } catch (err) { /* phone also goes in the assessment instructions */ }
}

function createRequest_(clientId, title, propertyId, assessmentInstructions) {
  const input = { clientId: clientId, title: title };
  if (propertyId) input.propertyId = propertyId;
  if (assessmentInstructions) input.assessment = { instructions: assessmentInstructions };
  const r = gql_('mutation($input: RequestCreateInput!){ requestCreate(input:$input){ request{ id } userErrors{ message path } } }', { input: input });
  errs_('requestCreate', r.requestCreate.userErrors);
  return r.requestCreate.request.id;
}

function requestNote_(requestId, message) {
  if (!requestId) return;
  try {
    gql_('mutation($id: EncodedId!, $i: RequestCreateNoteInput!){ requestCreateNote(requestId:$id, input:$i){ userErrors{ message } } }',
      { id: requestId, i: { message: message, pinned: true } });
  } catch (err) { /* details are also in the hello@ email */ }
}
function requestRetitle_(requestId, title, propertyId) {
  if (!requestId) return;
  const input = { title: title }; if (propertyId) input.propertyId = propertyId;
  try { gql_('mutation($id: EncodedId!, $i: RequestEditInput!){ requestEdit(requestId:$id, input:$i){ userErrors{ message } } }', { id: requestId, i: input }); } catch (err) {}
}
function requestLines_(requestId, d) {
  if (!requestId) return;
  const items = quoteLines_(d).map(function (li) { return { name: li.name, description: li.description || '', quantity: li.qty, unitPrice: li.price, saveToProductsAndServices: false }; });
  try { gql_('mutation($id: EncodedId!, $li: [RequestCreateLineItemAttributes!]!){ requestCreateLineItems(requestId:$id, lineItems:$li){ userErrors{ message } } }', { id: requestId, li: items }); } catch (err) {}
}
function summary_(label, w, d) {
  const a = d.address || {};
  return 'WEBSITE: ' + label + '\n' +
    'Name: ' + (w.name || '') + '\nEmail: ' + (w.email || '') + (d.phone ? '\nPhone: ' + d.phone : '') +
    '\nAddress: ' + [a.street, a.city, a.zip || w.zip].filter(Boolean).join(', ') +
    ((d.lines || []).length ? '\n\nCalculator:\n' + d.lines.map(function (l) { return '• ' + l.label + '  ' + (l.amt || ''); }).join('\n') : '') +
    (d.total ? '\nEstimated total: ' + d.total : '') + matOneTxt_(d) + (d.military ? '\nMilitary/first responder 10% off' : '') +
    (d.days ? '\nBest days/times: ' + d.days : '') + (d.notes ? '\nCustomer notes: ' + d.notes : '') +
    (d.photoCount ? '\nPhotos: ' + d.photoCount + ' (attached to the hello@ website email)' : '') + (d.src ? '\nSource: ' + d.src : '');
}

function matOneTxt_(d) { // answer to "Is the mattress your one item?" (only sent with Single item + mattresses)
  if (!d.matOne) return '';
  return '\nMattress is the one item: ' + (d.matOne === 'yes' ? 'Yes (mattress price)' : d.matOne === 'no' ? 'No (single item + mattress add-on)' : 'Not answered (priced as No)');
}
function brief_(head, d) {
  return head + matOneTxt_(d) + (d.reach === 'call' ? '\nCALL ME' : d.reach === 'text' ? '\nText me' : '') + (d.photoCount ? '\nPhotos: ' + d.photoCount + ' (attached to the hello@ website email)' : '') + (d.src ? '\nSource: ' + d.src : '') + (d.phone ? '\nPhone: ' + d.phone : '') + (d.military ? '\nMilitary/first responder 10% off' : '') +
    (d.days ? '\nBest times: ' + d.days : '') + (d.notes ? '\nCustomer notes: ' + d.notes : '');
}

function createProperty_(clientId, a, zip) {
  try {
    const r0 = gql_('query($id: EncodedId!){ client(id:$id){ clientProperties(first:20){ nodes{ id address{ street1 postalCode } } } } }', { id: clientId });
    const norm = function (x) { return String(x || '').toLowerCase().replace(/[^a-z0-9]/g, ''); };
    const same = (r0.client.clientProperties.nodes || []).find(function (p) { return norm(p.address.street1) === norm(a.street) && norm(p.address.postalCode) === norm(a.zip || zip); });
    if (same) return same.id;
  } catch (err) {}
  const address = { street1: a.street || '', city: a.city || '', province: 'MO', postalCode: a.zip || zip || '', country: 'US' };
  if (/^66/.test(address.postalCode)) address.province = 'KS';
  const r = gql_('mutation($cid: EncodedId!, $input: PropertyCreateInput!){ propertyCreate(clientId:$cid, input:$input){ properties{ id } userErrors{ message path } } }',
    { cid: clientId, input: { properties: [{ address: address }] } });
  errs_('propertyCreate', r.propertyCreate.userErrors);
  return r.propertyCreate.properties[0].id;
}

function createQuote_(clientId, propertyId, requestId, d, who) {
  const items = quoteLines_(d).map(function (li) {
    return { name: li.name, description: li.description || '', quantity: li.qty, unitPrice: li.price, saveToProductsAndServices: false };
  });
  const attrs = { clientId: clientId, propertyId: propertyId, title: 'Junk removal', lineItems: items,
    message: 'Includes loading, hauling and disposal. Final price confirmed on site.' };
  attrs.mandatoryPaymentMethodOnFile = false;
  if (requestId) attrs.requestId = requestId;
  if (d.military) { // same math as the website: 10% of load + add-ons (never the trip fee), rounded to the dollar
    const base = items.filter(function (li) { return !/^Trip fee/.test(li.name); }).reduce(function (a, li) { return a + li.unitPrice * li.quantity; }, 0);
    const off = Math.round(base * 0.1); if (off > 0) attrs.discount = { rate: off, type: 'UNIT' };
  }
  const t = transitionValue_();
  if (t) attrs.transitionQuoteTo = t;
  let r;
  try {
    r = gql_('mutation($a: QuoteCreateAttributes!){ quoteCreate(attributes:$a){ quote{ id quoteNumber quoteStatus clientHubUri } userErrors{ message path } } }', { a: attrs });
  } catch (err) { // retry without optional extras if Jobber rejects them
    delete attrs.transitionQuoteTo; delete attrs.discount;
    r = gql_('mutation($a: QuoteCreateAttributes!){ quoteCreate(attributes:$a){ quote{ id quoteNumber quoteStatus clientHubUri } userErrors{ message path } } }', { a: attrs });
  }
  errs_('quoteCreate', r.quoteCreate.userErrors);
  const q = r.quoteCreate.quote;
  return { id: q.id, quoteNumber: q.quoteNumber, status: q.quoteStatus, clientHubUri: q.clientHubUri };
}

/** MASTER price list = https://kcjunkhaulers.com/js/prices.js (cached 10 min). Fallback = last known prices. */
function prices_() {
  const c = CacheService.getScriptCache(), hit = c.get('KCJH_PRICES');
  if (hit) return JSON.parse(hit);
  try {
    const t = UrlFetchApp.fetch('https://kcjunkhaulers.com/js/prices.js', { muteHttpExceptions: true }).getContentText();
    const j = t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1); const P = JSON.parse(j);
    if (P.loads && P.addons) { c.put('KCJH_PRICES', JSON.stringify(P), 600); return P; }
  } catch (e) {}
  return { loads: { s: 150, q: 225, h: 350, t: 500, f: 650 }, addons: { mat: 50, fr: 50, tv: 25, st: 25, carry: 40 }, mattressOnly: { one: 99, set: 129 } };
}

/** Our price book → Jobber line items (prices come from the master list). */
function quoteLines_(d) {
  const P = prices_();
  const LOADS = { s: ['Single item', P.loads.s], q: ['1/4 trailer', P.loads.q], h: ['1/2 trailer', P.loads.h], t: ['3/4 trailer', P.loads.t], f: ['Full trailer', P.loads.f] };
  const ADD = { mat: ['Mattress', P.addons.mat], bs: ['Box spring', P.addons.mat], fr: ['Freon item', P.addons.fr], tv: ['Electronics/tire', P.addons.tv], st: ['Stairs (per flight)', P.addons.st] };
  const out = [];
  const tier = Number(d.bigTier || 0);
  const a = d.addons || {};
  const num = function (k) { const n = Math.floor(Number(a[k] || 0)); return n > 0 ? Math.min(n, 20) : 0; };
  // Mattress-only job (12/10, same rule as the website): no load and no other items. One piece $99, a mattress +
  // box spring set $129, each extra piece the normal mattress add-on. Stairs and the trip fee still add.
  // "Single item" + only mattresses/box springs counts ONLY when the customer answered Yes to "Is the mattress your
  // one item?" (d.matOne). No or missing = $150 single item + $50 per mattress/box spring, never undercharge (12/10).
  const MO = P.mattressOnly || { one: 99, set: 129 }, m = num('mat'), bs = num('bs');
  const oneYes = String(d.matOne || '').toLowerCase() === 'yes';
  const onlyMat = tier <= 0 && (!LOADS[d.load] || (d.load === 's' && oneYes)) && m + bs > 0 && ['fr', 'tv', 'big', 'dirt'].every(function (k) { return !num(k); });
  if (tier > 0) {
    const TIER = [0, P.loads.q, P.loads.h, P.loads.t];
    const price = Math.floor(tier / 4) * P.loads.f + TIER[tier % 4];
    out.push({ name: (tier / 4) + ' trailers', qty: 1, price: price });
  } else if (LOADS[d.load] && !onlyMat) {
    out.push({ name: LOADS[d.load][0], qty: 1, price: LOADS[d.load][1] });
  }
  if (onlyMat) {
    const set = m > 0 && bs > 0, rest = m + bs - (set ? 2 : 1);
    out.push({ name: set ? 'Mattress + box spring pickup' : 'Mattress pickup', qty: 1, price: set ? MO.set : MO.one });
    if (rest) out.push({ name: 'Extra mattress or box spring', qty: rest, price: P.addons.mat });
  }
  Object.keys(ADD).forEach(function (k) { if (onlyMat && (k === 'mat' || k === 'bs')) return; const n = num(k); if (n > 0) out.push({ name: ADD[k][0], qty: n, price: ADD[k][1] }); });
  if (num('big')) out.push({ name: 'Large item', description: 'Price on site', qty: num('big'), price: 0 });
  if (num('dirt')) out.push({ name: 'Heavy material', description: 'Price on site', qty: num('dirt'), price: 0 });
  if (!out.length) out.push({ name: 'Junk removal', description: 'Size TBD', qty: 1, price: 0 });
  // Minimum charge (same rule as the website): add-ons alone still cost at least a single-item pickup.
  const sub = out.reduce(function (t, li) { return t + li.price * li.qty; }, 0);
  if (!onlyMat && tier <= 0 && !LOADS[d.load] && sub > 0 && sub < P.loads.s) out.push({ name: 'Minimum pickup', description: 'Single item price minimum', qty: 1, price: P.loads.s - sub });
  const trip = tripFee_((d.address && d.address.zip) || d.zip);
  if (trip && trip.tier && trip.tier < 3) out.push({ name: trip.label, qty: 1, price: trip.fee });
  if (trip && trip.tier === 3) out.push({ name: trip.label, description: 'Over 40 miles: price confirmed by us', qty: 1, price: 0 });
  return out;
}
/* Trip fee by ZIP (straight-line from downtown KC, Census 2023 ZIP centroids). Same lists as docs/js/zip-tiers.js. */
const TRIP_FREE = '64014 64015 64016 64028 64030 64050 64052 64053 64054 64055 64056 64057 64058 64063 64064 64065 64068 64072 64081 64082 64092 64101 64102 64105 64106 64108 64109 64110 64111 64112 64113 64114 64116 64117 64118 64119 64120 64123 64124 64125 64126 64127 64128 64129 64130 64131 64132 64133 64134 64136 64137 64138 64139 64145 64146 64147 64149 64150 64151 64152 64153 64154 64155 64156 64157 64158 64161 64163 64164 64165 64166 64167 66007 66012 66101 66102 66103 66104 66105 66106 66109 66111 66112 66115 66118 66160 66202 66203 66204 66205 66206 66207 66208 66209 66210 66211 66212 66213 66214 66215 66216 66217 66218 66219 66220 66221 66223 66224 66226 66227 66251'.split(' ');
const TRIP_25 = '64011 64012 64018 64024 64029 64034 64048 64060 64066 64070 64074 64075 64077 64078 64079 64080 64083 64086 64088 64089 64444 64492 66013 66018 66027 66030 66031 66043 66048 66052 66061 66062 66083 66085 66086'.split(' ');
const TRIP_50 = '64017 64036 64061 64062 64067 64076 64084 64085 64090 64097 64098 64401 64439 64440 64448 64454 64465 64477 64484 64493 64701 64734 64743 64746 66020 66021 66025 66044 66045 66046 66053 66054 66071 66097'.split(' ');
function tripFee_(zip) {
  zip = String(zip || '').slice(0, 5);
  if (!/^\d{5}$/.test(zip)) return null;
  if (TRIP_FREE.indexOf(zip) >= 0) return { tier: 0, fee: 0 };
  if (TRIP_25.indexOf(zip) >= 0) return { tier: 1, fee: 25, label: 'Trip fee (20-30 miles)' };
  if (TRIP_50.indexOf(zip) >= 0) return { tier: 2, fee: 50, label: 'Trip fee (30-40 miles)' };
  return { tier: 3, fee: 0, label: 'Trip fee (over 40 miles)' };
}

function transitionValue_() {
  let v = prop_('QUOTE_TRANSITION');
  if (v) return v === 'none' ? '' : v;
  try {
    const d = gql_('{ __type(name:"QuoteTransitionOnCreate"){ enumValues{ name } } }', {});
    const names = ((d.__type && d.__type.enumValues) || []).map(function (x) { return x.name; });
    v = names.filter(function (n) { return /awaiting|sent|response/i.test(n); })[0] || 'none';
  } catch (err) { v = 'none'; }
  PropertiesService.getScriptProperties().setProperty('QUOTE_TRANSITION', v);
  return v === 'none' ? '' : v;
}

function errs_(what, e) { if (e && e.length) throw new Error(what + ': ' + JSON.stringify(e)); }

function gql_(query, variables) {
  const res = UrlFetchApp.fetch(JOBBER_GQL, {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + token_(), 'X-JOBBER-GRAPHQL-VERSION': JOBBER_VERSION },
    payload: JSON.stringify({ query: query, variables: variables })
  });
  const body = JSON.parse(res.getContentText() || '{}');
  if (res.getResponseCode() >= 300 || body.errors) throw new Error('Jobber ' + res.getResponseCode() + ': ' + res.getContentText().slice(0, 600));
  return body.data;
}

function token_() {
  const exp = Number(prop_('JOBBER_EXPIRES_AT') || 0);
  if (prop_('JOBBER_ACCESS_TOKEN') && Date.now() < exp - 120000) return prop_('JOBBER_ACCESS_TOKEN');
  return saveTokens_(tokenCall_({ grant_type: 'refresh_token', refresh_token: prop_('JOBBER_REFRESH_TOKEN') }));
}
function finishConnect_(code) {
  try {
    saveTokens_(tokenCall_({ grant_type: 'authorization_code', code: code, redirect_uri: ScriptApp.getService().getUrl() }));
    return HtmlService.createHtmlOutput('<p style="font:18px Arial">Jobber is connected. You can close this tab.</p>');
  } catch (err) { return HtmlService.createHtmlOutput('<p style="font:16px Arial">Jobber connection failed: ' + esc_(err) + '</p>'); }
}
function tokenCall_(params) {
  params.client_id = prop_('JOBBER_CLIENT_ID'); params.client_secret = prop_('JOBBER_CLIENT_SECRET');
  const res = UrlFetchApp.fetch(JOBBER_TOKEN, { method: 'post', payload: params, muteHttpExceptions: true });
  if (res.getResponseCode() >= 300) throw new Error('token ' + res.getResponseCode() + ': ' + res.getContentText().slice(0, 300));
  return JSON.parse(res.getContentText());
}
function saveTokens_(t) {
  const props = PropertiesService.getScriptProperties();
  props.setProperty('JOBBER_ACCESS_TOKEN', t.access_token);
  if (t.refresh_token) props.setProperty('JOBBER_REFRESH_TOKEN', t.refresh_token);
  props.setProperty('JOBBER_EXPIRES_AT', String(Date.now() + 55 * 60 * 1000));
  return t.access_token;
}

/* ================= branded emails ================= */

function shell_(title, bodyHtml) {
  return '<div style="background:#E9E2D3;padding:20px 8px;font-family:Arial,Helvetica,sans-serif">' +
    '<table role="presentation" width="600" style="width:600px;max-width:100%;margin:0 auto;background:#F6F1E7;border-radius:16px;overflow:hidden;border-collapse:collapse">' +
    '<tr><td style="background:#1F3324;padding:18px 24px"><img src="' + LOGO + '" width="56" height="56" alt="KC Junk Haulers" style="display:inline-block;vertical-align:middle;border-radius:28px;background:#F6F1E7">' +
    '<span style="font-family:Georgia,serif;font-size:22px;font-weight:700;color:#F6F1E7;vertical-align:middle;margin-left:12px">KC Junk Haulers</span></td></tr>' +
    '<tr><td style="padding:28px 28px 8px"><div style="font-family:Georgia,serif;font-size:26px;line-height:1.2;font-weight:700;color:#1F3324">' + title + '</div></td></tr>' +
    '<tr><td style="padding:8px 28px 28px;font-size:16px;line-height:1.6;color:#3B4A3E">' + bodyHtml + '</td></tr>' +
    '<tr><td style="background:#1F3324;padding:16px 24px;font-size:13px;line-height:1.6;color:#C9D3C3">Junk removal across the greater Kansas City area · Veteran owned · We donate what we can<br>' +
    '<a href="' + SITE + '" style="color:#E8A06E;text-decoration:none;font-weight:700">kcjunkhaulers.com</a> · hello@kcjunkhaulers.com</td></tr></table></div>';
}
function button_(href, label) {
  return '<p style="margin:22px 0"><a href="' + href + '" style="display:inline-block;background:#A04714;color:#FFFFFF;text-decoration:none;font-weight:700;font-size:17px;padding:14px 26px;border-radius:10px">' + label + '</a></p>';
}
function linesTable_(d) {
  const rows = (d.lines || []).map(function (l) {
    return '<tr><td style="padding:6px 0;border-bottom:1px solid #E2DACB">' + esc_(l.label) + '</td><td align="right" style="padding:6px 0;border-bottom:1px solid #E2DACB;white-space:nowrap">' + esc_(l.amt || '') + '</td></tr>';
  }).join('');
  return rows ? '<table width="100%" style="border-collapse:collapse;font-size:15px;color:#1F3324">' + rows +
    '<tr><td style="padding:10px 0;font-weight:700">Estimated total</td><td align="right" style="padding:10px 0;font-weight:700;font-family:Georgia,serif;font-size:20px">' + esc_(d.total || '') + '</td></tr></table>' : '';
}

function emailCustomerLink_(d, code) {
  if (!d.email) return;
  const first = firstName_(d.name);
  const url = SITE + '/quote.html#r=' + code;
  const html = shell_('Hi ' + esc_(first) + ', here\'s your quote link',
    '<p>Thanks for reaching out! Price your junk removal in about a minute: pick how much you have, add anything special, and hit send.</p>' +
    button_(url, 'Open my quote') +
    '<p style="font-size:14px;color:#5B6157">Rather we take a look first? Open the link and choose a free on-site estimate.</p>' +
    '<p>Thank you,<br>Matthew & Andrew<br>KC Junk Haulers</p>');
  send_({ to: d.email, subject: 'Your KC Junk Haulers quote link', htmlBody: html, name: 'KC Junk Haulers', replyTo: NOTIFY_TO });
}

function emailCustomerQuote_(w, d, approveUrl) {
  if (!w.email) return;
  if (/^\$0\+?$/.test(String(d.total || '').trim())) d.total = 'Priced on site'; // never show a $0 quote (hot tub only, etc.)
  const first = firstName_(w.name);
  const body = '<p>Here\'s your junk removal quote. Loading, hauling and disposal are included, and the final price is confirmed on site before we start.</p>' +
    linesTable_(d) +
    (approveUrl ? button_(approveUrl, 'Request This Pickup') + '<p style="font-size:14px;color:#5B6157">Tap to request your pickup, then we\'ll text or call you to pick a day and time.</p>'
                : '<p>We\'ll reach out shortly to confirm and schedule your pickup.</p>') +
    '<p>Questions? Just reply to this email.</p><p>Thank you,<br>Matthew & Andrew<br>KC Junk Haulers</p>';
  send_({ to: w.email, subject: 'Your KC Junk Haulers quote' + (d.total ? ': ' + d.total : ''), htmlBody: shell_('Thanks, ' + esc_(first) + '!', body), name: 'KC Junk Haulers', replyTo: NOTIFY_TO });
}

function emailCustomerOnsite_(w, d) {
  if (!w.email) return;
  const first = firstName_(w.name);
  const body = '<p>Thanks! We\'ll call or text you at <strong>' + esc_(d.phone || 'the number you gave us') + '</strong> to set a time for your free on-site estimate.</p>' +
    (d.days ? '<p>You said these times work best: <strong>' + esc_(d.days) + '</strong></p>' : '') +
    (d.lines && d.lines.length ? '<p style="margin-bottom:6px">Your online estimate, for reference:</p>' + linesTable_(d) : '') +
    '<p>Questions? Just reply to this email.</p><p>Thank you,<br>Matthew & Andrew<br>KC Junk Haulers</p>';
  send_({ to: w.email, subject: 'Your free on-site estimate: we\'ll be in touch', htmlBody: shell_('You\'re on the list, ' + esc_(first) + '!', body), name: 'KC Junk Haulers', replyTo: NOTIFY_TO });
}

function jobberUrl_(encodedId, kind) {
  try {
    const raw = Utilities.newBlob(Utilities.base64Decode(String(encodedId))).getDataAsString();
    const n = (raw.match(/(\d+)\s*$/) || [])[1];
    return n ? 'https://secure.getjobber.com/' + kind + '/' + n : '';
  } catch (err) { return ''; }
}
/* Team alert: a clean job card (status, customer, total, items, address, notes, action buttons). */
function notifyTeam_(d, label, jobber, links, photos) {
  links = links || {}; photos = photos || [];
  const failed = jobber && /FAILED/.test(jobber);
  const far = /OVER 40/.test(label);
  const a = d.address || {};
  const addr = [a.street, a.city, a.zip || d.zip].filter(Boolean).join(', ');
  const mapUrl = addr ? 'https://maps.google.com/?q=' + encodeURIComponent(addr) : '';
  const trip = tripFee_(a.zip || d.zip);
  const tripTxt = !trip ? '' : trip.tier === 0 ? 'Within 20 mi · no trip fee' : trip.tier === 1 ? '20–30 mi · $25 trip fee' : trip.tier === 2 ? '30–40 mi · $50 trip fee' : 'Over 40 mi · decide if it\'s worth it';
  const tone = failed ? ['#FDE2E2', '#8A1C1C'] : far ? ['#FCE3C7', '#7A3A10'] : ['#E3ECDD', '#1F3324'];
  const status = failed ? 'Not in Jobber: add by hand · ' + jobber.replace(/^FAILED:\s*/, '').slice(0, 140) : (jobber || 'Received');
  const lines = (d.lines || []).map(function (l) {
    return '<tr><td style="padding:9px 0;border-bottom:1px solid #EEE7DA;font:15px Arial;color:#1F3324">' + esc_(l.label) + '</td><td style="padding:9px 0;border-bottom:1px solid #EEE7DA;font:600 15px Arial;color:#1F3324;text-align:right;white-space:nowrap">' + esc_(l.amt || '') + '</td></tr>';
  }).join('');
  const row = function (k, v) { return v ? '<tr><td style="padding:5px 12px 5px 0;font:13px Arial;color:#6B6B63;vertical-align:top;white-space:nowrap">' + k + '</td><td style="padding:5px 0;font:15px Arial;color:#1F3324">' + v + '</td></tr>' : ''; };
  const btn = function (href, txt, dark) { return href ? '<a href="' + href + '" style="display:inline-block;margin:0 8px 8px 0;padding:11px 16px;border-radius:9px;background:' + (dark ? '#A04714' : '#1F3324') + ';color:#fff;text-decoration:none;font:700 14px Arial">' + txt + '</a>' : ''; };
  const html =
    '<div style="background:#E9E2D3;padding:18px 8px;font-family:Arial,Helvetica,sans-serif">' +
    '<table role="presentation" width="600" style="width:600px;max-width:100%;margin:0 auto;background:#FFFFFF;border-radius:14px;overflow:hidden;border-collapse:collapse">' +
    '<tr><td style="background:#1F3324;padding:14px 20px"><img src="' + LOGO + '" width="40" height="40" alt="" style="vertical-align:middle;border-radius:20px;background:#F6F1E7"><span style="vertical-align:middle;margin-left:10px;font:700 17px Georgia,serif;color:#F6F1E7">' + esc_(label) + '</span></td></tr>' +
    '<tr><td style="background:' + tone[0] + ';color:' + tone[1] + ';padding:10px 20px;font:600 14px Arial">' + esc_(status) + '</td></tr>' +
    '<tr><td style="padding:20px 20px 6px"><div style="font:700 24px Georgia,serif;color:#1F3324">' + esc_(d.name || 'No name') + '</div>' +
    (d.total ? '<div style="margin-top:4px;font:700 30px Georgia,serif;color:#A04714">' + esc_(d.total) + '</div>' : '') + '</td></tr>' +
    (lines ? '<tr><td style="padding:6px 20px 4px"><table role="presentation" width="100%" style="border-collapse:collapse">' + lines + '</table></td></tr>' : '') +
    '<tr><td style="padding:12px 20px 4px"><table role="presentation" style="border-collapse:collapse">' +
      row('Address', addr ? esc_(addr) : '') + row('Distance', esc_(tripTxt)) +
      row('Email', d.email ? '<a href="mailto:' + esc_(d.email) + '" style="color:#1F3324">' + esc_(d.email) + '</a>' : '') +
      row('Phone', d.phone ? '<a href="tel:' + esc_(d.phone) + '" style="color:#1F3324">' + esc_(d.phone) + '</a>' : '') +
      row('Best times', esc_(d.days || d.window || '')) + row('Military', d.military ? '10% off applied' : '') +
      row('Mattress = one item', esc_(matOneTxt_(d).replace(/^\nMattress is the one item: /, ''))) +
      row('Notes', esc_(d.notes || '')) +
      row('Photos', photos.length ? photos.length + ' attached' : '') + row('Contact by', esc_(d.reach && d.reach !== 'email' ? d.reach : '')) + row('Came from', esc_(srcLabel_(d.src || ''))) + row('Visitor #', esc_(d.visitor || '')) +
    '</table></td></tr>' +
    '<tr><td style="padding:14px 20px 18px">' + btn(links.job || links.quote || links.request, links.job ? 'Open Job in Jobber' : links.quote ? 'Open Quote in Jobber' : 'Open in Jobber', true) +
      btn(d.email ? 'mailto:' + d.email : '', 'Email customer') + btn(mapUrl, 'Map') + '</td></tr>' +
    '<tr><td style="padding:0 20px 16px;font:12px Arial;color:#8A8A80">Reply to this email to answer the customer directly.</td></tr>' +
    '</table></div>';
  // Lead alerts also go to whoever answers leads (Script Property LEAD_ALERT_TO, e.g. McCoy). Workspace blocks Gmail auto-forwarding, so it's done here.
  send_({ to: admin_() + (prop_('LEAD_ALERT_TO') ? ',' + prop_('LEAD_ALERT_TO') : ''), subject: label + ': ' + (d.name || 'no name') + (d.total ? ' · ' + d.total : '') + (failed ? ' · ADD TO JOBBER BY HAND' : ''),
    htmlBody: html, replyTo: d.email || NOTIFY_TO, name: 'KC Junk Haulers Website', attachments: photos });
}

/* ================= sheet ================= */

function sheet_() {
  const id = prop_('SHEET_ID');
  let ss;
  if (id) ss = SpreadsheetApp.openById(id);
  else { ss = SpreadsheetApp.create(SHEET_NAME); PropertiesService.getScriptProperties().setProperty('SHEET_ID', ss.getId()); }
  let sh = ss.getSheetByName('Leads');
  if (!sh) { sh = ss.insertSheet('Leads'); sh.appendRow(['Code', 'Created', 'Name', 'Email', 'ZIP', 'Source', 'Jobber client', 'Jobber request', 'Status', 'Quote id', 'Quote JSON', 'Quoted at', 'Reminded', 'Job id', 'Property id']); }
  return { ss: ss, leads: sh, log: ss.getSheets()[0] };
}
function logRow_(d, rec, jobber) {
  const s = sheet_();
  // Jobber is the CRM. The first tab is only a backup: write it when Jobber is off or failed (12/8 consolidation).
  const jobberOk = jobber && !/FAILED/.test(jobber);
  if (!jobberOk) s.log.appendRow([new Date(), d.type || '', d.name || rec.name || '', d.email || rec.email || '', d.zip || rec.zip || '', d.total || '', JSON.stringify(d)]);
  if (d.type === 'lead' && rec.code) {
    if (s.leads.getRange(1, 16).getValue() !== 'Visitor #') s.leads.getRange(1, 16).setValue('Visitor #'); // links a lead to its rows in the Visits tab
    s.leads.appendRow([rec.code, new Date(), rec.name || '', rec.email || '', rec.zip || '', rec.src || '', rec.clientId || '', rec.requestId || '', 'lead', '', '', '', '', '', '', d.visitor || '']);
  }
}
/* Traffic counter (12/9): one row per page view in the "Visits" tab. No names or emails here. */
function logVisit_(d) {
  const ss = sheet_().ss;
  let sh = ss.getSheetByName('Visits');
  if (!sh) { sh = ss.insertSheet('Visits'); sh.appendRow(['Time', 'Page', 'Channel', 'How we know', 'Referring site', 'First channel', 'Device', 'Visitor #', 'New visitor']); sh.setFrozenRows(1); }
  const t = function (v, n) { return String(v || '').replace(/[^\w .\/-]/g, '').slice(0, n); };
  sh.appendRow([new Date(), t(d.page, 60), srcLabel_(t(d.channel, 40)), t(d.how, 20), t(d.ref, 60), srcLabel_(t(d.firstChannel, 40)), t(d.device, 10), t(d.visitor, 12), d.newVisitor ? 'yes' : '']);
}
/* Source tag -> plain words for Jobber titles and the sheet. Untagged = trailer QR (his call 12/9). */
function srcLabel_(src) {
  const L = { 'trailer-assumed': 'trailer QR / typed in', instagram: 'Instagram', facebook: 'Facebook', tiktok: 'TikTok', google: 'Google',
    thumbtack: 'Thumbtack', nextdoor: 'Nextdoor', yelp: 'Yelp', youtube: 'YouTube', bing: 'Bing', internal: 'clicked inside site',
    yardsign: 'yard sign', card: 'business card', flyer: 'flyer', doorhanger: 'door hanger', igbio: 'Instagram bio link', gbp: 'Google Business Profile', magnet: 'truck magnet' };
  return L[src] || src || '';
}
function findLead_(code) {
  if (!code) return null;
  const vals = sheet_().leads.getDataRange().getValues();
  for (let i = vals.length - 1; i >= 1; i--) if (vals[i][0] === code) return { row: i + 1, code: code, name: vals[i][2], email: vals[i][3], zip: String(vals[i][4] || ''), src: String(vals[i][5] || ''), clientId: vals[i][6], requestId: vals[i][7], status: vals[i][8], quoteId: vals[i][9], quoteJson: vals[i][10], quotedAt: vals[i][11], reminded: vals[i][12], jobId: vals[i][13], propertyId: vals[i][14] };
  return null;
}
function updateLead_(code, patch) {
  const lead = findLead_(code); if (!lead) return;
  const sh = sheet_().leads;
  if (patch.status) sh.getRange(lead.row, 9).setValue(patch.status);
  if (patch.quoteId) sh.getRange(lead.row, 10).setValue(patch.quoteId);
  if (patch.quoteJson) sh.getRange(lead.row, 11).setValue(patch.quoteJson);
  if (patch.quotedAt) sh.getRange(lead.row, 12).setValue(patch.quotedAt);
  if (patch.reminded) sh.getRange(lead.row, 13).setValue(patch.reminded);
  if (patch.jobId) sh.getRange(lead.row, 14).setValue(patch.jobId);
  if (patch.propertyId) sh.getRange(lead.row, 15).setValue(patch.propertyId);
}

/* ================= helpers ================= */

function mergeWho_(d, lead) {
  return { name: (lead && lead.name) || d.name || '', email: (lead && lead.email) || d.email || '', zip: (d.address && d.address.zip) || (lead && lead.zip) || d.zip || '' };
}
function newCode_() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let s = '';
  for (let i = 0; i < 8; i++) s += chars.charAt(Math.floor(Math.random() * chars.length));
  return s;
}
function firstName_(n) { const f = String(n || '').trim().split(/\s+/)[0]; return f ? nameWord_(f) : 'there'; }
function clean_(d) {
  const out = {};
  Object.keys(d).slice(0, 40).forEach(function (k) { const v = d[k]; out[String(k).slice(0, 40)] = typeof v === 'string' ? v.slice(0, 2000) : v; });
  if (out.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(out.email)) out.email = '';
  if (out.code) out.code = String(out.code).replace(/[^A-Z0-9]/g, '').slice(0, 16);
  if (out.src) out.src = String(out.src).toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 40);
  if (out.phone) { const p = String(out.phone).replace(/\D/g, '').replace(/^1(?=\d{10}$)/, ''); out.phone = p.length === 10 ? p : ''; }
  if (out.reach && ['text', 'call', 'email'].indexOf(out.reach) < 0) out.reach = 'email';
  if (out.matOne != null && out.matOne !== '') { const v = String(out.matOne).toLowerCase(); out.matOne = v === 'yes' || v === 'no' ? v : 'unanswered'; }
  if (out.visitor) out.visitor = String(out.visitor).replace(/[^a-z0-9]/g, '').slice(0, 12);
  return out;
}
/* Customer photos: up to 5 JPEG data URLs (shrunk in the browser) -> email attachment blobs. Anything else is dropped. */
function photos_(arr) {
  if (!Array.isArray(arr)) return [];
  const out = [];
  arr.slice(0, 5).forEach(function (p, i) {
    const m = /^data:image\/jpeg;base64,([A-Za-z0-9+\/=]+)$/.exec(typeof p === 'string' ? p : '');
    if (!m || m[1].length > 4000000) return;
    try { out.push(Utilities.newBlob(Utilities.base64Decode(m[1]), 'image/jpeg', 'customer-photo-' + (i + 1) + '.jpg')); } catch (err) {}
  });
  return out;
}
function prop_(k) { return PropertiesService.getScriptProperties().getProperty(k) || ''; }
function esc_(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

/* ================= tests (run from editor; use TEST names, archive in Jobber after) ================= */

function testFullFlow() {
  const lead = handleLead_({ type: 'lead', name: 'TEST Flow Matthew', email: 'hello@kcjunkhaulers.com', zip: '64112', src: 'editor-test' });
  Logger.log('lead ' + JSON.stringify(lead));
  const q = handleQuote_({ type: 'quote', code: lead.code, address: { street: '100 Test St', city: 'Kansas City', zip: '64112' }, load: 'h', addons: { mat: 1, st: 1 },
    military: false, lines: [{ label: '2 pickup beds (½ trailer)', amt: '$350' }, { label: 'Mattress × 1', amt: '$50' }, { label: 'Flights of stairs × 1', amt: '$25' }], total: '$425' });
  Logger.log('quote ' + JSON.stringify(q) + ' transition=' + prop_('QUOTE_TRANSITION'));
}
function testOnsite() {
  const r = handleOnsite_({ type: 'onsite', name: 'TEST Onsite Matthew', email: 'hello@kcjunkhaulers.com', zip: '64112', phone: '8165550100',
    address: { street: '100 Test St', city: 'Kansas City', zip: '64112' }, days: 'Weekday mornings', notes: 'TEST - archive me', lines: [], total: '' });
  Logger.log('onsite ' + JSON.stringify(r));
}

function testAcceptFlow() {
  const lead = handleLead_({ type: 'lead', name: 'TEST Accept Matthew', email: 'hello@kcjunkhaulers.com', zip: '64112', src: 'editor-test' });
  handleQuote_({ type: 'quote', code: lead.code, address: { street: '100 Test St', city: 'Kansas City', zip: '64112' }, load: 'q', addons: {},
    lines: [{ label: '1 pickup bed (¼ trailer)', amt: '$225' }], total: '$225' });
  const a = handleAccept_({ type: 'accept', code: lead.code, window: 'Saturday morning', notes: 'TEST - archive me' });
  Logger.log('code ' + lead.code + ' accept ' + JSON.stringify(a) + ' lead ' + JSON.stringify(findLead_(lead.code)));
}



/* ================= CREW PORTAL =================
 * Sheet tabs (same spreadsheet): "Crew" (roster for the portal; never SSN or bank info) and "Jobs".
 * Matthew's steps: approve an applicant = set Crew Status to "approved".
 * Post a job = add a Jobs row (Date, Start, Area, Pay, Meet point, Notes, Crew needed) and set Status "post".
 * crewTick (every 10 min) emails approved applicants their sign-in link and emails the roster about posted jobs.
 * Customer names and addresses are NEVER stored here: crew only get the meet point.
 */
const CREW_COLS = ['Email', 'Name', 'Phone', 'Status', 'Applied', 'Screening', 'Login token', 'Login expires', 'Session token', 'Session expires', 'KCJH ID', 'Welcomed'];
const JOB_COLS = ['Job ID', 'Date', 'Start', 'Area', 'Pay', 'Meet point', 'Notes for crew', 'Crew needed', 'Status', 'Claimed by', 'Claimed at', 'Alerted at', 'Calendar event', 'Jobber visit', 'Declined by'];

function crewSheets_() {
  const ss = sheet_().ss;
  let c = ss.getSheetByName('Crew'); if (!c) { c = ss.insertSheet('Crew'); c.appendRow(CREW_COLS); c.setFrozenRows(1); }
  let j = ss.getSheetByName('Jobs'); if (!j) { j = ss.insertSheet('Jobs'); j.appendRow(JOB_COLS); j.setFrozenRows(1); }
  return { crew: c, jobs: j };
}
function rows_(sh) { const v = sh.getDataRange().getValues(); return v.slice(1).map(function (r, i) { r.row = i + 2; return r; }); }
function rand_(n) { const c = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789'; let s = ''; for (let i = 0; i < n; i++) s += c.charAt(Math.floor(Math.random() * c.length)); return s; }
function findCrew_(email) { email = String(email || '').toLowerCase().trim(); if (!email) return null; return rows_(crewSheets_().crew).filter(function (r) { return String(r[0]).toLowerCase().trim() === email; }).pop() || null; }
function crewBySession_(t) {
  if (!t || String(t).length < 24) return null;
  const r = rows_(crewSheets_().crew).filter(function (x) { return x[8] && x[8] === t; }).pop();
  if (!r || !(new Date(r[9]) > new Date()) || !/approved|active/i.test(r[3])) return null;
  if (isTestAddr_(r[0])) TEST_CTX = true;
  return r;
}
function portal_() { return SITE + '/crew-portal.html'; }
function fmtDate_(d) { return d instanceof Date ? Utilities.formatDate(d, 'America/Chicago', 'EEE M/d') : String(d || ''); }
function fmtTime_(t) { return t instanceof Date ? Utilities.formatDate(t, 'America/Chicago', 'HHmm') : String(t || ''); }

function crew_(d) {
  if (d.type === 'crew_apply') return crewApply_(d);
  if (d.type === 'crew_login') return crewLogin_(d);
  if (d.type === 'crew_session') return crewSession_(d);
  if (d.type === 'crew_data') return crewData_(d);
  if (d.type === 'crew_claim') return crewClaim_(d);
  if (d.type === 'crew_decline') return crewDecline_(d);
  return { ok: false };
}

/* Must-haves for every crew spot. Pass all 4 = screened in; miss any = kind "not a fit right now" email.
 * Script Property CREW_AUTO_APPROVE = 1 approves passing applicants automatically (welcome + sign-in link on the next crewTick);
 * otherwise they wait as "screened" until Matthew sets Status to approved. */
const MUST_HAVES = [['adult', '18 or older'], ['license', 'a valid driver\'s license'], ['lift', 'able to lift 50+ lb'], ['ride', 'your own ride to the meet point']];
function screen_(d) { const miss = MUST_HAVES.filter(function (m) { return d[m[0]] !== 'yes'; }); return { pass: !miss.length, miss: miss }; }
function crewApply_(d) {
  d.email = String(d.email || '').toLowerCase().trim();
  if (!d.email || !d.name || !d.phone) return { ok: false, error: 'missing' };
  if (isTestAddr_(d.email)) TEST_CTX = true;
  const sh = crewSheets_().crew;
  const answers = {
    adult: d.adult, license: d.license, lift: d.lift, ride: d.ride, days: d.days, times: d.times,
    experience: d.experience, reference: d.reference, heard: d.heard, why: d.why
  };
  const sc = screen_(d);
  const status = sc.pass ? (prop_('CREW_AUTO_APPROVE') === '1' ? 'approved' : 'screened') : 'not a fit';
  const existing = findCrew_(d.email);
  if (existing && /active|inactive/i.test(String(existing[3]))) { // already on the crew: just keep their answers
    sh.getRange(existing.row, 6).setValue(JSON.stringify(answers));
    return { ok: true, status: String(existing[3]) };
  }
  if (existing) { sh.getRange(existing.row, 4).setValue(status); sh.getRange(existing.row, 6).setValue(JSON.stringify(answers)); }
  else sh.appendRow([d.email, titleCase_(d.name), d.phone, status, new Date(), JSON.stringify(answers), '', '', '', '', '', '']);
  const yes = function (v) { return v === 'yes' ? 'Yes' : (v === 'no' ? 'NO' : '-'); };
  const verdict = sc.pass ? (status === 'approved' ? 'Passed all 4 must-haves. Auto-approved: their sign-in link goes out within 10 minutes.' : 'Passed all 4 must-haves. To approve: Crew tab, set Status to approved.')
    : 'Did not meet: ' + sc.miss.map(function (m) { return m[1]; }).join(', ') + '. They got a kind "not a fit right now" email.';
  const body = '<p style="padding:10px 12px;border-radius:8px;background:' + (sc.pass ? '#E3ECDD' : '#FDE2E2') + '"><strong>' + esc_(verdict) + '</strong></p>' +
    '<p><strong>' + esc_(titleCase_(d.name)) + '</strong><br>' + esc_(d.email) + ' · ' + esc_(d.phone) + '</p>' +
    '<p>18 or older: ' + yes(d.adult) + '<br>Valid driver\'s license: ' + yes(d.license) + '<br>Can lift 50+ lb: ' + yes(d.lift) +
    '<br>Own ride to the meet point: ' + yes(d.ride) + '<br>Days: ' + esc_(d.days || '-') + '<br>Times: ' + esc_(d.times || '-') + '</p>' +
    '<p>Experience: ' + esc_(d.experience || '-') + '<br>Reference: ' + esc_(d.reference || '-') + '<br>Heard about us: ' + esc_(d.heard || '-') + '<br>Why: ' + esc_(d.why || '-') + '</p>';
  send_({ to: admin_(), subject: 'CREW APPLICATION (' + (sc.pass ? 'passed' : 'not a fit') + '): ' + titleCase_(d.name), htmlBody: shell_('New crew application', body), name: 'KCJH Website' });
  const first = esc_(firstName_(d.name));
  if (sc.pass) {
    send_({ to: d.email, subject: 'Thanks for applying to KC Junk Haulers', name: 'KC Junk Haulers', replyTo: NOTIFY_TO,
      htmlBody: shell_('Thanks, ' + first + '!', '<p>We got your application to join the crew.</p>' +
        (status === 'approved' ? '<p>Good news, you meet everything we need. Your sign-in link to the crew page is on its way in a separate email. That\'s where you finish onboarding and see open jobs.</p>'
          : '<p>We\'ll look it over and get back to you soon. If you\'re approved, you\'ll get your sign-in link to the crew page by email.</p>') +
        '<p>Matthew &amp; Andrew<br>KC Junk Haulers</p>') });
  } else {
    send_({ to: d.email, subject: 'Your KC Junk Haulers crew application', name: 'KC Junk Haulers', replyTo: NOTIFY_TO,
      htmlBody: shell_('Thanks for applying, ' + first, '<p>We really appreciate you wanting to work with us.</p>' +
        '<p>Every crew spot right now needs someone who is ' + esc_(sc.miss.map(function (m) { return m[1]; }).join(' and ')) + ', so we can\'t bring you on at the moment.</p>' +
        '<p>If that changes, you\'re welcome to apply again anytime at <a href="' + SITE + '/crew.html" style="color:#A04714">kcjunkhaulers.com/crew</a>.</p>' +
        '<p>Matthew &amp; Andrew<br>KC Junk Haulers</p>') });
  }
  return { ok: true, status: status };
}

function sendLoginLink_(r, welcome) {
  const t = rand_(32);
  const sh = crewSheets_().crew;
  sh.getRange(r.row, 7, 1, 2).setValues([[t, new Date(Date.now() + (welcome ? 72 : 0.25) * 3600 * 1000)]]);
  const url = portal_() + '#t=' + t;
  const title = welcome ? 'Welcome to the crew, ' + esc_(firstName_(r[1])) + '!' : 'Your crew sign-in link';
  const body = (welcome ? '<p>You\'re approved. Tap below to sign in to the crew page, finish onboarding and see open jobs.</p>' : '<p>Tap below to sign in to the crew page.</p>') +
    button_(url, 'Open the Crew Page') + '<p style="font-size:14px;color:#5B6157">This link works once and expires in ' + (welcome ? '3 days' : '15 minutes') + '. You can always get a new one from the crew page.</p>' + (welcome ? '<p>Glad to have you,<br>Matthew &amp; Andrew<br>KC Junk Haulers</p>' : '<p>Matthew &amp; Andrew<br>KC Junk Haulers</p>');
  send_({ to: r[0], subject: welcome ? 'You\'re on the KC Junk Haulers crew' : 'Your KCJH crew sign-in link', htmlBody: shell_(title, body), name: 'KC Junk Haulers', replyTo: NOTIFY_TO });
}
function crewLogin_(d) {
  const r = findCrew_(d.email);
  if (r && /approved|active/i.test(r[3])) sendLoginLink_(r, false);
  return { ok: true }; // same answer either way, so the roster can't be guessed
}
function crewSession_(d) {
  const t = String(d.t || '');
  if (t.length < 24) return { ok: false };
  const r = rows_(crewSheets_().crew).filter(function (x) { return x[6] && x[6] === t; }).pop();
  if (!r || !(new Date(r[7]) > new Date()) || !/approved|active/i.test(r[3])) return { ok: false };
  // Reuse a live session so signing in on a second device doesn't sign the first one out; always push expiry out 30 days.
  const s = r[8] && String(r[8]).length >= 24 && new Date(r[9]) > new Date() ? String(r[8]) : rand_(40);
  crewSheets_().crew.getRange(r.row, 9, 1, 2).setValues([[s, new Date(Date.now() + 30 * 24 * 3600 * 1000)]]);
  return { ok: true, session: s, first: firstName_(r[1]) };
}
function jobView_(j, mine) {
  const o = { id: String(j[0]), date: fmtDate_(j[1]), start: fmtTime_(j[2]), area: String(j[3] || ''), pay: String(j[4] || '') };
  if (mine) { o.meet = String(j[5] || ''); o.notes = String(j[6] || ''); o.iso = j[1] instanceof Date ? Utilities.formatDate(j[1], 'America/Chicago', 'yyyyMMdd') : ''; }
  return o;
}
function crewData_(d) {
  const me = crewBySession_(d.s); if (!me) return { ok: false, auth: false };
  const email = String(me[0]).toLowerCase();
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const jobs = rows_(crewSheets_().jobs).filter(function (j) { return j[0] && !(j[1] instanceof Date && j[1] < today); });
  const claimed = function (j) { return String(j[9] || '').toLowerCase().split(',').map(function (x) { return x.trim(); }).filter(String); };
  return {
    ok: true, first: firstName_(me[1]), kcjhId: String(me[10] || ''),
    onboarding: prop_('CREW_ONBOARD_URL'), timesheet: timesheetUrl_(String(me[10] || '')),
    open: jobs.filter(function (j) { return /open/i.test(j[8]) && claimed(j).indexOf(email) < 0 && String(j[14] || '').toLowerCase().indexOf(email) < 0; }).map(function (j) { return jobView_(j, false); }),
    mine: jobs.filter(function (j) { return claimed(j).indexOf(email) >= 0 && !/cancel/i.test(j[8]); }).map(function (j) { return jobView_(j, true); })
  };
}
function crewClaim_(d) {
  const me = crewBySession_(d.s); if (!me) return { ok: false, auth: false };
  const email = String(me[0]).toLowerCase();
  const sh = crewSheets_().jobs;
  const j = rows_(sh).filter(function (x) { return String(x[0]) === String(d.id); }).pop();
  if (!j || !/open/i.test(j[8])) return { ok: false, taken: true };
  const list = String(j[9] || '').split(',').map(function (x) { return x.trim().toLowerCase(); }).filter(String);
  if (list.indexOf(email) < 0) list.push(email);
  const need = Number(j[7]) || 1;
  sh.getRange(j.row, 9, 1, 3).setValues([[list.length >= need ? 'filled' : 'open', list.join(', '), new Date()]]);
  const v = jobView_(j, true);
  try { // private schedule calendar for Matthew + McCoy
    const cal = crewCalendar_();
    if (cal && j[1] instanceof Date) {
      const start = new Date(j[1]); const hm = String(fmtTime_(j[2])).replace(/\D/g, '');
      if (hm.length >= 3) start.setHours(Number(hm.slice(0, hm.length - 2)), Number(hm.slice(-2)));
      const ev = j[12] ? cal.getEventById(j[12]) : null;
      const title = 'KCJH job ' + v.area + ': ' + list.length + '/' + need + ' crew';
      if (ev) { ev.setTitle(title); ev.setDescription('Crew: ' + list.join(', ') + '\nMeet: ' + v.meet); }
      else { const e2 = cal.createEvent(title, start, new Date(start.getTime() + 3 * 3600 * 1000), { description: 'Crew: ' + list.join(', ') + '\nMeet: ' + v.meet }); sh.getRange(j.row, 13).setValue(e2.getId()); }
    }
  } catch (err) {}
  send_({ to: admin_(), subject: 'JOB CLAIMED: ' + v.date + ' ' + v.start + ' ' + v.area + ' by ' + titleCase_(me[1]), name: 'KCJH Crew',
    htmlBody: shell_('Job claimed', '<p><strong>' + esc_(titleCase_(me[1])) + '</strong> (' + esc_(me[2] || '') + ') is on ' + esc_(v.date + ' ' + v.start + ', ' + v.area) + '.</p><p>Crew so far: ' + esc_(list.join(', ')) + ' (' + list.length + ' of ' + need + ')</p>') });
  send_({ to: email, subject: 'You\'re on: ' + v.date + ' ' + v.start + ', ' + v.area, name: 'KC Junk Haulers', replyTo: NOTIFY_TO,
    htmlBody: shell_('You\'re on, ' + esc_(firstName_(me[1])) + '!', '<p><strong>' + esc_(v.date + ' at ' + v.start) + '</strong><br>Meet point: <strong>' + esc_(v.meet || 'we\'ll text you') + '</strong></p>' + (v.notes ? '<p>' + esc_(v.notes) + '</p>' : '') + '<p>Pay: ' + esc_(v.pay) + '. Log your hours on the crew page after the job.</p>' + button_(portal_(), 'Open the Crew Page') + '<p>Thanks,<br>Matthew &amp; Andrew</p>') });
  if (list.length >= need) { // filled: let everyone else who got the alert know, so nobody shows up or keeps checking
    const declined = String(j[14] || '').toLowerCase();
    const others = rows_(crewSheets_().crew).filter(function (r) { return /^active$/i.test(String(r[3]).trim()) && r[0]; })
      .map(function (r) { return String(r[0]).toLowerCase(); }).filter(function (e) { return list.indexOf(e) < 0 && declined.indexOf(e) < 0; });
    if (others.length) send_({ to: admin_(), bcc: others.join(','), subject: 'Job filled: ' + v.date + ' ' + v.start + ', ' + v.area, name: 'KC Junk Haulers', replyTo: NOTIFY_TO,
      htmlBody: shell_('That one\'s taken', '<p>The ' + esc_(v.date + ' ' + v.start + ', ' + v.area) + ' job is filled. Thanks for checking. We\'ll send the next one as soon as it\'s booked.</p>' + button_(portal_(), 'See Open Jobs')) });
  }
  return { ok: true, job: v };
}

/* Crew can pass on a job. If everyone on the roster passes, Matthew gets one alert to find someone. */
function crewDecline_(d) {
  const me = crewBySession_(d.s); if (!me) return { ok: false, auth: false };
  const email = String(me[0]).toLowerCase();
  const sh = crewSheets_().jobs;
  if (sh.getLastColumn() < 15) sh.getRange(1, 15).setValue('Declined by');
  const j = rows_(sh).filter(function (x) { return String(x[0]) === String(d.id); }).pop();
  if (!j) return { ok: false };
  const list = String(j[14] || '').split(',').map(function (x) { return x.trim().toLowerCase(); }).filter(String);
  if (list.indexOf(email) < 0) list.push(email);
  sh.getRange(j.row, 15).setValue(list.join(', '));
  const had = String(j[9] || '').split(',').map(function (x) { return x.trim().toLowerCase(); }).filter(String);
  if (had.indexOf(email) >= 0) { // they claimed it and now can't go: reopen it for the crew and tell Matthew right away
    const keep = had.filter(function (x) { return x !== email; });
    sh.getRange(j.row, 9, 1, 2).setValues([['post', keep.join(', ')]]);
    const v = jobView_(j, false);
    send_({ to: admin_(), subject: 'CREW DROPPED: ' + titleCase_(me[1]) + ' can\'t make ' + v.date + ' ' + v.start + ', ' + v.area, name: 'KCJH Crew',
      htmlBody: shell_('Crew dropped a job', '<p>' + esc_(titleCase_(me[1])) + ' (' + esc_(me[2] || '') + ') can\'t make ' + esc_(v.date + ' ' + v.start + ', ' + v.area) + '. It\'s reopened and goes back out to the crew within 10 minutes.</p>') });
    return { ok: true, dropped: true };
  }
  const roster = rows_(crewSheets_().crew).filter(function (r) { return /^active$/i.test(String(r[3]).trim()) && r[0]; }).map(function (r) { return String(r[0]).toLowerCase(); });
  const claimed = String(j[9] || '').toLowerCase();
  const left = roster.filter(function (e) { return list.indexOf(e) < 0 && claimed.indexOf(e) < 0; });
  if (/open/i.test(j[8]) && !left.length) {
    const v = jobView_(j, false);
    send_({ to: admin_(), subject: 'NOBODY CAN TAKE: ' + v.date + ' ' + v.start + ', ' + v.area, name: 'KCJH Crew',
      htmlBody: shell_('Every crew member passed', '<p>' + esc_(v.date + ' ' + v.start + ', ' + v.area) + ' still needs crew. Everyone on the roster said they can\'t make it.</p>') });
  }
  return { ok: true };
}
function crewCalendar_() {
  const id = prop_('CREW_CAL_ID');
  if (id) return CalendarApp.getCalendarById(id);
  const cal = CalendarApp.createCalendar('KCJH Crew Schedule', { color: CalendarApp.Color.GREEN });
  PropertiesService.getScriptProperties().setProperty('CREW_CAL_ID', cal.getId());
  return cal;
}

function crewTick() {
  try { syncRoster_(); } catch (err) { Logger.log('roster ' + err); }
  try { syncScheduledJobs_(); } catch (err) { Logger.log('sync ' + err); }
  const s = crewSheets_();
  rows_(s.crew).forEach(function (r) {
    if (/^approved$/i.test(String(r[3]).trim()) && !r[11]) {
      TEST_CTX = isTestAddr_(r[0]);
      sendLoginLink_(r, true); TEST_CTX = false;
      s.crew.getRange(r.row, 4).setValue('active'); s.crew.getRange(r.row, 12).setValue(new Date());
    }
  });
  const roster = rows_(s.crew).filter(function (r) { return /^active$/i.test(String(r[3]).trim()) && r[0]; }).map(function (r) { return String(r[0]); });
  rows_(s.jobs).forEach(function (j) {
    if (!/^post$/i.test(String(j[8]).trim())) return;
    if (quietNow_()) return; // crew blasts wait for 0800
    if (!j[0]) { j[0] = 'J' + Utilities.formatDate(new Date(), 'America/Chicago', 'MMdd') + rand_(3).toUpperCase(); s.jobs.getRange(j.row, 1).setValue(j[0]); }
    const v = jobView_(j, false);
    TEST_CTX = String(j[6] || '').indexOf(TEST_TAG) >= 0; // a test job: only test crew (plus-addresses) can receive it
    const line = v.date + ' ' + v.start + ', ' + v.area + ', ' + v.pay;
    const passed = String(j[14] || '').toLowerCase(), already = String(j[9] || '').toLowerCase();
    const to = roster.filter(function (e) { return passed.indexOf(e.toLowerCase()) < 0 && already.indexOf(e.toLowerCase()) < 0; });
    if (to.length) send_({ to: admin_(), bcc: to.join(','), subject: 'New junk job: ' + line + '. Claim it', name: 'KC Junk Haulers',
      htmlBody: shell_('New job open', '<p><strong>' + esc_(line) + '</strong></p><p>First to claim it gets it. You\'ll see the meet point once you\'re confirmed.</p>' + button_(portal_(), 'Claim This Job')) });
    s.jobs.getRange(j.row, 9).setValue('open'); s.jobs.getRange(j.row, 12).setValue(new Date());
    TEST_CTX = false;
  });
}
function installCrewTrigger() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'crewTick') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('crewTick').timeBased().everyMinutes(10).create();
  crewSheets_(); crewCalendar_();
}

/* Auto-post: every Jobber visit that gets SCHEDULED (has a start time, in the future) becomes an open crew job.
 * Crew see date, start time, area (city only) and pay; the meet point shows only after they claim it.
 * Defaults (Script Properties): CREW_PAY (default "$20/hr"), CREW_MEET (default meet point), CREW_NEEDED (default 1). */
function syncScheduledJobs_() {
  if (!jobberReady_()) return;
  const sh = crewSheets_().jobs;
  if (sh.getLastColumn() < 14) sh.getRange(1, 14).setValue('Jobber visit');
  const have = {}; rows_(sh).forEach(function (r) { if (r[13]) have[String(r[13])] = r; });
  const r = gql_('query{ jobs(first:40, sort:[{key:UPDATED_AT, direction:DESCENDING}]){ nodes{ id jobNumber jobStatus client{ emails{ address } } property{ address{ city } } visits(first:10){ nodes{ id startAt isComplete } } } } }', {});
  const now = new Date();
  const crewOf = function (row) { return String(row[9] || '').split(',').map(function (x) { return x.trim(); }).filter(String); };
  const tell = function (row, subject, title, html) { // claimed crew (and Matthew) hear about changes right away
    const to = crewOf(row); TEST_CTX = String(row[6] || '').indexOf(TEST_TAG) >= 0;
    send_({ to: admin_(), bcc: to.join(','), subject: subject, name: 'KC Junk Haulers', replyTo: NOTIFY_TO, htmlBody: shell_(title, html + '<p>Thanks,<br>Matthew &amp; Andrew</p>') });
    TEST_CTX = false;
  };
  (r.jobs.nodes || []).forEach(function (job) {
    const visits = (job.visits && job.visits.nodes) || [];
    const live = {}; visits.forEach(function (v) { if (v.startAt && !v.isComplete) live[String(v.id)] = v; });
    const gone = /cancel/i.test(String(job.jobStatus || ''));
    // Cancelled job, or a visit that was removed: cancel the crew post and tell whoever claimed it.
    rows_(sh).forEach(function (row) {
      if (!row[13] || String(row[0]).indexOf('J' + job.jobNumber + '-') !== 0 || /cancel|done/i.test(String(row[8]))) return;
      if (!gone && live[String(row[13])]) return;
      if (!gone && visits.some(function (v) { return String(v.id) === String(row[13]) && v.isComplete; })) { sh.getRange(row.row, 9).setValue('done'); return; }
      sh.getRange(row.row, 9).setValue('cancelled');
      const v = jobView_(row, false);
      if (crewOf(row).length) tell(row, 'Job cancelled: ' + v.date + ' ' + v.start + ', ' + v.area, 'That job is cancelled',
        '<p>The <strong>' + esc_(v.date + ' ' + v.start + ', ' + v.area) + '</strong> job was cancelled by the customer, so no need to go. Sorry for the change. We\'ll send the next one as soon as it\'s booked.</p>');
    });
    if (gone || /archived/i.test(String(job.jobStatus || ''))) return;
    visits.forEach(function (v) {
      if (!v.startAt || v.isComplete) return;
      const start = new Date(v.startAt); if (!(start > now)) return;
      const day = new Date(start); day.setHours(0, 0, 0, 0);
      const hhmm = Utilities.formatDate(start, 'America/Chicago', 'HHmm');
      const ex = have[String(v.id)];
      if (ex) { // rescheduled? keep the crew post in step and tell anyone already on it
        if (fmtTime_(ex[2]) !== hhmm || fmtDate_(ex[1]) !== fmtDate_(day)) {
          const was = fmtDate_(ex[1]) + ' ' + fmtTime_(ex[2]);
          sh.getRange(ex.row, 2, 1, 2).setValues([[day, hhmm]]);
          const v2 = jobView_(Object.assign(ex.slice(), { 1: day, 2: hhmm }), true);
          if (crewOf(ex).length) tell(ex, 'Job time changed: now ' + v2.date + ' ' + v2.start + ', ' + v2.area, 'New time for your job',
            '<p>The customer moved the job. It was ' + esc_(was) + '. It\'s now <strong>' + esc_(v2.date + ' at ' + v2.start) + '</strong>, same meet point (' + esc_(v2.meet || 'we\'ll text you') + ').</p>' +
            '<p>Can\'t make the new time? Open the crew page and tap "Can\'t make it" so we can find someone.</p>' + button_(portal_(), 'Open the Crew Page'));
        }
        return;
      }
      sh.appendRow(['J' + job.jobNumber + '-' + Utilities.formatDate(start, 'America/Chicago', 'MMdd'), day, hhmm,
        (job.property && job.property.address && job.property.address.city) || 'Kansas City area',
        prop_('CREW_PAY') || '$20/hr', prop_('CREW_MEET') || '', ((job.client && job.client.emails) || []).some(function (e) { return isTestAddr_(e.address); }) ? TEST_TAG + ' job' : '',
        Number(prop_('CREW_NEEDED') || 1), 'post', '', '', '', '', String(v.id)]);
      sh.getRange(sh.getLastRow(), 3).setNumberFormat('@').setValue(hhmm);
    });
  });
}
function debugSync() { try { syncScheduledJobs_(); Logger.log('ok'); } catch (e) { Logger.log('ERR ' + e.message); } }

/* Roster bridge: the LOCKED crew roster (HR list from the onboarding packets) is the source of truth.
 * Every ACTIVE roster person gets a Crew-tab row (email = business email, else personal), with their KCJH ID.
 * New rows arrive as "active" + already welcomed, so no email goes out until we choose to send sign-in links.
 * Missing KCJH IDs are filled as KCJH-00N from the numeric Crew ID. Never touches SSN/bank (the roster has none). */
const ROSTER_ID = '1gYA_LblzA_M2nYXJATMjXif6g74A_qaO6UyYkx5_3jU';
function syncRoster_() {
  const rs = SpreadsheetApp.openById(ROSTER_ID).getSheets()[0];
  const v = rs.getDataRange().getValues(); const h = v[0].map(String);
  const col = function (re) { for (let i = 0; i < h.length; i++) if (re.test(h[i])) return i; return -1; };
  const cName = col(/^name$/i), cEmail = col(/^email$/i), cPers = col(/personal email/i), cPhone = col(/phone/i), cActive = col(/^active$/i), cCrew = col(/^crew id$/i), cK = col(/kcjh id/i);
  const crew = crewSheets_().crew; const have = rows_(crew);
  for (let r = 1; r < v.length; r++) {
    const name = String(v[r][cName] || '').trim(); if (!name) continue;
    const num = Number(v[r][cCrew]); if (!num) continue;                      // skips duplicates / blanks
    let kid = String(v[r][cK] || '').trim();
    if (!kid && cK >= 0) { kid = 'KCJH-' + ('00' + num).slice(-3); rs.getRange(r + 1, cK + 1).setValue(kid); }
    const active = String(v[r][cActive]).toUpperCase() === 'TRUE' || num === 1;
    const email = String(v[r][cEmail] || v[r][cPers] || '').toLowerCase().trim(); if (!email) continue;
    const ex = have.filter(function (x) { return String(x[10]) === kid || String(x[0]).toLowerCase() === email; }).pop();
    if (ex) {
      crew.getRange(ex.row, 1, 1, 3).setValues([[email, name, String(v[r][cPhone] || ex[2] || '')]]);
      crew.getRange(ex.row, 11).setValue(kid);
      if (!active && /active|approved/i.test(ex[3])) crew.getRange(ex.row, 4).setValue('inactive');
    } else if (active) {
      crew.appendRow([email, name, String(v[r][cPhone] || ''), 'active', new Date(), 'From roster (onboarded)', '', '', '', '', kid, new Date()]);
    }
  }
}
function runRosterSync() { syncRoster_(); Logger.log(JSON.stringify(rows_(crewSheets_().crew).map(function (r) { return [r[10], r[1], r[3]]; }))); }

/* Personal timesheet link: the custom timesheet app (crew link = ?t=<their roster token>). */
const TIMESHEET_APP = 'https://script.google.com/macros/s/AKfycbzx_aCaxBD613Htu74q5N-s568CWcSd7cdC0-hHBwGv6WixoqETmaN3SRCnM_8asT4/exec';
function timesheetUrl_(kid) {
  try {
    const v = SpreadsheetApp.openById(ROSTER_ID).getSheets()[0].getDataRange().getValues(); const h = v[0].map(String);
    const cK = h.findIndex(function (x) { return /kcjh id/i.test(x); }), cT = h.findIndex(function (x) { return /token/i.test(x); });
    for (let r = 1; r < v.length; r++) if (String(v[r][cK]).trim() === kid && cT >= 0 && v[r][cT]) return TIMESHEET_APP + '?t=' + encodeURIComponent(String(v[r][cT]).trim());
  } catch (err) {}
  return TIMESHEET_APP;
}

/* ================= CUSTOMER LIFECYCLE (12/9) =================
 * lifecycleTick (every 15 min) reads Jobber and keeps the customer informed after they book:
 *   visit scheduled or moved → branded "You're booked" email with the day and time
 *   job done, no invoice yet  → one alert to Matthew to send the invoice in Jobber (Jobber emails it to the customer)
 *   invoice paid              → branded thank-you + Google review request (only once GOOGLE_REVIEW_URL is set)
 *   7 days after paid         → branded check-in / thank-you
 * Scope: website customers only (jobs linked to a Leads row) unless Script Property LIFECYCLE_ALL = 1.
 * State lives in the "Lifecycle" tab so nothing is ever sent twice. Jobber's own visit/invoice emails still go out as set in Jobber. */
const LIFE_COLS = ['Job id', 'Job #', 'Client email', 'First name', 'Visit start', 'Booked email', 'Completed', 'Invoice alert', 'Invoice total', 'Paid at', 'Review email', 'Week-later email', 'Test'];
function lifeSheet_() {
  const ss = sheet_().ss;
  let sh = ss.getSheetByName('Lifecycle'); if (!sh) { sh = ss.insertSheet('Lifecycle'); sh.appendRow(LIFE_COLS); sh.setFrozenRows(1); }
  return sh;
}
function reviewUrl_() { return prop_('GOOGLE_REVIEW_URL'); }
function whenText_(iso) {
  const t = new Date(iso);
  return Utilities.formatDate(t, 'America/Chicago', 'EEEE, MMM d') + ' at ' + Utilities.formatDate(t, 'America/Chicago', 'h:mm a');
}
function lifecycleTick() {
  if (!jobberReady_() || quietNow_()) return;
  const r = gql_('query{ jobs(first:40, sort:[{key:UPDATED_AT, direction:DESCENDING}]){ nodes{ id jobNumber jobStatus client{ firstName lastName emails{ address primary } } ' +
    'visits(first:10){ nodes{ id startAt isComplete } } invoices(first:5){ nodes{ id invoiceNumber invoiceStatus amounts{ total invoiceBalance } } } } } }', {});
  const website = {}; rows_(sheet_().leads).forEach(function (l) { if (l[13]) website[String(l[13])] = l; });
  const sh = lifeSheet_(); const have = {}; rows_(sh).forEach(function (x) { have[String(x[0])] = x; });
  const now = new Date();
  (r.jobs.nodes || []).forEach(function (job) {
    if (/cancel/i.test(String(job.jobStatus || ''))) return; // Jobber archives jobs once paid, so archived still counts
    const wl = website[String(job.id)];
    if (!wl && prop_('LIFECYCLE_ALL') !== '1') return;
    const since = prop_('LIFECYCLE_SINCE'); if (since && wl && new Date(wl[1]) < new Date(since)) return; // older test/website jobs stay quiet
    const emails = (job.client && job.client.emails) || [];
    const email = String(((emails.filter(function (e) { return e.primary; })[0]) || emails[0] || {}).address || '').trim();
    if (!email) return;
    TEST_CTX = isTestAddr_(email);
    let row = have[String(job.id)];
    if (!row) {
      sh.appendRow([String(job.id), String(job.jobNumber || ''), email, '', '', '', '', '', '', '', '', '', TEST_CTX ? TEST_TAG : '']);
      row = rows_(sh).pop(); have[String(job.id)] = row;
    }
    const cf = String((job.client && job.client.firstName) || ''), first = firstName_(cf === TEST_TAG ? String((job.client && job.client.lastName) || '').split(' ')[0] : cf);
    const set = function (col, v) { sh.getRange(row.row, col).setValue(v); row[col - 1] = v; };
    const visits = (job.visits && job.visits.nodes) || [];
    const next = visits.filter(function (v) { return v.startAt && !v.isComplete && new Date(v.startAt) > now; })
      .sort(function (a, b) { return new Date(a.startAt) - new Date(b.startAt); })[0];
    if (next && String(row[4]) !== String(next.startAt)) {
      const moved = !!row[4];
      send_({ to: email, subject: (moved ? 'New time: ' : 'You\'re booked: ') + whenText_(next.startAt), name: 'KC Junk Haulers', replyTo: NOTIFY_TO,
        htmlBody: shell_((moved ? 'Your pickup moved, ' : 'You\'re booked, ') + esc_(first) + '!',
          '<p>' + (moved ? 'Your new pickup time is' : 'We\'ll see you') + ' <strong>' + esc_(whenText_(next.startAt)) + '</strong>.</p>' +
          '<p>We\'ll text when we\'re on the way. Please have everything you want gone in one spot if you can, and let us know about stairs or tight spaces.</p>' +
          '<p>Need a different time? Just reply to this email.</p><p>Thank you,<br>Matthew &amp; Andrew<br>KC Junk Haulers</p>') });
      set(5, String(next.startAt)); set(6, new Date());
    }
    const invoices = (job.invoices && job.invoices.nodes) || [];
    const done = visits.length && visits.every(function (v) { return v.isComplete; });
    if (done && !row[6]) set(7, new Date());
    if (done && !invoices.length && !row[7]) {
      send_({ to: admin_(), subject: 'SEND INVOICE: job #' + job.jobNumber + ' (' + first + ') is done', name: 'KCJH Website',
        htmlBody: shell_('Job done: invoice next', '<p>Job #' + esc_(job.jobNumber) + ' for ' + esc_(first) + ' is marked complete and has no invoice yet. Create and send it in Jobber (Jobber emails it to them).</p>' +
          button_(jobberUrl_(job.id, 'work_orders') || 'https://secure.getjobber.com', 'Open Job in Jobber')) });
      set(8, new Date());
    }
    const paid = invoices.filter(function (i) { return /paid/i.test(String(i.invoiceStatus)) || (i.amounts && Number(i.amounts.total) > 0 && Number(i.amounts.invoiceBalance) === 0); })[0];
    if (paid && !row[9]) { set(9, Number((paid.amounts && paid.amounts.total) || 0)); set(10, new Date()); }
    if (row[9] && !row[10] && reviewUrl_()) {
      send_({ to: email, subject: 'Thank you, ' + first + '! One quick favor?', name: 'KC Junk Haulers', replyTo: NOTIFY_TO,
        htmlBody: shell_('Thank you, ' + esc_(first) + '!', '<p>Your payment came through. Thanks for choosing a small, veteran-owned crew.</p>' +
          '<p>If we did a good job, a quick Google review helps more than anything. It takes about a minute.</p>' + button_(reviewUrl_(), 'Leave a Google Review') +
          '<p>If anything wasn\'t right, reply here and we\'ll make it right.</p><p>Matthew &amp; Andrew<br>KC Junk Haulers</p>') });
      set(11, new Date());
    }
    if (row[9] && !row[11] && now - new Date(row[9]) >= 7 * 24 * 3600 * 1000) {
      send_({ to: email, subject: 'How\'s the space, ' + first + '?', name: 'KC Junk Haulers', replyTo: NOTIFY_TO,
        htmlBody: shell_('Hi ' + esc_(first) + ', just checking in', '<p>It\'s been a week since we hauled your stuff away. Hope you\'re enjoying the room.</p>' +
          '<p>If you find more to clear out, or a friend needs a hand, we\'d love to help again. Your quote link works anytime at <a href="' + SITE + '/quote.html" style="color:#A04714">kcjunkhaulers.com/quote</a>.</p>' +
          '<p>Thanks again,<br>Matthew &amp; Andrew<br>KC Junk Haulers</p>') });
      set(12, new Date());
    }
    TEST_CTX = false;
  });
}
function installLifecycleTrigger() {
  if (!prop_('LIFECYCLE_SINCE')) PropertiesService.getScriptProperties().setProperty('LIFECYCLE_SINCE', new Date().toISOString());
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'lifecycleTick') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('lifecycleTick').timeBased().everyMinutes(15).create();
}

/* ================= CREW PAYOUTS (12/9) =================
 * buildPayouts(weekEnding) reads the timesheet "Hours" tab (Script Property HOURS_SHEET_ID) for the 7 days ending that date,
 * totals paid hours per person at $20/hr, writes a "Payouts" tab and emails Matthew the list. NO money moves:
 * Matthew sends each ACH in Relay himself and marks the row "sent". Re-running a week never duplicates rows. */
const PAY_RATE = 20;
function buildPayouts(weekEnding) {
  const end = weekEnding ? new Date(weekEnding) : new Date(); end.setHours(23, 59, 59, 0);
  const start = new Date(end.getTime() - 7 * 24 * 3600 * 1000 + 1000);
  const id = prop_('HOURS_SHEET_ID'); if (!id) return { ok: false, error: 'HOURS_SHEET_ID not set' };
  const hs = SpreadsheetApp.openById(id).getSheetByName('Hours'); if (!hs) return { ok: false, error: 'no Hours tab' };
  const v = hs.getDataRange().getValues(); const h = v[0].map(String);
  const c = function (re) { for (let i = 0; i < h.length; i++) if (re.test(h[i])) return i; return -1; };
  const cN = c(/^name$/i), cD = c(/^date$/i), cH = c(/paid hours/i), cP = c(/^pay/i);
  const by = {};
  for (let i = 1; i < v.length; i++) {
    const d = v[i][cD] instanceof Date ? v[i][cD] : new Date(v[i][cD]); if (!(d >= start && d <= end)) continue;
    const name = titleCase_(String(v[i][cN] || '').replace(/\s+/g, ' ').trim()); const hrs = Number(v[i][cH]) || 0; if (!name || hrs <= 0) continue;
    const key = name.toLowerCase(); const b = by[key] || (by[key] = { name: name, days: 0, hours: 0, sheetPay: 0 });
    b.days++; b.hours += hrs; b.sheetPay += Number(String(v[i][cP] || '').replace(/[^0-9.]/g, '')) || 0;
  }
  const ss = sheet_().ss;
  let ps = ss.getSheetByName('Payouts'); if (!ps) { ps = ss.insertSheet('Payouts'); ps.appendRow(['Week ending', 'Name', 'Days', 'Paid hours', 'Pay', 'Check', 'Status', 'Built']); ps.setFrozenRows(1); }
  const wk = Utilities.formatDate(end, 'America/Chicago', 'yyyy-MM-dd');
  const done = {}; rows_(ps).forEach(function (r) { done[String(r[0] instanceof Date ? Utilities.formatDate(r[0], 'America/Chicago', 'yyyy-MM-dd') : r[0]) + '|' + r[1]] = r; });
  const list = Object.keys(by).sort().map(function (k) { const b = by[k]; b.hours = Math.round(b.hours * 100) / 100; b.pay = Math.round(b.hours * PAY_RATE * 100) / 100; b.check = Math.abs(b.pay - b.sheetPay) < 0.01 ? 'ok' : 'timesheet says $' + b.sheetPay.toFixed(2); return b; });
  list.forEach(function (b) { if (!done[wk + '|' + b.name]) ps.appendRow([wk, b.name, b.days, b.hours, b.pay, b.check, 'ready: send in Relay', new Date()]); });
  if (list.length) {
    TEST_CTX = list.every(function (b) { return /test/i.test(b.name); }) || testOn_();
    const rows = list.map(function (b) { return '<tr><td style="padding:6px 0;border-bottom:1px solid #E2DACB">' + esc_(b.name) + '</td><td align="right" style="padding:6px 0;border-bottom:1px solid #E2DACB">' + b.hours + ' hrs</td><td align="right" style="padding:6px 0;border-bottom:1px solid #E2DACB"><strong>$' + b.pay.toFixed(2) + '</strong>' + (b.check === 'ok' ? '' : '<br><span style="color:#A04714;font-size:13px">' + esc_(b.check) + '</span>') + '</td></tr>'; }).join('');
    const total = list.reduce(function (a, b) { return a + b.pay; }, 0);
    send_({ to: admin_(), subject: 'Crew payouts ready: week ending ' + wk + ' · $' + total.toFixed(2), name: 'KCJH Website',
      htmlBody: shell_('Crew payouts: week ending ' + wk, '<table width="100%" style="border-collapse:collapse;font-size:15px;color:#1F3324">' + rows +
        '<tr><td style="padding:10px 0;font-weight:700">Total</td><td></td><td align="right" style="padding:10px 0;font-weight:700">$' + total.toFixed(2) + '</td></tr></table>' +
        '<p>$' + PAY_RATE + '/hr. Nothing has been paid yet. Send each ACH in Relay, then mark the row "sent" in the Payouts tab.</p>') });
    TEST_CTX = false;
  }
  return { ok: true, week: wk, payouts: list };
}

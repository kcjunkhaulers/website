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
const SITE = 'http://kcjunkhaulers.com'; // switch to https once GitHub issues the certificate
const JOBBER_AUTH = 'https://api.getjobber.com/api/oauth/authorize';
const JOBBER_TOKEN = 'https://api.getjobber.com/api/oauth/token';
const JOBBER_GQL = 'https://api.getjobber.com/api/graphql';
const JOBBER_VERSION = '2025-04-16';
const SHEET_NAME = 'KCJH Website leads';
const LOGO = SITE + '/img/logo-kc-junk-haulers.png';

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
  d = clean_(d);
  if (d.website) return json_({ ok: true }); // honeypot: bots only
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    if (d.type === 'lead') return json_(handleLead_(d));
    if (d.type === 'quote') return json_(handleQuote_(d));
    if (d.type === 'onsite') return json_(handleOnsite_(d));
    if (d.type === 'accept') return json_(handleAccept_(d));
    logRow_(d, {}); notifyTeam_(d, 'Website submission', null);
    return json_({ ok: true });
  } finally { lock.releaseLock(); }
}

/* ================= handlers ================= */

function handleLead_(d) {
  const code = newCode_();
  const rec = { code: code, name: d.name, email: d.email, zip: d.zip, src: d.src || '' };
  let jobber = null;
  if (jobberReady_()) {
    try {
      const clientId = createClient_(d);
      const requestId = createRequest_(clientId, 'Website lead' + (d.src ? ' (' + d.src + ')' : ''));
      rec.clientId = clientId; rec.requestId = requestId; jobber = 'Client + request created';
    } catch (err) { jobber = 'FAILED: ' + err; }
  }
  logRow_(d, rec);
  emailCustomerLink_(d, code);
  if (!jobber || /FAILED/.test(jobber)) notifyTeam_(d, 'New website lead', jobber); // Jobber already emails 'new request' when it works
  return { ok: true, code: code };
}

function handleQuote_(d) {
  const lead = d.code ? findLead_(d.code) : null;
  const who = mergeWho_(d, lead);
  let jobber = null, approveUrl = '';
  if (jobberReady_()) {
    try {
      const clientId = (lead && lead.clientId) || createClient_(who);
      const propertyId = createProperty_(clientId, d.address || {}, who.zip);
      const q = createQuote_(clientId, propertyId, lead && lead.requestId, d, who);
      const reqId = (lead && lead.requestId) || '';
      requestRetitle_(reqId, 'Website quote ' + (d.total || '') + ': ' + ((d.lines || [])[0] ? d.lines[0].label : 'junk removal'), propertyId);
      requestLines_(reqId, d);
      requestNote_(reqId, brief_('Quote #' + (q.quoteNumber || '?') + ' emailed · ' + (d.total || ''), d));
      jobber = 'Quote #' + (q.quoteNumber || '?') + ' created (' + (q.status || 'draft') + ')';
      updateLead_(d.code, { status: 'quote', quoteId: q.id, propertyId: propertyId, quoteJson: JSON.stringify({ lines: d.lines || [], total: d.total || '' }), quotedAt: new Date() });
      if (d.code) approveUrl = SITE + '/accept.html#r=' + d.code;
    } catch (err) { jobber = 'FAILED: ' + err; }
  }
  logRow_(d, who);
  emailCustomerQuote_(who, d, approveUrl);
  notifyTeam_(Object.assign({}, d, who), 'New website quote', jobber);
  return { ok: true };
}

function handleOnsite_(d) {
  const lead = d.code ? findLead_(d.code) : null;
  const who = mergeWho_(d, lead);
  let jobber = null;
  if (jobberReady_()) {
    try {
      const clientId = (lead && lead.clientId) || createClient_(who, d.phone);
      if (lead && lead.clientId && d.phone) addPhone_(clientId, d.phone);
      const propertyId = createProperty_(clientId, d.address || {}, who.zip);
      const instr = 'On-site estimate requested on website.\nBest days/times: ' + (d.days || '—') + '\nPhone: ' + (d.phone || '—') +
        '\nTheir estimate: ' + (d.total || '—') + '\n' + (d.lines || []).map(function (l) { return '• ' + l.label + ' ' + (l.amt || ''); }).join('\n') +
        (d.notes ? '\nNotes: ' + d.notes : '');
      const reqId = createRequest_(clientId, 'On-site estimate (website)', propertyId, instr);
      requestNote_(reqId, brief_('On-site estimate requested', d));
      jobber = 'Assessment request created';
      updateLead_(d.code, { status: 'onsite', requestId2: reqId });
    } catch (err) { jobber = 'FAILED: ' + err; }
  }
  logRow_(d, who);
  emailCustomerOnsite_(who, d);
  notifyTeam_(Object.assign({}, d, who), 'On-site estimate request', jobber);
  return { ok: true };
}

function handleAccept_(d) {
  const lead = findLead_(d.code);
  if (!lead || !lead.quoteId) return { ok: false, error: 'not found' };
  if (lead.status === 'accepted') return { ok: true, already: true };
  let jobber = null, jobNum = '';
  try {
    const instr = 'Accepted online ' + new Date().toLocaleString('en-US', { timeZone: 'America/Chicago' }) +
      (d.window ? '\nPreferred time: ' + d.window : '') + (d.notes ? '\nNotes: ' + d.notes : '');
    const r = gql_('mutation($i: JobCreateAttributes!){ jobCreate(input:$i){ job{ id jobNumber } userErrors{ message path } } }',
      { i: { quoteId: lead.quoteId, propertyId: lead.propertyId, title: 'Junk removal', instructions: instr,
        invoicing: { invoicingType: 'FIXED_PRICE', invoicingSchedule: 'ON_COMPLETION' } } });
    errs_('jobCreate', r.jobCreate.userErrors);
    jobNum = r.jobCreate.job.jobNumber; jobber = 'Job #' + jobNum + ' created from the quote (unscheduled)';
    updateLead_(d.code, { status: 'accepted', jobId: r.jobCreate.job.id });
  } catch (err) { jobber = 'FAILED: ' + err; updateLead_(d.code, { status: 'accepted' }); }
  const qd = lead.quoteJson ? JSON.parse(lead.quoteJson) : {};
  notifyTeam_({ name: lead.name, email: lead.email, zip: lead.zip, total: qd.total, lines: qd.lines, notes: (d.window ? 'Preferred time: ' + d.window + '. ' : '') + (d.notes || ''), code: d.code },
    'PICKUP REQUESTED: call to schedule', jobber);
  if (lead.email) {
    const body = '<p>Your pickup request is in. Next, we\'ll text or call you to pick your pickup day and time' + (d.window ? ' (you said <strong>' + esc_(d.window) + '</strong> works best)' : '') + '.</p>' +
      linesTable_(qd) + '<p>Questions? Just reply to this email.</p><p>Thank you,<br>Matthew & Andrew<br>KC Junk Haulers</p>';
    MailApp.sendEmail({ to: lead.email, subject: 'Pickup requested: let\'s set your time', htmlBody: shell_('Thanks, ' + esc_(firstName_(lead.name)) + '!', body), name: 'KC Junk Haulers', replyTo: NOTIFY_TO });
  }
  return { ok: true };
}

/** Hourly: one friendly reminder 24h after a quote that hasn't been accepted. Install once with installReminderTrigger(). */
function sendQuoteReminders() {
  const sh = sheet_().leads, vals = sh.getDataRange().getValues(), now = Date.now();
  for (let i = 1; i < vals.length; i++) {
    const [code, , name, email, , , , , status, quoteId, quoteJson, quotedAt, reminded] = vals[i];
    if (status !== 'quote' || reminded || !email || !quotedAt) continue;
    if (now - new Date(quotedAt).getTime() < 24 * 3600 * 1000) continue;
    const qd = quoteJson ? JSON.parse(quoteJson) : {};
    const body = '<p>Just checking in on your junk removal quote. It\'s still good, and we have openings this week.</p>' + linesTable_(qd) +
      button_(SITE + '/accept.html#r=' + code, 'Request This Pickup') + '<p>Questions or changes? Just reply to this email.</p><p>Thank you,<br>Matthew & Andrew<br>KC Junk Haulers</p>';
    MailApp.sendEmail({ to: email, subject: 'Your KC Junk Haulers quote is ready when you are', htmlBody: shell_('Hi ' + esc_(firstName_(name)) + ', still need a hand?', body), name: 'KC Junk Haulers', replyTo: NOTIFY_TO });
    sh.getRange(i + 1, 13).setValue(new Date());
  }
}
function installReminderTrigger() {
  ScriptApp.getProjectTriggers().filter(function (t) { return t.getHandlerFunction() === 'sendQuoteReminders'; }).forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('sendQuoteReminders').timeBased().everyHours(1).create();
}

/* ================= Jobber ================= */

function jobberReady_() { return !!prop_('JOBBER_REFRESH_TOKEN'); }

function titleCase_(n) { return String(n || '').trim().split(/\s+/).map(function (x) { return x ? x.charAt(0).toUpperCase() + x.slice(1).toLowerCase() : x; }).join(' '); }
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
  const parts = titleCase_(w.name).split(/\s+/);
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
    (d.total ? '\nEstimated total: ' + d.total : '') + (d.military ? '\nMilitary/first responder 10% off' : '') +
    (d.days ? '\nBest days/times: ' + d.days : '') + (d.notes ? '\nCustomer notes: ' + d.notes : '') +
    '';
}

function brief_(head, d) {
  return head + (d.phone ? '\nPhone: ' + d.phone : '') + (d.military ? '\nMilitary/first responder 10% off' : '') +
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
  if (d.military) attrs.discount = { rate: 10, type: 'PERCENT' };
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

/** Our price book → Jobber line items (prices match the website). */
function quoteLines_(d) {
  const LOADS = { s: ['Single item', 150], q: ['1/4 trailer', 225], h: ['1/2 trailer', 350], t: ['3/4 trailer', 500], f: ['Full trailer', 650] };
  const ADD = { mat: ['Mattress', 50], fr: ['Freon item', 100], tv: ['Electronics/tire', 25], st: ['Stairs (per flight)', 25] };
  const out = [];
  const tier = Number(d.bigTier || 0);
  if (tier > 0) {
    const TIER = [0, 225, 350, 500];
    const price = Math.floor(tier / 4) * 650 + TIER[tier % 4];
    out.push({ name: (tier / 4) + ' trailers', qty: 1, price: price });
  } else if (LOADS[d.load]) {
    out.push({ name: LOADS[d.load][0], qty: 1, price: LOADS[d.load][1] });
  }
  const a = d.addons || {};
  Object.keys(ADD).forEach(function (k) { const n = Number(a[k] || 0); if (n > 0) out.push({ name: ADD[k][0], qty: n, price: ADD[k][1] }); });
  if (Number(a.big || 0) > 0) out.push({ name: 'Large item', description: 'Price on site', qty: Number(a.big), price: 0 });
  if (Number(a.dirt || 0) > 0) out.push({ name: 'Heavy material', description: 'Price on site', qty: Number(a.dirt), price: 0 });
  if (!out.length) out.push({ name: 'Junk removal', description: 'Size TBD', qty: 1, price: 0 });
  return out;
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
  MailApp.sendEmail({ to: d.email, subject: 'Your KC Junk Haulers quote link', htmlBody: html, name: 'KC Junk Haulers', replyTo: NOTIFY_TO });
}

function emailCustomerQuote_(w, d, approveUrl) {
  if (!w.email) return;
  const first = firstName_(w.name);
  const body = '<p>Here\'s your junk removal quote. Loading, hauling and disposal are included, and the final price is confirmed on site before we start.</p>' +
    linesTable_(d) +
    (approveUrl ? button_(approveUrl, 'Request This Pickup') + '<p style="font-size:14px;color:#5B6157">Tap to request your pickup, then we\'ll text or call you to pick a day and time.</p>'
                : '<p>We\'ll reach out shortly to confirm and schedule your pickup.</p>') +
    '<p>Questions? Just reply to this email.</p><p>Thank you,<br>Matthew & Andrew<br>KC Junk Haulers</p>';
  MailApp.sendEmail({ to: w.email, subject: 'Your KC Junk Haulers quote' + (d.total ? ': ' + d.total : ''), htmlBody: shell_('Thanks, ' + esc_(first) + '!', body), name: 'KC Junk Haulers', replyTo: NOTIFY_TO });
}

function emailCustomerOnsite_(w, d) {
  if (!w.email) return;
  const first = firstName_(w.name);
  const body = '<p>Thanks! We\'ll call or text you at <strong>' + esc_(d.phone || 'the number you gave us') + '</strong> to set a time for your free on-site estimate.</p>' +
    (d.days ? '<p>You said these times work best: <strong>' + esc_(d.days) + '</strong></p>' : '') +
    (d.lines && d.lines.length ? '<p style="margin-bottom:6px">Your online estimate, for reference:</p>' + linesTable_(d) : '') +
    '<p>Questions? Just reply to this email.</p><p>Thank you,<br>Matthew & Andrew<br>KC Junk Haulers</p>';
  MailApp.sendEmail({ to: w.email, subject: 'Your free on-site estimate: we\'ll be in touch', htmlBody: shell_('You\'re on the list, ' + esc_(first) + '!', body), name: 'KC Junk Haulers', replyTo: NOTIFY_TO });
}

function notifyTeam_(d, label, jobber) {
  const keys = ['name', 'email', 'phone', 'zip', 'address', 'days', 'total', 'lines', 'addons', 'load', 'bigTier', 'military', 'notes', 'src', 'code'];
  const rows = keys.filter(function (k) { return d[k] !== undefined && d[k] !== '' && d[k] !== null; }).map(function (k) {
    let v = d[k];
    if (k === 'lines') v = (v || []).map(function (l) { return l.label + ' ' + (l.amt || ''); }).join(' | ');
    else if (typeof v === 'object') v = JSON.stringify(v);
    return '<tr><td style="padding:6px 10px;color:#5B6157;font:14px Arial">' + esc_(k) + '</td><td style="padding:6px 10px;font:14px Arial;color:#1F3324">' + esc_(v) + '</td></tr>';
  }).join('');
  const html = '<div style="font-family:Arial;max-width:620px"><div style="background:#1F3324;color:#F6F1E7;padding:14px 18px;font:700 18px Georgia">KC Junk Haulers · ' + esc_(label) + '</div>' +
    (jobber ? '<div style="padding:10px 14px;background:' + (/FAILED/.test(jobber) ? '#FDE2E2' : '#EEF1E8') + ';font:14px Arial">Jobber: ' + esc_(jobber) + '</div>' : '') +
    '<table style="border-collapse:collapse;width:100%;background:#fff">' + rows + '</table><p style="font:13px Arial;color:#5B6157">Reply to this email to answer the customer directly.</p></div>';
  MailApp.sendEmail({ to: NOTIFY_TO, subject: label + ': ' + (d.name || 'no name') + (d.total ? ' · ' + d.total : '') + (jobber && /FAILED/.test(jobber) ? ' · ADD TO JOBBER BY HAND' : ''),
    htmlBody: html, replyTo: d.email || NOTIFY_TO, name: 'KC Junk Haulers Website' });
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
function logRow_(d, rec) {
  const s = sheet_();
  s.log.appendRow([new Date(), d.type || '', d.name || rec.name || '', d.email || rec.email || '', d.zip || rec.zip || '', d.total || '', JSON.stringify(d)]);
  if (d.type === 'lead' && rec.code) s.leads.appendRow([rec.code, new Date(), rec.name || '', rec.email || '', rec.zip || '', rec.src || '', rec.clientId || '', rec.requestId || '', 'lead', '']);
}
function findLead_(code) {
  if (!code) return null;
  const vals = sheet_().leads.getDataRange().getValues();
  for (let i = vals.length - 1; i >= 1; i--) if (vals[i][0] === code) return { row: i + 1, code: code, name: vals[i][2], email: vals[i][3], zip: String(vals[i][4] || ''), clientId: vals[i][6], requestId: vals[i][7], status: vals[i][8], quoteId: vals[i][9], quoteJson: vals[i][10], quotedAt: vals[i][11], reminded: vals[i][12], jobId: vals[i][13], propertyId: vals[i][14] };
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
function firstName_(n) { const f = String(n || '').trim().split(/\s+/)[0]; return f ? f.charAt(0).toUpperCase() + f.slice(1).toLowerCase() : 'there'; }
function clean_(d) {
  const out = {};
  Object.keys(d).slice(0, 40).forEach(function (k) { const v = d[k]; out[String(k).slice(0, 40)] = typeof v === 'string' ? v.slice(0, 2000) : v; });
  if (out.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(out.email)) out.email = '';
  if (out.code) out.code = String(out.code).replace(/[^A-Z0-9]/g, '').slice(0, 16);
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


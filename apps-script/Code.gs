/**
 * KC Junk Haulers website form endpoint + Jobber connection.
 * Runs as a Google Apps Script web app in hello@kcjunkhaulers.com.
 *
 * Script Properties (Project Settings > Script Properties) — Matthew pastes these himself:
 *   JOBBER_CLIENT_ID      from Jobber Developer Center > your app
 *   JOBBER_CLIENT_SECRET  from Jobber Developer Center > your app
 * Stored automatically after "Connect Jobber": JOBBER_ACCESS_TOKEN, JOBBER_REFRESH_TOKEN, JOBBER_EXPIRES_AT
 *
 * Every submission is ALWAYS emailed to hello@ and logged to the "Website leads" sheet first,
 * so a Jobber problem never loses a lead.
 */

const NOTIFY_TO = 'hello@kcjunkhaulers.com';
const JOBBER_AUTH = 'https://api.getjobber.com/api/oauth/authorize';
const JOBBER_TOKEN = 'https://api.getjobber.com/api/oauth/token';
const JOBBER_GQL = 'https://api.getjobber.com/api/graphql';
const JOBBER_VERSION = '2025-04-16'; // update if Jobber retires this API version
const SHEET_NAME = 'KCJH Website leads';

/* ---------- web app ---------- */

function doGet(e) {
  const p = (e && e.parameter) || {};
  if (p.code) return finishConnect_(p.code);
  if (p.connect === '1') {
    const url = JOBBER_AUTH + '?response_type=code&client_id=' + encodeURIComponent(prop_('JOBBER_CLIENT_ID')) +
      '&redirect_uri=' + encodeURIComponent(ScriptApp.getService().getUrl()) + '&state=' + Utilities.getUuid();
    return HtmlService.createHtmlOutput('<p style="font:16px Arial">Opening Jobber… <a target="_top" href="' + url + '">Click here if nothing happens</a>.</p><script>window.top.location.href=' + JSON.stringify(url) + '</script>');
  }
  return ContentService.createTextOutput('KC Junk Haulers form endpoint is running. Jobber connected: ' + (prop_('JOBBER_REFRESH_TOKEN') ? 'yes' : 'no'));
}

function doPost(e) {
  let data = {};
  try { data = JSON.parse(e.postData.contents || '{}'); } catch (err) { data = { raw: String(e.postData && e.postData.contents) }; }
  data = clean_(data);
  if (data.website) return ok_(); // honeypot field: bots fill it, people don't
  logRow_(data);
  notify_(data);
  if (prop_('JOBBER_REFRESH_TOKEN')) {
    try { toJobber_(data); } catch (err) { notifyError_(data, err); }
  }
  return ok_();
}

/* ---------- Jobber ---------- */

function toJobber_(d) {
  const first = (d.name || '').trim().split(/\s+/)[0] || 'Website';
  const last = (d.name || '').trim().split(/\s+/).slice(1).join(' ') || 'Lead';
  const c = gql_(
    'mutation($input: ClientCreateInput!){ clientCreate(input:$input){ client{ id } userErrors{ message path } } }',
    { input: { firstName: first, lastName: last, emails: [{ description: 'MAIN', primary: true, address: d.email }],
      billingAddress: { postalCode: d.zip || '' } } });
  const errs = c.clientCreate.userErrors || [];
  if (errs.length) throw new Error('clientCreate: ' + JSON.stringify(errs));
  const clientId = c.clientCreate.client.id;
  const title = d.type === 'quote' ? 'Website quote: ' + (d.total || '') : 'Website lead';
  const r = gql_(
    'mutation($input: RequestCreateInput!){ requestCreate(input:$input){ request{ id } userErrors{ message path } } }',
    { input: { clientId: clientId, title: title } });
  const rErrs = r.requestCreate.userErrors || [];
  if (rErrs.length) throw new Error('requestCreate: ' + JSON.stringify(rErrs));
  return r.requestCreate.request.id;
}

function gql_(query, variables) {
  const res = UrlFetchApp.fetch(JOBBER_GQL, {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + token_(), 'X-JOBBER-GRAPHQL-VERSION': JOBBER_VERSION },
    payload: JSON.stringify({ query: query, variables: variables })
  });
  const body = JSON.parse(res.getContentText() || '{}');
  if (res.getResponseCode() >= 300 || body.errors) throw new Error('Jobber ' + res.getResponseCode() + ': ' + res.getContentText().slice(0, 500));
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
  } catch (err) {
    return HtmlService.createHtmlOutput('<p style="font:16px Arial">Jobber connection failed: ' + String(err).replace(/</g, '&lt;') + '</p>');
  }
}

function tokenCall_(params) {
  params.client_id = prop_('JOBBER_CLIENT_ID');
  params.client_secret = prop_('JOBBER_CLIENT_SECRET');
  const res = UrlFetchApp.fetch(JOBBER_TOKEN, { method: 'post', payload: params, muteHttpExceptions: true });
  if (res.getResponseCode() >= 300) throw new Error('token ' + res.getResponseCode() + ': ' + res.getContentText().slice(0, 300));
  return JSON.parse(res.getContentText());
}

function saveTokens_(t) {
  const props = PropertiesService.getScriptProperties();
  props.setProperty('JOBBER_ACCESS_TOKEN', t.access_token);
  if (t.refresh_token) props.setProperty('JOBBER_REFRESH_TOKEN', t.refresh_token); // Jobber rotates refresh tokens
  props.setProperty('JOBBER_EXPIRES_AT', String(Date.now() + 55 * 60 * 1000));
  return t.access_token;
}

/* ---------- email + sheet ---------- */

function notify_(d) {
  const isQuote = d.type === 'quote';
  const subject = (isQuote ? 'New website quote: ' : 'New website lead: ') + (d.name || 'no name') + (d.total ? ' · ' + d.total : '');
  const rows = Object.keys(d).filter(k => d[k] !== '' && d[k] != null).map(k =>
    '<tr><td style="padding:6px 10px;color:#5B6157;font:14px Arial">' + esc_(k) + '</td><td style="padding:6px 10px;font:14px Arial;color:#1F3324">' +
    esc_(typeof d[k] === 'object' ? JSON.stringify(d[k]) : d[k]) + '</td></tr>').join('');
  const html = '<div style="font-family:Arial;max-width:600px"><div style="background:#1F3324;color:#F6F1E7;padding:14px 18px;font:700 18px Georgia">KC Junk Haulers · ' +
    (isQuote ? 'Website quote' : 'Website lead') + '</div><table style="border-collapse:collapse;width:100%;background:#fff">' + rows + '</table>' +
    '<p style="font:13px Arial;color:#5B6157">Reply to this email to answer the customer directly.</p></div>';
  MailApp.sendEmail({ to: NOTIFY_TO, subject: subject, htmlBody: html, replyTo: d.email || NOTIFY_TO, name: 'KC Junk Haulers Website' });
}

function notifyError_(d, err) {
  MailApp.sendEmail({ to: NOTIFY_TO, subject: 'Website → Jobber failed (lead is safe in email + sheet): ' + (d.name || ''),
    body: String(err) + '\n\nAdd this lead to Jobber by hand. Data:\n' + JSON.stringify(d, null, 2) });
}

function logRow_(d) {
  let ss;
  const id = prop_('SHEET_ID');
  if (id) ss = SpreadsheetApp.openById(id);
  else { ss = SpreadsheetApp.create(SHEET_NAME); PropertiesService.getScriptProperties().setProperty('SHEET_ID', ss.getId()); ss.getSheets()[0].appendRow(['Received', 'Type', 'Name', 'Email', 'ZIP', 'Total', 'Details']); }
  ss.getSheets()[0].appendRow([new Date(), d.type || '', d.name || '', d.email || '', d.zip || '', d.total || '', JSON.stringify(d)]);
}

/* ---------- helpers ---------- */

function clean_(d) {
  const out = {};
  Object.keys(d).slice(0, 40).forEach(k => {
    const v = d[k];
    out[String(k).slice(0, 40)] = typeof v === 'string' ? v.slice(0, 2000) : v;
  });
  if (out.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(out.email)) out.email = '';
  return out;
}
function prop_(k) { return PropertiesService.getScriptProperties().getProperty(k) || ''; }
function esc_(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function ok_() { return ContentService.createTextOutput(JSON.stringify({ ok: true })).setMimeType(ContentService.MimeType.JSON); }

/** Run once from the editor to test email + sheet without the website. */
function testLead() {
  doPost({ postData: { contents: JSON.stringify({ type: 'lead', name: 'TEST Matthew', email: 'hello@kcjunkhaulers.com', zip: '64112', page: 'editor test' }) } });
}

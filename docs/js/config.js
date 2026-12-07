/* KC Junk Haulers site config.
 *
 * FORM_ENDPOINT: the URL that receives form submissions (leads and quotes).
 * Leave it as "" until a backend exists (e.g. a Google Apps Script web app,
 * a Cloudflare Worker, or a Zapier/Make webhook). While it is empty, the forms
 * still work for the visitor but submissions are only logged to the console.
 * Requests are sent as JSON text with mode "no-cors" (Content-Type text/plain),
 * so the endpoint must accept a plain-text body and parse it as JSON.
 */
var FORM_ENDPOINT = "https://script.google.com/macros/s/AKfycbyrVvJMt2_WgYAlTHsaNCGtLsZzQJcnHky3smyFKl_tfxBTIIYPbAX_KMb7aAwmsPKJfA/exec";

(function () {
  "use strict";
  var KEY = "kcjh_lead";

  function send(payload) {
    if (!FORM_ENDPOINT) {
      console.info("[KCJH] FORM_ENDPOINT is empty. Submission not sent:", payload);
      return Promise.resolve(false);
    }
    return fetch(FORM_ENDPOINT, {
      method: "POST",
      mode: "no-cors",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload),
      keepalive: true
    }).then(function () { return true; }, function (err) {
      console.warn("[KCJH] Submission failed:", err);
      return false;
    });
  }

  function saveLead(lead) {
    try { sessionStorage.setItem(KEY, JSON.stringify(lead)); } catch (e) { /* storage blocked */ }
  }

  function loadLead() {
    try {
      var v = JSON.parse(sessionStorage.getItem(KEY) || "null");
      if (v && v.name && v.email) return v;
    } catch (e) { /* ignore */ }
    return null;
  }

  function firstName(name) {
    return String(name || "").trim().split(/\s+/)[0] || "";
  }

  window.KCJH = { send: send, saveLead: saveLead, loadLead: loadLead, firstName: firstName };
})();

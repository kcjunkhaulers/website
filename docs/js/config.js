/* KC Junk Haulers site config.
 *
 * FORM_ENDPOINT: the Google Apps Script web app that receives leads, quotes and
 * on-site estimate requests. Requests are real CORS calls: POST with a JSON body
 * sent as text/plain (no preflight), and the script answers with JSON.
 * If it is "" the forms still work for the visitor, but nothing is sent
 * (submissions are only logged to the console).
 */
var FORM_ENDPOINT = "https://script.google.com/macros/s/AKfycbyrVvJMt2_WgYAlTHsaNCGtLsZzQJcnHky3smyFKl_tfxBTIIYPbAX_KMb7aAwmsPKJfA/exec";

(function () {
  "use strict";
  var KEY = "kcjh_lead";
  var SUPPORT = "Something went wrong, please try again or email hello@kcjunkhaulers.com";

  function asJson(res) {
    if (!res.ok) throw new Error("HTTP " + res.status);
    return res.json();
  }

  // POST a payload. Resolves with the server's JSON ({ok:true, ...}) or
  // {ok:false} on any network/parse failure. Never rejects.
  function send(payload) {
    if (!FORM_ENDPOINT) {
      console.info("[KCJH] FORM_ENDPOINT is empty. Submission not sent:", payload);
      return Promise.resolve({ ok: true, offline: true });
    }
    return fetch(FORM_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload)
    }).then(asJson).then(function (data) {
      return data && typeof data === "object" ? data : { ok: false };
    }).catch(function (err) {
      console.warn("[KCJH] Submission failed:", err);
      return { ok: false };
    });
  }

  // Look up a lead by its quote code. Only the code goes in the URL.
  function lookup(code) {
    if (!FORM_ENDPOINT || !code) return Promise.resolve({ ok: false });
    return fetch(FORM_ENDPOINT + "?r=" + encodeURIComponent(code), { method: "GET" })
      .then(asJson)
      .then(function (data) { return data && typeof data === "object" ? data : { ok: false }; })
      .catch(function (err) {
        console.warn("[KCJH] Lookup failed:", err);
        return { ok: false };
      });
  }

  function saveLead(lead) {
    try { sessionStorage.setItem(KEY, JSON.stringify(lead)); } catch (e) { /* storage blocked */ }
  }

  function loadLead() {
    try {
      var v = JSON.parse(sessionStorage.getItem(KEY) || "null");
      if (v && typeof v === "object" && v.first) return v;
    } catch (e) { /* ignore */ }
    return null;
  }

  function firstName(name) {
    var f = String(name || "").trim().split(/\s+/)[0] || "";
    return f ? f.charAt(0).toUpperCase() + f.slice(1).toLowerCase() : "";
  }

  // Inline field message: mark the input and show a short note under it.
  // Pass an empty msg to clear. Returns true when the field is OK.
  var uid = 0;
  function markField(input, msg) {
    if (!input) return !msg;
    var note = input.parentNode.querySelector(".field-error");
    if (msg) {
      if (!note) {
        note = document.createElement("span");
        note.className = "field-error";
        note.id = "fe-" + (input.name || "f") + "-" + (++uid);
        input.insertAdjacentElement("afterend", note);
      }
      note.textContent = msg;
      input.setAttribute("aria-invalid", "true");
      input.setAttribute("aria-describedby", note.id);
      return false;
    }
    if (note) note.remove();
    input.setAttribute("aria-invalid", "false");
    input.removeAttribute("aria-describedby");
    return true;
  }

  // Lead source: ?src= from the landing URL (trailer, doorhanger, yardsign...). Short, safe characters only.
  function landingSrc() {
    try {
      var v = new URLSearchParams(location.search).get("src") || "";
      if (/^[A-Za-z0-9_-]{1,40}$/.test(v)) return v.toLowerCase();
      // No tag: use the traffic counter's channel (visit.js), e.g. instagram, google, trailer-assumed.
      return window.KCJH_TRAFFIC ? window.KCJH_TRAFFIC.channel() : "";
    } catch (e) { return ""; }
  }

  window.KCJH = {
    send: send, lookup: lookup, saveLead: saveLead, loadLead: loadLead, firstName: firstName,
    markField: markField, landingSrc: landingSrc, SUPPORT: SUPPORT
  };
})();

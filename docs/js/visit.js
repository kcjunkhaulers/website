/* KCJH traffic counter (built 2026-12-09).
 * Works out HOW each visitor reached the site and logs one row per page view to the
 * "Visits" tab of our Google Sheet (same Apps Script backend as the forms). No cookies,
 * no names, no ad trackers: only page, channel, referring site, phone/computer and a
 * random visitor number kept in this browser.
 * Channel order: ?src= tag  >  in-app browser (Instagram/Facebook/TikTok)  >  referring site  >  direct.
 * Direct = typed in, pasted, bookmark or an untagged QR = "KCJH.COM" (owner rule 12/19). Only ?src=trailer / ?src=magnet count as QR.
 * The first channel a browser arrives by is kept (first touch) and rides along with every form.
 * Owner visits: open any page with ?notrack=1 once on each of our devices to stop counting them.
 */
(function () {
  "use strict";
  var TOUCH = "kcjh_touch", VID = "kcjh_vid", NOTRACK = "kcjh_notrack";
  var REF = [
    [/(^|\.)instagram\.com$/, "instagram"], [/(^|\.)(facebook\.com|fb\.com|fb\.me|messenger\.com)$/, "facebook"],
    [/(^|\.)tiktok\.com$/, "tiktok"], [/(^|\.)google\./, "google"], [/(^|\.)bing\.com$/, "bing"],
    [/(^|\.)(duckduckgo\.com|yahoo\.com)$/, "search-other"], [/(^|\.)thumbtack\.com$/, "thumbtack"],
    [/(^|\.)nextdoor\.com$/, "nextdoor"], [/(^|\.)yelp\.com$/, "yelp"], [/(^|\.)(youtube\.com|youtu\.be)$/, "youtube"],
    [/(^|\.)(t\.co|x\.com|twitter\.com)$/, "x"], [/(^|\.)linkedin\.com$/, "linkedin"], [/(^|\.)getjobber\.com$/, "jobber"]
  ];
  var LABEL = { direct: "KCJH.COM", "trailer-assumed": "KCJH.COM", trailer: "Trailer QR", magnet: "Truck magnet QR", instagram: "Instagram", facebook: "Facebook", tiktok: "TikTok",
    google: "Google", bing: "Bing", thumbtack: "Thumbtack", nextdoor: "Nextdoor", yelp: "Yelp", youtube: "YouTube" };

  function get(store, k) { try { return window[store].getItem(k); } catch (e) { return null; } }
  function set(store, k, v) { try { window[store].setItem(k, v); } catch (e) { /* storage blocked */ } }

  function refHost() {
    try { return document.referrer ? new URL(document.referrer).hostname.toLowerCase() : ""; } catch (e) { return ""; }
  }
  function tag() {
    try { var v = new URLSearchParams(location.search).get("src") || ""; return /^[A-Za-z0-9_-]{1,40}$/.test(v) ? v.toLowerCase() : ""; }
    catch (e) { return ""; }
  }
  // Work out this landing's channel. Returns "" for clicks inside our own site.
  function detect() {
    var t = tag(); if (t) return { channel: t, how: "tag" };
    var ua = navigator.userAgent || "";
    if (/Instagram/i.test(ua)) return { channel: "instagram", how: "in-app browser" };
    if (/FBAN|FBAV|FB_IAB/i.test(ua)) return { channel: "facebook", how: "in-app browser" };
    if (/musical_ly|BytedanceWebview|TikTok/i.test(ua)) return { channel: "tiktok", how: "in-app browser" };
    var h = refHost();
    if (h && h === location.hostname) return { channel: "", how: "internal" };
    for (var i = 0; i < REF.length; i++) if (REF[i][0].test(h)) return { channel: REF[i][1], how: "referrer" };
    if (h) return { channel: "web-" + h.replace(/^www\./, "").replace(/[^a-z0-9-]/g, "-").slice(0, 30), how: "referrer" };
    return { channel: "direct", how: "direct" };
  }

  var now = detect();
  var first = null;
  try { first = JSON.parse(get("localStorage", TOUCH) || "null"); } catch (e) { first = null; }
  if (now.channel && !first) { first = { channel: now.channel, how: now.how, ref: refHost(), at: new Date().toISOString() }; set("localStorage", TOUCH, JSON.stringify(first)); }
  if (now.channel) set("sessionStorage", "kcjh_src", now.channel); // this visit's channel, used by the forms
  var vid = get("localStorage", VID), isNew = !vid;
  if (!vid) { vid = Math.random().toString(36).slice(2, 10); set("localStorage", VID, vid); }

  // Public helpers for the forms: channel of this visit (falls back to first touch).
  window.KCJH_TRAFFIC = {
    channel: function () { return get("sessionStorage", "kcjh_src") || (first && first.channel) || "direct"; },
    first: function () { return first; },
    label: function (c) { return LABEL[c] || c; },
    visitor: function () { return vid; }
  };

  if (/[?&]notrack=1/.test(location.search)) set("localStorage", NOTRACK, "1");
  var local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  var row = { type: "visit", page: location.pathname.replace(/^\/+/, "") || "index.html", channel: now.channel || "internal",
    how: now.how, ref: refHost(), firstChannel: first ? first.channel : "", device: /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) ? "phone" : "computer",
    visitor: vid, newVisitor: isNew };
  if (local || get("localStorage", NOTRACK) || typeof FORM_ENDPOINT === "undefined" || !FORM_ENDPOINT) { console.info("[KCJH visit, not sent]", row); return; }
  try { navigator.sendBeacon(FORM_ENDPOINT, new Blob([JSON.stringify(row)], { type: "text/plain;charset=utf-8" })); } catch (e) { /* never break the page */ }
})();

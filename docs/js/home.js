/* Home page: lead form (Name, Email, ZIP, optional phone + text/call/email choice) */
(function () {
  "use strict";
  var K = window.KCJH;
  var form = document.getElementById("lead-form");
  var btn = document.getElementById("lead-submit");
  var thanks = document.getElementById("lead-thanks");
  var err = document.getElementById("lead-error");
  var nameInput = document.getElementById("lead-name");
  var fName = form.elements.namedItem("name"), fEmail = form.elements.namedItem("email"), fZip = form.elements.namedItem("zip");
  var fHp = form.elements.namedItem("website");
  var fPhone = form.elements.namedItem("phone"), reachBox = document.getElementById("lead-reach");
  // Phone is optional. Once they type a real number, ask how they want to hear from us (text is the default).
  if (fPhone && reachBox) fPhone.addEventListener("input", function () {
    reachBox.hidden = fPhone.value.replace(/\D/g, "").length < 10;
    if (fPhone.getAttribute("aria-invalid") === "true") K.markField(fPhone, "");
  });
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  var SRC = K.landingSrc();
  var sending = false;
  var LOADED = Date.now();

  // "Get My Free Quote" links jump back to the form and focus the first field.
  Array.prototype.forEach.call(document.querySelectorAll(".js-to-form"), function (a) {
    a.addEventListener("click", function (e) {
      e.preventDefault();
      document.getElementById("top").scrollIntoView({ behavior: "smooth", block: "start" });
      if (thanks.hidden) { setTimeout(function () { nameInput.focus({ preventScroll: true }); }, 400); }
    });
  });

  // Clear a field's message as soon as the visitor fixes it.
  [fName, fEmail, fZip].forEach(function (f) {
    f.addEventListener("input", function () { if (f.getAttribute("aria-invalid") === "true") K.markField(f, ""); });
  });

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    if (sending) return;
    // Spam check (12/19): the backend drops forms sent under 3 s after the page opened. A very fast real person just waits the rest.
    var since = Date.now() - LOADED;
    if (since < 3000) { setTimeout(function () { form.dispatchEvent(new Event("submit", { cancelable: true })); }, 3050 - since); return; }
    var name = fName.value.trim();
    var email = fEmail.value.trim();
    var zip = fZip.value.replace(/\D/g, "").slice(0, 5);
    fZip.value = zip;

    var okName = K.markField(fName, name ? "" : "Please enter your name.");
    var okEmail = K.markField(fEmail, !email ? "Please enter your email." : EMAIL_RE.test(email) ? "" : "That email doesn't look quite right.");
    var okZip = K.markField(fZip, /^\d{5}$/.test(zip) ? "" : "Please enter a 5-digit ZIP code.");
    var digits = fPhone ? fPhone.value.replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "") : "";
    var okPhone = K.markField(fPhone, !digits || digits.length === 10 ? "" : "Please enter a 10-digit phone number, or leave it blank.");
    var reachEl = form.querySelector('input[name="reach"]:checked');
    var reach = digits ? (reachEl ? reachEl.value : "text") : "email";
    if (!(okName && okEmail && okZip && okPhone)) {
      err.hidden = true;
      (!okName ? fName : !okEmail ? fEmail : !okZip ? fZip : fPhone).focus();
      return;
    }
    err.hidden = true;
    sending = true;
    btn.disabled = true;
    // 12/19 instant: the page makes the quote code itself, saves + sends the lead in the background
    // (keepalive survives the page change; the outbox resends it from the quote page if it was lost),
    // and opens the quote page right away.
    var CH = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789", code = "", rnd = new Uint8Array(16);
    (window.crypto || window.msCrypto).getRandomValues(rnd);
    for (var i = 0; i < 16; i++) code += CH.charAt(rnd[i] % 32);
    var payload = {
      type: "lead", cid: code,
      name: name, email: email, zip: zip, phone: digits, reach: reach,
      src: SRC, visitor: window.KCJH_TRAFFIC ? window.KCJH_TRAFFIC.visitor() : "",
      page: (location.pathname.split("/").pop() || "index.html").replace(/\.html$/, "") || "home",
      website: fHp ? fHp.value : "", ts: Date.now() - LOADED
    };
    K.queue(payload);
    K.sendKeep(payload);
    K.saveLead({ code: code, first: K.firstName(name), name: name, email: email, zip: zip });
    btn.textContent = "Got it ✓";
    btn.classList.add("pulse-ok");
    thanks.hidden = false;
    setTimeout(function () { location.href = "quote.html#r=" + code; }, 700);
  });
})();

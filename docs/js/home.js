/* Home page: lead form (Name, Email, ZIP) */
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
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  var SRC = K.landingSrc();
  var sending = false;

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
    var name = fName.value.trim();
    var email = fEmail.value.trim();
    var zip = fZip.value.replace(/\D/g, "").slice(0, 5);
    fZip.value = zip;

    var okName = K.markField(fName, name ? "" : "Please enter your name.");
    var okEmail = K.markField(fEmail, !email ? "Please enter your email." : EMAIL_RE.test(email) ? "" : "That email doesn't look quite right.");
    var okZip = K.markField(fZip, /^\d{5}$/.test(zip) ? "" : "Please enter a 5-digit ZIP code.");
    if (!(okName && okEmail && okZip)) {
      err.hidden = true;
      (!okName ? fName : !okEmail ? fEmail : fZip).focus();
      return;
    }
    err.hidden = true;
    sending = true;
    btn.disabled = true;
    btn.textContent = "Sending…";

    K.send({
      type: "lead",
      name: name,
      email: email,
      zip: zip,
      src: SRC,
      page: "home",
      website: fHp ? fHp.value : ""
    }).then(function (res) {
      if (!res || !res.ok) {
        sending = false;
        btn.disabled = false;
        btn.textContent = "Get My Free Quote";
        err.textContent = K.SUPPORT;
        err.hidden = false;
        return;
      }
      var code = typeof res.code === "string" && /^[A-Za-z0-9_-]{4,32}$/.test(res.code) ? res.code : "";
      K.saveLead({ code: code, first: K.firstName(name), name: name, email: email, zip: zip });
      btn.hidden = true;
      thanks.hidden = false;
      thanks.focus();
      setTimeout(function () {
        location.href = "quote.html" + (code ? "#r=" + code : "");
      }, 900);
    });
  });
})();

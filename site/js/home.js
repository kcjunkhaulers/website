/* Home page: lead form (Name, Email, ZIP) */
(function () {
  "use strict";
  var form = document.getElementById("lead-form");
  var btn = document.getElementById("lead-submit");
  var thanks = document.getElementById("lead-thanks");
  var err = document.getElementById("lead-error");
  var nameInput = document.getElementById("lead-name");
  var fName = form.elements.namedItem("name"), fEmail = form.elements.namedItem("email"), fZip = form.elements.namedItem("zip");
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

  // "Get My Free Quote" links jump back to the form and focus the first field.
  Array.prototype.forEach.call(document.querySelectorAll(".js-to-form"), function (a) {
    a.addEventListener("click", function (e) {
      e.preventDefault();
      document.getElementById("top").scrollIntoView({ behavior: "smooth", block: "start" });
      if (thanks.hidden) { setTimeout(function () { nameInput.focus({ preventScroll: true }); }, 400); }
    });
  });

  function check(input, ok) {
    input.setAttribute("aria-invalid", ok ? "false" : "true");
    return ok;
  }

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    var name = fName.value.trim();
    var email = fEmail.value.trim();
    var zip = fZip.value.replace(/\D/g, "").slice(0, 5);
    fZip.value = zip;

    var okName = check(fName, name.length > 0);
    var okEmail = check(fEmail, EMAIL_RE.test(email));
    var okZip = check(fZip, /^\d{5}$/.test(zip));
    if (!(okName && okEmail && okZip)) {
      var msgs = [];
      if (!okName) msgs.push("your name");
      if (!okEmail) msgs.push("a valid email");
      if (!okZip) msgs.push("a 5-digit ZIP code");
      err.textContent = "Please enter " + msgs.join(", ") + ".";
      err.hidden = false;
      (!okName ? fName : !okEmail ? fEmail : fZip).focus();
      return;
    }
    err.hidden = true;
    btn.disabled = true;

    window.KCJH.saveLead({ name: name, email: email, zip: zip });
    window.KCJH.send({
      type: "lead",
      name: name,
      email: email,
      zip: zip,
      page: location.pathname || "/",
      ts: new Date().toISOString()
    }).then(function () {
      btn.hidden = true;
      thanks.hidden = false;
      thanks.focus();
    });
  });
})();

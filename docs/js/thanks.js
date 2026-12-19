/* Confirmation page after a quote or on-site estimate request. Reads ?t=quote|onsite&n=First&total=$X&r=text|call|email */
(function () {
  "use strict";
  var q = new URLSearchParams(location.search);
  var onsite = q.get('t') === 'onsite';
  var first = (q.get('n') || '').replace(/[^A-Za-z' -]/g, '').slice(0, 30);
  var total = (q.get('total') || '').replace(/[^0-9A-Za-z$,.+ ]/g, '').slice(0, 24);
  var reach = q.get('r');
  var how = reach === 'text' ? 'text' : reach === 'call' ? 'call' : 'email';
  var $ = function (id) { return document.getElementById(id); };
  $('t-eyebrow').textContent = onsite ? 'Estimate request received' : 'Quote request received';
  $('t-h1').textContent = 'Thanks' + (first ? ', ' + first : '') + '! We got it.';
  $('t-lede').textContent = onsite
    ? "You're on the list for a free on-site estimate."
    : total ? 'Your estimate is ' + total + '.' : 'Your quote request is in.';
  var steps = onsite
    ? ["We'll call or text you to set a time.", 'We come out, look at everything and give you a firm price.', "If it works for you, we haul it away."]
    : ["We'll " + how + ' you to set a pickup time.', 'We confirm the final price on site before we start.', 'You say yes, and we haul it away.'];
  $('t-steps').innerHTML = steps.map(function (s) { var li = document.createElement('li'); li.textContent = s; return li.outerHTML; }).join('');
  $('t-h1').focus({ preventScroll: true });

  // 12/19: the quote page left the request in the outbox; send it from here.
  var K = window.KCJH;
  if (q.get('q') === '1' && K && K.pending()) {
    var note = $('t-send');
    K.flush().then(function (res) {
      if (res && res.ok) return;
      note.hidden = false; // only shown if all 3 tries failed
      var h = $('t-h1'), okTxt = h.textContent;
      h.textContent = 'Almost there' + (first ? ', ' + first : '') + '!';
      note.okTxt = okTxt;
    });
    $('t-retry').onclick = function () {
      this.disabled = true; this.textContent = 'Sending…';
      var b = this;
      K.flush().then(function (res) {
        if (res && res.ok) { note.hidden = true; if (note.okTxt) $('t-h1').textContent = note.okTxt; return; }
        b.disabled = false; b.textContent = 'Try again';
      });
    };
  }
})();

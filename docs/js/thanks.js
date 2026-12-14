/* Confirmation page after a quote or on-site estimate request. Reads ?t=quote|onsite&n=First&total=$X */
(function () {
  "use strict";
  var q = new URLSearchParams(location.search);
  var onsite = q.get('t') === 'onsite';
  var first = (q.get('n') || '').replace(/[^A-Za-z' -]/g, '').slice(0, 30);
  var total = (q.get('total') || '').replace(/[^0-9A-Za-z$,.+ ]/g, '').slice(0, 24);
  var $ = function (id) { return document.getElementById(id); };
  $('t-eyebrow').textContent = onsite ? 'Estimate request received' : 'Quote request received';
  $('t-h1').textContent = 'Thanks' + (first ? ', ' + first : '') + '! We got it.';
  $('t-lede').textContent = onsite
    ? "You're on the list for a free on-site estimate."
    : 'Your quote is on its way to your inbox.';
  var steps = onsite
    ? ["We'll call or text you to set a time.", 'We come out, look at everything and give you a firm price.', "If it works for you, we haul it away."]
    : ['Check your email for your quote. Look in spam if you don\'t see it in a few minutes.', 'Open it and tap to request your pickup.', "We'll call to schedule, and we confirm the final price on site before we start."];
  $('t-steps').innerHTML = steps.map(function (s) { var li = document.createElement('li'); li.textContent = s; return li.outerHTML; }).join('');
  if (!onsite && total) { $('t-total').hidden = false; $('t-total').textContent = 'Your estimate: ' + total; }
  $('t-h1').focus({ preventScroll: true });
})();

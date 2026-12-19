/* 12/19 mobile bar: Call/Text + Free Quote stay at the bottom of the screen on phones (thumb reach). */
(function () {
  if (/(quote|thanks|accept|crew|unsubscribe)[^/]*\.html$/.test(location.pathname)) return;
  var b = document.createElement('nav');
  b.className = 'mbar'; b.setAttribute('aria-label', 'Quick contact');
  var lf = document.getElementById('lead-form'); // 12/19: pages with the lead form jump to it
  b.innerHTML = '<a class="mbar-call" href="tel:+19133361058">Call or text</a><a class="mbar-quote" href="' + (lf ? '#top' : 'quote.html') + '">Get my free quote</a>';
  if (lf) b.querySelector('.mbar-quote').addEventListener('click', function (e) { e.preventDefault(); document.getElementById('top').scrollIntoView({ behavior: 'smooth', block: 'start' }); var n = lf.querySelector('input[name=name]'); if (n) setTimeout(function () { n.focus({ preventScroll: true }); }, 400); });
  document.body.appendChild(b); document.body.classList.add('has-mbar');
})();
/* Scroll reveal: sections fade up as they enter. Skipped for reduced-motion users. */
(function () {
  if (!('IntersectionObserver' in window) || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  var els = document.querySelectorAll('.step, .take > *, .two-col > *, .faq-item, .faq > .h2, .stack > .h2, .q-section > *, .gtk, .tile, .job, .news .box');
  els.forEach(function (el) { el.classList.add('rv'); });
  var io = new IntersectionObserver(function (es) {
    es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
  els.forEach(function (el) { io.observe(el); });
})();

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
